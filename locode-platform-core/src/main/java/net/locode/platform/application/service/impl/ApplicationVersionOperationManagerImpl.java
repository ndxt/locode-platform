package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationVersionOperationDao;
import net.locode.platform.application.dto.OperationBeginResult;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.ApplicationVersionOperationManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Short journal transactions only. Git and domain writes are orchestrated by their owning manager. */
@Service("applicationVersionOperationManager")
@Transactional(timeout = 30)
public class ApplicationVersionOperationManagerImpl implements ApplicationVersionOperationManager {
    @Autowired private ApplicationInfoDao applicationInfoDao;
    @Autowired private ApplicationVersionOperationDao operationDao;
    @Autowired private ProjectWriteGateManager writeGate;
    private static final Set<String> FORBIDDEN = Set.of("token", "gittoken", "tokenciphertext", "accesstoken", "password", "credentials", "credentialaction",
        "authorization", "cookie", "secret", "privatekey", "apikey", "gitconfig", "credentialkey", "serverpath", "absolutepath", "filepath", "artifactpath", "storagepath");
    private static final Set<String> SAFE_EVIDENCE = Set.of("commitId", "localCommitId", "tagName", "tagObjectId", "branch", "branchRef", "branchHead", "tagRef", "tagHead",
        "remoteCommitId", "remoteHead", "remoteRefs", "remoteVerified", "appliedRevision", "appliedGeneration", "generation", "counts", "versionId", "dbApplied",
        "syncStatus", "pushStatus", "noChange", "restoreContentDigest", "gitSyncAbandoned", "abandonedAt", "abandonedBy", "synchronizedRefs", "manualSyncAbandoned",
        "notAccepted", "resolvedBy", "reconciledBy", "reconciledAt", "reviewOperator", "reviewReason");
    private static final Set<String> SAFE_RESULT = Set.of("operationId", "operationType", "state", "phase", "dbApplied", "commitId", "localCommitId", "tagName", "tagObjectId",
        "counts", "appliedRevision", "appliedGeneration", "generation", "syncStatus", "pushStatus", "status", "versionId", "sourceCommitId", "sourceVersionId",
        "sourceProjectIdentity", "contentDigest", "remoteVerified", "noChange", "changed", "restoreContentDigest", "sourceType", "sourceTagName", "sourceTagObjectId",
        "sourceContentDigest", "releaseSourceContentDigest", "projectedContentDigest", "stage", "sessionId", "expectedRevision", "expectedGeneration", "projectRevision", "synchronizedRefs", "skippedRefs", "scope", "skippedObjects",
        "designCount", "writtenDocuments", "designDigest", "preparedBindingsDigest", "warningCount", "retention");

    @Override
    @Transactional(propagation = Propagation.REQUIRES_NEW, timeout = 30)
    public OperationBeginResult begin(String appId, ApplicationVersionOperation.Type type, String key, String fingerprint,
            String expectedRevision, String expectedGeneration, JSONObject frozenInput, UserInfo user) {
        if (type == ApplicationVersionOperation.Type.RELEASE) throw invalid("domain_transaction_required");
        return beginIntent(appId, type, key, fingerprint, expectedRevision, expectedGeneration, frozenInput, user);
    }

    /** Release label reservation and intent must commit or roll back together. */
    @Override @Transactional(propagation = Propagation.MANDATORY)
    public OperationBeginResult beginInTransaction(String appId, ApplicationVersionOperation.Type type, String key, String fingerprint,
            String expectedRevision, String expectedGeneration, JSONObject frozenInput, UserInfo user) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) throw invalid("domain_transaction_required");
        if (type != ApplicationVersionOperation.Type.RELEASE && type != ApplicationVersionOperation.Type.IMPORT) throw invalid("phase_conflict");
        return beginIntent(appId, type, key, fingerprint, expectedRevision, expectedGeneration, frozenInput, user);
    }

    private OperationBeginResult beginIntent(String appId, ApplicationVersionOperation.Type type, String key, String fingerprint,
            String expectedRevision, String expectedGeneration, JSONObject frozenInput, UserInfo user) {
        ApplicationInfo app = authorize(applicationInfoDao.getObjectById(appId), user);
        validateKey(key); validateDigest(fingerprint); if (type == null) throw invalid("input");
        ApplicationVersionOperation old = operationDao.findByKey(app.getTopUnit(), app.getApplicationId(), key, false);
        if (old != null) return reuse(old, app, type, fingerprint, user);
        app = authorize(applicationInfoDao.getApplicationForUpdate(appId), user);
        // Current read after the project lock avoids a repeatable-read snapshot hiding a concurrent insert.
        old = operationDao.findByKey(app.getTopUnit(), app.getApplicationId(), key, true);
        if (old != null) return reuse(old, app, type, fingerprint, user);
        long revision = revision(expectedRevision), generation = revision(expectedGeneration);
        if (app.getProjectRevision() == null || app.getGeneration() == null
                || app.getProjectRevision() != revision || app.getGeneration() != generation) throw invalid("revision_conflict");
        JSONObject input = safeCopy(frozenInput, 8 << 20);
        if (input == null) throw invalid("input");
        String head = input.getString("expectedHead");
        if (head != null && !head.matches("[0-9a-f]{40}|[0-9a-f]{64}")) throw invalid("input");
        ApplicationVersionOperation operation = new ApplicationVersionOperation();
        operation.setOperationId(UuidOpt.getUuidAsString22()); operation.setTopUnit(app.getTopUnit()); operation.setApplicationId(app.getApplicationId());
        operation.setProjectIdentity(app.getProjectIdentity()); operation.setOperationType(type.name()); operation.setIdempotencyKey(key); operation.setRequestFingerprint(fingerprint);
        operation.setOperationState(ApplicationVersionOperation.State.RUNNING.name()); operation.setOperationPhase(ApplicationVersionOperation.Phase.PREPARED.name());
        operation.setExpectedRevision(revision); operation.setExpectedGeneration(generation); operation.setExpectedHead(head);
        operation.setFrozenInputJson(input); operation.setCheckpointJson(new JSONObject());
        Date now = new Date(); operation.setCreateTime(now); operation.setLastUpdateTime(now); operation.setCreator(user.getUserCode()); operation.setLastOperator(user.getUserCode());
        if (operationDao.insertIntent(operation) != 1) throw invalid("cas_conflict");
        return new OperationBeginResult(operation, true);
    }

    private OperationBeginResult reuse(ApplicationVersionOperation operation, ApplicationInfo app, ApplicationVersionOperation.Type type, String fingerprint, UserInfo user) {
        assertScope(operation, app, user);
        if (!type.name().equals(operation.getOperationType()) || !fingerprint.equals(operation.getRequestFingerprint())) throw invalid("idempotency_conflict");
        return new OperationBeginResult(operation, false);
    }

    @Override @Transactional(readOnly = true)
    public ApplicationVersionOperation getInternal(String appId, String id, UserInfo user) {
        ApplicationInfo app = authorize(applicationInfoDao.getObjectById(appId), user);
        ApplicationVersionOperation operation = operationDao.getObjectById(id); assertScope(operation, app, user); return operation;
    }

    @Override @Transactional(propagation = Propagation.MANDATORY)
    public ApplicationVersionOperation getForUpdate(String appId, String id, UserInfo user) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) throw invalid("domain_transaction_required");
        ApplicationInfo app = authorize(applicationInfoDao.getApplicationForUpdate(appId), user);
        ApplicationVersionOperation operation = operationDao.findForUpdate(id);
        assertScope(operation, app, user);
        return operation;
    }

    @Override @Transactional(readOnly = true)
    public JSONArray listPending(String appId, UserInfo user) {
        ApplicationInfo app = authorize(applicationInfoDao.getObjectById(appId), user);
        JSONArray result = new JSONArray();
        List<ApplicationVersionOperation> pending = operationDao.listPending(app.getTopUnit(), app.getApplicationId(), app.getProjectIdentity());
        if (pending != null) for (ApplicationVersionOperation operation : pending) {
            if (owns(operation, user)) result.add(view(operation));
        }
        return result;
    }

    /** Reserving the key under the same App lock as beginIntent fences a delayed request. */
    @Override @Transactional(propagation = Propagation.REQUIRES_NEW, timeout = 30)
    public JSONObject resolveUnaccepted(String appId, JSONObject tracking, UserInfo user) {
        JSONObject evidence = validateTracking(tracking);
        JSONObject command = evidence.getJSONObject("command");
        ApplicationInfo app = authorize(applicationInfoDao.getApplicationForUpdate(appId), user);
        String key = command.getString("idempotencyKey");
        ApplicationVersionOperation old = operationDao.findByKey(app.getTopUnit(), app.getApplicationId(), key, true);
        if (old != null) {
            assertScope(old, app, user);
            boolean stopped = old.getState() == ApplicationVersionOperation.State.ABANDONED
                    && old.getCheckpointJson() != null && old.getCheckpointJson().getBooleanValue("notAccepted");
            if (old.getType() != trackingType(evidence.getString("kind")) || (stopped || old.getType() == ApplicationVersionOperation.Type.RELEASE)
                    && !Objects.equals(old.getFrozenInputJson().getJSONObject("tracking"), evidence)) throw invalid("idempotency_conflict");
            return JSONObject.of("resolution", stopped ? "NOT_ACCEPTED" : "EXISTING", "operation", view(old));
        }
        if ("release".equals(evidence.getString("kind"))) ProjectReleaseManagerImpl.releaseTag(command.get("versionLabel"));
        ApplicationVersionOperation operation = new ApplicationVersionOperation();
        operation.setOperationId(UuidOpt.getUuidAsString22()); operation.setTopUnit(app.getTopUnit()); operation.setApplicationId(app.getApplicationId());
        operation.setProjectIdentity(app.getProjectIdentity()); operation.setOperationType(trackingType(evidence.getString("kind")).name());
        operation.setIdempotencyKey(key); operation.setRequestFingerprint(ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(evidence)));
        operation.setOperationState("ABANDONED"); operation.setOperationPhase("PREPARED");
        operation.setExpectedRevision(revision(command.getString("expectedRevision"))); operation.setExpectedGeneration(revision(command.getString("expectedGeneration")));
        operation.setFrozenInputJson(JSONObject.of("tracking", evidence));
        operation.setCheckpointJson(JSONObject.of("notAccepted", true, "resolvedBy", user.getUserCode()));
        Date now = new Date(); operation.setCreateTime(now); operation.setLastUpdateTime(now); operation.setCreator(user.getUserCode()); operation.setLastOperator(user.getUserCode());
        if (operationDao.insertIntent(operation) != 1) throw invalid("cas_conflict");
        return JSONObject.of("resolution", "NOT_ACCEPTED", "operation", view(operation));
    }

    /** IMPORT effects and DB_APPLIED are atomic under the App/operation locks. No external DDL is replayed. */
    @Override @Transactional(propagation = Propagation.REQUIRES_NEW, timeout = 30)
    public JSONObject reconcile(String appId, String id, JSONObject command, UserInfo user) {
        validateReview(command, false);
        ApplicationInfo app = authorize(applicationInfoDao.getApplicationForUpdate(appId), user);
        ApplicationVersionOperation operation = operationDao.findForUpdate(id); assertScope(operation, app, user);
        assertReviewState(operation, command);
        if (operation.getType() != ApplicationVersionOperation.Type.IMPORT) throw invalid("phase_conflict");
        ApplicationVersionOperation.State previous = operation.getState(); ApplicationVersionOperation.Phase phase = operation.getPhase();
        if (Set.of(ApplicationVersionOperation.State.SUCCEEDED, ApplicationVersionOperation.State.ABANDONED).contains(previous)) return view(operation);
        JSONObject checkpoint = operation.getCheckpointJson() == null ? new JSONObject() : copy(operation.getCheckpointJson());
        boolean applied = checkpoint.getBooleanValue("dbApplied");
        if (applied) {
            if (phase != ApplicationVersionOperation.Phase.DB_APPLIED || operation.getResultJson() == null || operation.getResultJson().isEmpty()) throw invalid("evidence_conflict");
            operation.setOperationState("SUCCEEDED"); operation.setOperationPhase("COMPLETED"); operation.setErrorCode(null); operation.setErrorDetail(null);
        } else {
            if (!Set.of(ApplicationVersionOperation.Phase.PREPARED, ApplicationVersionOperation.Phase.ARTIFACT_READY).contains(phase)) throw invalid("evidence_conflict");
            operation.setOperationState("FAILED"); operation.setErrorCode("IMPORT_RECONCILED_NOT_APPLIED");
            operation.setErrorDetail(I18nSupport.getMessage("error.project_version_operation.import_not_applied"));
        }
        checkpoint.put("reconciledBy", user.getUserCode()); checkpoint.put("reconciledAt", new Date().getTime()); operation.setCheckpointJson(checkpoint);
        save(operation, previous, phase, user); return view(operation);
    }

    @Override @Transactional(propagation = Propagation.REQUIRED, timeout = 30)
    public JSONObject takeOver(String appId, String id, JSONObject command, UserInfo user) {
        validateReview(command, true);
        ApplicationInfo app = authorize(applicationInfoDao.getApplicationForUpdate(appId), user);
        String group = SecurityMetadata.getUserGroupRoleCode(app.getTopUnit(), user.getUserCode(), app.getApplicationId());
        if (!SecurityMetadata.isTenantAdmin(app.getTopUnit(), user.getUserCode()) && !ConstValueRepo.GROUP_ROLE_MANAGER.equals(group)) throw invalid("authorization");
        ApplicationVersionOperation operation = operationDao.findForUpdate(id); assertProjectScope(operation, app);
        assertReviewState(operation, command);
        if (operation.getType() != ApplicationVersionOperation.Type.IMPORT) throw invalid("phase_conflict");
        JSONObject checkpoint = operation.getCheckpointJson() == null ? new JSONObject() : copy(operation.getCheckpointJson());
        checkpoint.put("reviewOperator", user.getUserCode()); checkpoint.put("reviewReason", command.getString("reason"));
        operation.setCheckpointJson(checkpoint);
        save(operation, operation.getState(), operation.getPhase(), user);
        return view(operation);
    }

    private static void validateReview(JSONObject command, boolean takeover) {
        Set<String> fields = takeover ? Set.of("expectedState", "expectedPhase", "reason") : Set.of("expectedState", "expectedPhase");
        if (command == null || !command.keySet().equals(fields) || !(command.get("expectedState") instanceof String)
                || !(command.get("expectedPhase") instanceof String)) throw invalid("input");
        if (takeover && (!(command.get("reason") instanceof String reason) || reason.isBlank() || reason.length() > 500)) throw invalid("input");
        if (takeover) validateDetail(command.getString("reason"));
    }

    /** An explicit administrator barrier invalidates delayed commands whose local key was lost. */
    @Override @Transactional(propagation = Propagation.REQUIRES_NEW, timeout = 30)
    public JSONObject resetTracking(String appId, JSONObject command, UserInfo user) {
        if (command == null || !command.keySet().equals(Set.of("expectedRevision", "expectedGeneration", "idempotencyKey", "evidenceDigest", "reason"))
                || command.values().stream().anyMatch(value -> !(value instanceof String)) || command.getString("reason").isBlank()
                || command.getString("reason").length() > 500) throw invalid("input");
        validateKey(command.getString("idempotencyKey")); validateDigest(command.getString("evidenceDigest")); validateDetail(command.getString("reason"));
        long revision = revision(command.getString("expectedRevision")), generation = revision(command.getString("expectedGeneration"));
        ApplicationInfo app = authorize(applicationInfoDao.getApplicationForUpdate(appId), user);
        String group = SecurityMetadata.getUserGroupRoleCode(app.getTopUnit(), user.getUserCode(), app.getApplicationId());
        if (!SecurityMetadata.isTenantAdmin(app.getTopUnit(), user.getUserCode()) && !ConstValueRepo.GROUP_ROLE_MANAGER.equals(group)) throw invalid("authorization");
        String fingerprint = ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(command));
        ApplicationVersionOperation original = operationDao.findByKey(app.getTopUnit(), app.getApplicationId(), command.getString("idempotencyKey"), true);
        if (original != null) {
            assertScope(original, app, user);
            if (!fingerprint.equals(original.getRequestFingerprint()) || original.getResultJson() == null
                    || !"TRACKING_RESET".equals(original.getResultJson().getString("resolution"))) throw invalid("idempotency_conflict");
            return copy(original.getResultJson());
        }
        if (!Objects.equals(app.getProjectRevision(), revision) || !Objects.equals(app.getGeneration(), generation)) throw invalid("revision_conflict");
        List<ApplicationVersionOperation> uncertain = operationDao.listObjectsBySql("select * from F_APPLICATION_VERSION_OPERATION where TOP_UNIT=? and APPLICATION_ID=? "
                        + "and PROJECT_IDENTITY=? and OPERATION_STATE in ('RUNNING','NEEDS_REVIEW') order by OPERATION_ID for update",
                new Object[]{app.getTopUnit(), app.getApplicationId(), app.getProjectIdentity()});
        if (uncertain != null && !uncertain.isEmpty()) throw invalid("pending_review_required");
        JSONObject result = writeGate.execute(appId, command.getString("expectedGeneration"), user, ProjectWriteGateManager.WriteMode.VERSION, () -> {
            writeGate.markChanged(appId);
            return writeGate.projectState(appId);
        });
        ApplicationVersionOperation journal = new ApplicationVersionOperation();
        journal.setOperationId(UuidOpt.getUuidAsString22()); journal.setTopUnit(app.getTopUnit()); journal.setApplicationId(app.getApplicationId());
        journal.setProjectIdentity(app.getProjectIdentity()); journal.setOperationType("IMPORT"); journal.setIdempotencyKey(command.getString("idempotencyKey"));
        journal.setRequestFingerprint(fingerprint); journal.setOperationState("ABANDONED"); journal.setOperationPhase("PREPARED");
        journal.setExpectedRevision(revision); journal.setExpectedGeneration(generation); journal.setFrozenInputJson(copy(command));
        result.put("resolution", "TRACKING_RESET"); result.put("operationId", journal.getOperationId()); result.put("evidenceDigest", command.getString("evidenceDigest"));
        journal.setCheckpointJson(JSONObject.of("trackingReset", true));
        Date now = new Date(); journal.setCreateTime(now); journal.setLastUpdateTime(now); journal.setCreator(user.getUserCode()); journal.setLastOperator(user.getUserCode());
        if (operationDao.insertIntent(journal) != 1) throw invalid("cas_conflict");
        journal.setResultJson(result); save(journal, ApplicationVersionOperation.State.ABANDONED, ApplicationVersionOperation.Phase.PREPARED, user);
        return copy(result);
    }
    private static void assertReviewState(ApplicationVersionOperation operation, JSONObject command) {
        if (!operation.getOperationState().equals(command.getString("expectedState")) || !operation.getOperationPhase().equals(command.getString("expectedPhase"))) throw invalid("phase_conflict");
    }
    private static ApplicationVersionOperation.Type trackingType(String kind) {
        if (kind == null) throw invalid("input");
        return switch (kind) {
            case "snapshot" -> ApplicationVersionOperation.Type.SNAPSHOT;
            case "release" -> ApplicationVersionOperation.Type.RELEASE;
            case "import", "import-design" -> ApplicationVersionOperation.Type.IMPORT;
            case "restore" -> ApplicationVersionOperation.Type.RESTORE;
            case "sync" -> ApplicationVersionOperation.Type.GIT_SYNC;
            default -> throw invalid("input");
        };
    }
    private static JSONObject validateTracking(JSONObject tracking) {
        if (tracking == null || !Set.of("kind", "command", "sessionId").containsAll(tracking.keySet())
                || !(tracking.get("command") instanceof JSONObject command)) throw invalid("input");
        ApplicationVersionOperation.Type type = trackingType(tracking.getString("kind"));
        if (!Set.of("planId", "fingerprint", "idempotencyKey", "expectedRevision", "expectedGeneration", "expectedHead", "configRevision", "note", "versionLabel").containsAll(command.keySet())
                || type != ApplicationVersionOperation.Type.RELEASE && command.containsKey("versionLabel")) throw invalid("input");
        if (!(command.get("planId") instanceof String id) || !id.matches("[A-Za-z0-9_-]{22}")
                || !(command.get("fingerprint") instanceof String fingerprint) || !(command.get("idempotencyKey") instanceof String key)
                || !(command.get("expectedRevision") instanceof String expectedRevision) || !(command.get("expectedGeneration") instanceof String expectedGeneration)) throw invalid("input");
        validateDigest(fingerprint); validateKey(key); revision(expectedRevision); revision(expectedGeneration);
        if (command.get("expectedHead") != null && (!(command.get("expectedHead") instanceof String head) || !head.matches("[0-9a-f]{40}|[0-9a-f]{64}"))) throw invalid("input");
        if (command.containsKey("configRevision")) {
            if (!(command.get("configRevision") instanceof String configRevision)) throw invalid("input");
            revision(configRevision);
        }
        if (command.get("note") != null && (!(command.get("note") instanceof String note) || note.length() > 2000 || note.indexOf('\u0000') >= 0)) throw invalid("input");
        if (tracking.containsKey("sessionId") && (!(tracking.get("sessionId") instanceof String session) || !session.matches("[A-Za-z0-9_-]{22}"))) throw invalid("input");
        return safeCopy(tracking, 32 << 10);
    }

    @Override @Transactional(readOnly = true)
    public ApplicationVersionOperation getInternalByIdempotency(String appId, String key, UserInfo user) {
        ApplicationInfo app = authorize(applicationInfoDao.getObjectById(appId), user); validateKey(key);
        ApplicationVersionOperation operation = operationDao.findByKey(app.getTopUnit(), app.getApplicationId(), key, false);
        if (operation != null) assertScope(operation, app, user); return operation;
    }

    @Override @Transactional(readOnly = true)
    public JSONObject getOperation(String appId, String id, UserInfo user) { return view(getInternal(appId, id, user)); }
    @Override @Transactional(readOnly = true)
    public JSONObject getByIdempotency(String appId, String key, UserInfo user) {
        ApplicationVersionOperation operation = getInternalByIdempotency(appId, key, user); return operation == null ? null : view(operation);
    }

    @Override @Transactional(propagation = Propagation.REQUIRES_NEW, timeout = 30)
    public ApplicationVersionOperation recordPhase(String appId, String id, ApplicationVersionOperation.Phase expected, ApplicationVersionOperation.Phase next,
            JSONObject checkpoint, String artifactKey, String protectionKey, String digest, UserInfo user) {
        ApplicationVersionOperation operation = locked(appId, id, expected, user);
        if (operation.getState() != ApplicationVersionOperation.State.RUNNING || !allowed(operation.getType(), expected, next)) throw invalid("phase_conflict");
        operation.setArtifactKey(immutable(operation.getArtifactKey(), artifactKey, true));
        operation.setProtectionArtifactKey(immutable(operation.getProtectionArtifactKey(), protectionKey, true));
        operation.setContentDigest(immutable(operation.getContentDigest(), digest, false));
        if (operation.getFrozenInputJson() != null && operation.getFrozenInputJson().get("contentDigest") != null
                && operation.getContentDigest() != null && !operation.getContentDigest().equals(operation.getFrozenInputJson().get("contentDigest"))) throw invalid("evidence_conflict");
        if (next == ApplicationVersionOperation.Phase.ARTIFACT_READY && (operation.getArtifactKey() == null || operation.getContentDigest() == null
                || operation.getType() == ApplicationVersionOperation.Type.RESTORE && operation.getProtectionArtifactKey() == null)) throw invalid("artifact_required");
        operation.setCheckpointJson(appendCheckpoint(operation, checkpoint, false));
        operation.setOperationPhase(next.name()); save(operation, ApplicationVersionOperation.State.RUNNING, expected, user); return operation;
    }

    @Override @Transactional(propagation = Propagation.MANDATORY)
    public ApplicationVersionOperation recordDbApplied(String appId, String id, ApplicationVersionOperation.Phase expected, JSONObject checkpoint, JSONObject result, UserInfo user) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) throw invalid("domain_transaction_required");
        ApplicationVersionOperation operation = locked(appId, id, expected, user);
        if (operation.getState() != ApplicationVersionOperation.State.RUNNING || expected != ApplicationVersionOperation.Phase.ARTIFACT_READY
                || !Set.of(ApplicationVersionOperation.Type.RESTORE, ApplicationVersionOperation.Type.IMPORT).contains(operation.getType())) throw invalid("phase_conflict");
        JSONObject receipt = safeCopy(result, 256 << 10);
        if (receipt == null) throw invalid("input");
        if (!(receipt.get("appliedRevision") instanceof String)) throw invalid("input");
        revision(receipt.getString("appliedRevision"));
        String generation = receipt.getString("appliedGeneration") == null ? receipt.getString("generation") : receipt.getString("appliedGeneration"); revision(generation);
        if (!(receipt.get("appliedGeneration") instanceof String) && !(receipt.get("generation") instanceof String)) throw invalid("input");
        JSONObject evidence = checkpoint == null ? new JSONObject() : new JSONObject(checkpoint); evidence.put("dbApplied", true);
        evidence.put("appliedRevision", receipt.getString("appliedRevision")); evidence.put("generation", generation);
        operation.setCheckpointJson(appendCheckpoint(operation, evidence, operation.getType() == ApplicationVersionOperation.Type.RESTORE)); operation.setResultJson(append(operation.getResultJson(), receipt));
        operation.setOperationPhase(ApplicationVersionOperation.Phase.DB_APPLIED.name());
        if (operation.getType() == ApplicationVersionOperation.Type.RESTORE) ProjectRestoreAppliedArchiveSupport.read(operation);
        save(operation, ApplicationVersionOperation.State.RUNNING, expected, user); return operation;
    }

    @Override @Transactional(propagation = Propagation.REQUIRES_NEW, timeout = 30)
    public ApplicationVersionOperation markSucceeded(String appId, String id, ApplicationVersionOperation.Phase expected, JSONObject result, UserInfo user) {
        ApplicationVersionOperation operation = locked(appId, id, expected, user);
        if (operation.getType() == ApplicationVersionOperation.Type.RELEASE) throw invalid("domain_transaction_required");
        return complete(operation, expected, result, user);
    }

    /** Release state and its success receipt share the caller's platform transaction. */
    @Override @Transactional(propagation = Propagation.MANDATORY)
    public ApplicationVersionOperation markSucceededInTransaction(String appId, String id, ApplicationVersionOperation.Phase expected, JSONObject result, UserInfo user) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) throw invalid("domain_transaction_required");
        ApplicationVersionOperation operation = locked(appId, id, expected, user);
        if (operation.getType() != ApplicationVersionOperation.Type.RELEASE) throw invalid("phase_conflict");
        return complete(operation, expected, result, user);
    }

    private ApplicationVersionOperation complete(ApplicationVersionOperation operation, ApplicationVersionOperation.Phase expected, JSONObject result, UserInfo user) {
        boolean permitted = switch (operation.getType()) {
            case GIT_SYNC -> expected == ApplicationVersionOperation.Phase.REMOTE_VERIFIED;
            case IMPORT -> expected == ApplicationVersionOperation.Phase.DB_APPLIED;
            case RELEASE -> expected == ApplicationVersionOperation.Phase.TAG_CREATED
                    || expected == ApplicationVersionOperation.Phase.REMOTE_VERIFIED;
            case SNAPSHOT -> expected == ApplicationVersionOperation.Phase.LOCAL_COMMITTED || expected == ApplicationVersionOperation.Phase.REMOTE_VERIFIED;
            case RESTORE -> expected == ApplicationVersionOperation.Phase.DB_APPLIED || expected == ApplicationVersionOperation.Phase.LOCAL_COMMITTED || expected == ApplicationVersionOperation.Phase.REMOTE_VERIFIED;
        };
        if (operation.getState() != ApplicationVersionOperation.State.RUNNING || !permitted) throw invalid("phase_conflict");
        JSONObject receipt = safeCopy(result, 256 << 10);
        if (receipt == null || receipt.isEmpty()) throw invalid("input");
        if (operation.getType() == ApplicationVersionOperation.Type.RELEASE && expected == ApplicationVersionOperation.Phase.TAG_CREATED) {
            JSONObject repository = operation.getFrozenInputJson() == null ? null : operation.getFrozenInputJson().getJSONObject("repository");
            if (repository == null || !Boolean.FALSE.equals(repository.get("enabled"))
                    || !Boolean.FALSE.equals(receipt.get("remoteVerified")) || !"LOCAL_ONLY".equals(receipt.getString("syncStatus")))
                throw invalid("phase_conflict");
        }
        operation.setResultJson(append(operation.getResultJson(), receipt));
        operation.setOperationState(ApplicationVersionOperation.State.SUCCEEDED.name()); operation.setOperationPhase(ApplicationVersionOperation.Phase.COMPLETED.name());
        operation.setErrorCode(null); operation.setErrorDetail(null); save(operation, ApplicationVersionOperation.State.RUNNING, expected, user); return operation;
    }

    @Override @Transactional(propagation = Propagation.REQUIRES_NEW, timeout = 30)
    public ApplicationVersionOperation markFailed(String appId, String id, ApplicationVersionOperation.Phase expected, String code, String detail, UserInfo user) {
        return markAttention(appId, id, expected, ApplicationVersionOperation.State.FAILED, code, detail, user);
    }
    @Override @Transactional(propagation = Propagation.REQUIRES_NEW, timeout = 30)
    public ApplicationVersionOperation markNeedsReview(String appId, String id, ApplicationVersionOperation.Phase expected, String code, String detail, UserInfo user) {
        return markAttention(appId, id, expected, ApplicationVersionOperation.State.NEEDS_REVIEW, code, detail, user);
    }
    private ApplicationVersionOperation markAttention(String appId, String id, ApplicationVersionOperation.Phase expected, ApplicationVersionOperation.State next, String code, String detail, UserInfo user) {
        ApplicationVersionOperation operation = locked(appId, id, expected, user); ApplicationVersionOperation.State previous = operation.getState();
        if (Set.of(ApplicationVersionOperation.State.SUCCEEDED, ApplicationVersionOperation.State.ABANDONED).contains(previous)
                || code == null || !code.matches("[A-Za-z0-9_.-]{1,64}")) throw invalid("phase_conflict");
        validateDetail(detail); operation.setOperationState(next.name()); operation.setErrorCode(code); operation.setErrorDetail(detail);
        save(operation, previous, expected, user); return operation;
    }

    @Override @Transactional(propagation = Propagation.REQUIRES_NEW, timeout = 30)
    public ApplicationVersionOperation retry(String appId, String id, ApplicationVersionOperation.Phase expected, UserInfo user) {
        ApplicationVersionOperation operation = locked(appId, id, expected, user); ApplicationVersionOperation.State previous = operation.getState();
        if (!Set.of(ApplicationVersionOperation.State.FAILED, ApplicationVersionOperation.State.NEEDS_REVIEW).contains(previous)) throw invalid("phase_conflict");
        operation.setOperationState(ApplicationVersionOperation.State.RUNNING.name()); operation.setErrorCode(null); operation.setErrorDetail(null);
        save(operation, previous, expected, user); return operation;
    }

    /** A journal-only terminal decision. It never calls a repository or mutates the applied project. */
    @Override @Transactional(propagation = Propagation.REQUIRES_NEW, timeout = 30)
    public JSONObject abandonGitSync(String appId, String id, JSONObject command, UserInfo user) {
        if (command == null || !command.keySet().equals(Set.of("expectedState", "expectedPhase", "confirmStopGitSync"))
                || !Boolean.TRUE.equals(command.get("confirmStopGitSync")) || !(command.get("expectedState") instanceof String state)
                || !Set.of("FAILED", "NEEDS_REVIEW").contains(state) || !(command.get("expectedPhase") instanceof String phase)
                || !Set.of("ARTIFACT_READY", "DB_APPLIED", "LOCAL_COMMITTED", "TAG_CREATED", "BRANCH_PUSHED", "TAG_PUSHED", "REMOTE_VERIFIED").contains(phase)) throw invalid("input");
        ApplicationVersionOperation.Phase expected = ApplicationVersionOperation.Phase.valueOf(phase);
        ApplicationVersionOperation operation = locked(appId, id, expected, user);
        if (!automaticGitSyncCanStop(operation)) throw invalid("phase_conflict");
        if (operation.getState() == ApplicationVersionOperation.State.ABANDONED) {
            if (operation.getCheckpointJson() == null || !operation.getCheckpointJson().getBooleanValue("gitSyncAbandoned")
                    || !state.equals(operation.getCheckpointJson().getString("abandonedFromState"))) throw invalid("phase_conflict");
            return view(operation);
        }
        if (!state.equals(operation.getOperationState())) throw invalid("phase_conflict");
        ApplicationVersionOperation.State previous = operation.getState();
        JSONObject checkpoint = operation.getCheckpointJson() == null ? new JSONObject() : copy(operation.getCheckpointJson());
        String archiveField = ProjectRestoreAppliedArchiveSupport.ARCHIVE_FIELD;
        Object appliedArchive = checkpoint.remove(archiveField);
        checkpoint = append(checkpoint, JSONObject.of("gitSyncAbandoned", true,
                "abandonedAt", new Date(), "abandonedBy", user.getUserCode(), "abandonedFromState", state));
        // Stopping future writes must remain possible when the frozen result itself needs review.
        // Preserve the exact opaque evidence without decoding or repairing it.
        if (appliedArchive != null) checkpoint.put(archiveField, appliedArchive);
        operation.setCheckpointJson(checkpoint);
        operation.setOperationState(ApplicationVersionOperation.State.ABANDONED.name());
        // Keep the last verified phase, immutable result, errors and all commit/ref/remote evidence.
        save(operation, previous, expected, user); return view(operation);
    }

    @Override @Transactional(propagation = Propagation.REQUIRES_NEW, timeout = 30)
    public JSONObject abandonManualGitSync(String appId, String id, JSONObject command, UserInfo user) {
        if (command == null || !command.keySet().equals(Set.of("expectedState", "expectedPhase", "confirmStopSync"))
                || !Boolean.TRUE.equals(command.get("confirmStopSync")) || !(command.get("expectedState") instanceof String state)
                || !Set.of("FAILED", "NEEDS_REVIEW").contains(state) || !(command.get("expectedPhase") instanceof String phase)
                || !Set.of("PREPARED", "REMOTE_VERIFIED").contains(phase)) throw invalid("input");
        ApplicationVersionOperation.Phase expected = ApplicationVersionOperation.Phase.valueOf(phase);
        ApplicationVersionOperation operation = locked(appId, id, expected, user);
        if (operation.getType() != ApplicationVersionOperation.Type.GIT_SYNC) throw invalid("phase_conflict");
        if (operation.getState() == ApplicationVersionOperation.State.ABANDONED) {
            if (!state.equals(operation.getCheckpointJson().getString("abandonedFromState"))) throw invalid("phase_conflict");
            return view(operation);
        }
        if (!state.equals(operation.getOperationState())) throw invalid("phase_conflict");
        ApplicationVersionOperation.State previous = operation.getState();
        operation.setCheckpointJson(append(operation.getCheckpointJson(), JSONObject.of("manualSyncAbandoned", true,
                "abandonedFromState", state, "abandonedAt", new Date().getTime(), "abandonedBy", user.getUserCode())));
        operation.setOperationState(ApplicationVersionOperation.State.ABANDONED.name());
        save(operation, previous, expected, user); return view(operation);
    }

    @Override @Transactional(propagation = Propagation.REQUIRES_NEW, timeout = 30)
    public int recoverInterruptedOperations() {
        try { operationDao.assertSchemaAvailable(); }
        catch (RuntimeException error) { throw invalid("migration_required"); }
        return operationDao.markInterruptedRunning(new Date(), I18nSupport.getMessage("error.project_version_operation.interrupted"));
    }

    private ApplicationVersionOperation locked(String appId, String id, ApplicationVersionOperation.Phase expected, UserInfo user) {
        ApplicationInfo app = authorize(applicationInfoDao.getObjectById(appId), user);
        ApplicationVersionOperation operation = operationDao.findForUpdate(id); assertScope(operation, app, user);
        if (expected == null || operation.getPhase() != expected) throw invalid("phase_conflict"); return operation;
    }
    private void save(ApplicationVersionOperation operation, ApplicationVersionOperation.State state, ApplicationVersionOperation.Phase phase, UserInfo user) {
        operation.setLastUpdateTime(new Date()); operation.setLastOperator(user.getUserCode());
        if (operationDao.compareAndSet(operation, state.name(), phase.name()) != 1) throw invalid("cas_conflict");
    }
    private static boolean allowed(ApplicationVersionOperation.Type type, ApplicationVersionOperation.Phase from, ApplicationVersionOperation.Phase to) {
        if (to == null || to == ApplicationVersionOperation.Phase.COMPLETED) return false;
        if (to == ApplicationVersionOperation.Phase.DB_APPLIED)
            return type == ApplicationVersionOperation.Type.RESTORE && from == ApplicationVersionOperation.Phase.DB_APPLIED;
        if (from == to) return true; // Append more evidence at the same verified stage.
        return switch (type) {
            case GIT_SYNC -> from == ApplicationVersionOperation.Phase.PREPARED && to == ApplicationVersionOperation.Phase.REMOTE_VERIFIED;
            case IMPORT -> from == ApplicationVersionOperation.Phase.PREPARED && to == ApplicationVersionOperation.Phase.ARTIFACT_READY;
            case SNAPSHOT -> edge(from, to, ApplicationVersionOperation.Phase.PREPARED, ApplicationVersionOperation.Phase.ARTIFACT_READY,
                ApplicationVersionOperation.Phase.LOCAL_COMMITTED, ApplicationVersionOperation.Phase.BRANCH_PUSHED, ApplicationVersionOperation.Phase.REMOTE_VERIFIED);
            case RESTORE -> from == ApplicationVersionOperation.Phase.PREPARED && to == ApplicationVersionOperation.Phase.ARTIFACT_READY
                || edge(from, to, ApplicationVersionOperation.Phase.DB_APPLIED, ApplicationVersionOperation.Phase.LOCAL_COMMITTED,
                    ApplicationVersionOperation.Phase.BRANCH_PUSHED, ApplicationVersionOperation.Phase.REMOTE_VERIFIED);
            case RELEASE -> edge(from, to, ApplicationVersionOperation.Phase.PREPARED, ApplicationVersionOperation.Phase.ARTIFACT_READY,
                ApplicationVersionOperation.Phase.LOCAL_COMMITTED, ApplicationVersionOperation.Phase.TAG_CREATED, ApplicationVersionOperation.Phase.BRANCH_PUSHED,
                ApplicationVersionOperation.Phase.TAG_PUSHED, ApplicationVersionOperation.Phase.REMOTE_VERIFIED);
        };
    }
    private static boolean edge(ApplicationVersionOperation.Phase from, ApplicationVersionOperation.Phase to, ApplicationVersionOperation.Phase... path) {
        for (int index = 0; index + 1 < path.length; index++) if (path[index] == from && path[index + 1] == to) return true; return false;
    }

    private static String immutable(String old, String value, boolean artifact) {
        if (value == null) return old;
        if (artifact) {
            if (value.length() > 255 || !value.matches("[A-Za-z0-9._/-]+") || value.startsWith("/")
                    || List.of(value.split("/", -1)).stream().anyMatch(part -> part.isEmpty() || part.equals(".") || part.equals(".."))) throw invalid("input");
        } else validateDigest(value);
        if (old != null && !old.equals(value)) throw invalid("evidence_conflict"); return value;
    }
    private static JSONObject append(JSONObject original, JSONObject patch) {
        JSONObject result = original == null ? new JSONObject() : copy(original);
        if (patch == null) return result;
        for (String field : patch.keySet()) {
            Object value = patch.get(field);
            if (!result.containsKey(field)) result.put(field, value);
            else if (result.get(field) instanceof JSONObject old && value instanceof JSONObject current) result.put(field, append(old, current));
            else if (!java.util.Arrays.equals(ProjectArchiveSupport.canonicalBytes(result.get(field)), ProjectArchiveSupport.canonicalBytes(value))) throw invalid("evidence_conflict");
        }
        if (JSON.toJSONString(result, JSONWriter.Feature.WriteMapNullValue).getBytes(StandardCharsets.UTF_8).length > 256 << 10) throw invalid("input");
        return result;
    }
    /** The validated compressed native archive is immutable internal evidence; ordinary metadata stays bounded. */
    private static JSONObject appendCheckpoint(ApplicationVersionOperation operation, JSONObject patch, boolean freezeRestoreArchive) {
        String field = ProjectRestoreAppliedArchiveSupport.ARCHIVE_FIELD;
        JSONObject original = operation.getCheckpointJson();
        boolean originalArchive = original != null && original.containsKey(field), incomingArchive = patch != null && patch.containsKey(field);
        if (incomingArchive && !freezeRestoreArchive || freezeRestoreArchive && (!incomingArchive || originalArchive)) throw invalid("evidence_conflict");
        if (originalArchive) ProjectRestoreAppliedArchiveSupport.read(operation);
        JSONObject metadata = original == null ? null : new JSONObject(original), additions = patch == null ? null : new JSONObject(patch);
        Object archive = originalArchive ? metadata.remove(field) : incomingArchive ? additions.remove(field) : null;
        if (additions != null) additions.remove(field);
        JSONObject result = append(metadata, safeCopy(additions, 256 << 10));
        if (originalArchive || incomingArchive) result.put(field, archive);
        return result;
    }
    private static JSONObject safeCopy(JSONObject value, int maxBytes) {
        if (value == null) return null;
        assertSafe(value, 0);
        if (JSON.toJSONString(value, JSONWriter.Feature.WriteMapNullValue).getBytes(StandardCharsets.UTF_8).length > maxBytes) throw invalid("input"); return copy(value);
    }
    private static JSONObject copy(JSONObject value) { return JSON.parseObject(JSON.toJSONString(value, JSONWriter.Feature.WriteMapNullValue)); }
    private static void assertSafe(Object value, int depth) {
        if (depth > 64) throw invalid("input");
        if (value instanceof Map<?, ?> object) for (Map.Entry<?, ?> entry : object.entrySet()) {
            String key = String.valueOf(entry.getKey()); if (FORBIDDEN.contains(key.replace("_", "").replace("-", "").toLowerCase(java.util.Locale.ROOT))) throw invalid("unsafe_input");
            if ("repositoryUrl".equals(key) && entry.getValue() != null && !"".equals(entry.getValue())) {
                try { URI uri = URI.create(entry.getValue().toString()); if (!("http".equals(uri.getScheme()) || "https".equals(uri.getScheme())) || uri.getHost() == null || uri.getUserInfo() != null || uri.getQuery() != null || uri.getFragment() != null) throw invalid("unsafe_input"); }
                catch (IllegalArgumentException error) { throw invalid("unsafe_input"); }
            }
            assertSafe(entry.getValue(), depth + 1);
        } else if (value instanceof Collection<?> values) for (Object child : values) assertSafe(child, depth + 1);
        else if (value != null && !(value instanceof String) && !(value instanceof Number) && !(value instanceof Boolean)) throw invalid("unsafe_input");
    }
    private static void validateDetail(String value) {
        if (value != null && (value.length() > 2000 || value.matches("(?s).*(^|[\\s\"'=])[A-Za-z]:[/\\\\].*")
                || value.matches("(?s).*(^|[\\s\"'=])/(?:[^\\s/]+/)+[^\\s]*.*") || value.toLowerCase(java.util.Locale.ROOT).contains("bearer "))) throw invalid("unsafe_input");
    }
    private static void validateKey(String value) { if (value == null || !value.matches("[!-~]{1,64}")) throw invalid("input"); }
    private static void validateDigest(String value) { if (value == null || !value.matches("[0-9a-f]{64}")) throw invalid("input"); }
    private static long revision(String value) {
        if (value == null || !value.matches("0|[1-9][0-9]*")) throw invalid("input");
        try { return Long.parseLong(value); } catch (NumberFormatException error) { throw invalid("input"); }
    }
    private static ApplicationInfo authorize(ApplicationInfo app, UserInfo user) {
        if (app == null || user == null || user.getUserCode() == null || user.getUserCode().isBlank() || user.getUserCode().length() > 32) throw invalid("authorization");
        SecurityMetadata.assertAdminOrDeveloper(app.getTopUnit(), app.getApplicationId(), user.getUserCode());
        if (!ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(app.getAppStatus())) throw invalid("application_unavailable");
        if (app.getTopUnit() == null || app.getTopUnit().length() > 32 || app.getApplicationId() == null || app.getApplicationId().length() > 32
                || app.getProjectIdentity() == null || !app.getProjectIdentity().matches("[A-Za-z0-9_-]{22}")) throw invalid("migration_required"); return app;
    }
    private static void assertScope(ApplicationVersionOperation operation, ApplicationInfo app, UserInfo user) {
        assertProjectScope(operation, app);
        if (!owns(operation, user)) throw invalid("operation_unavailable");
    }
    private static boolean owns(ApplicationVersionOperation operation, UserInfo user) {
        String reviewer = operation.getCheckpointJson() == null ? null : operation.getCheckpointJson().getString("reviewOperator");
        return user.getUserCode().equals(reviewer == null ? operation.getCreator() : reviewer);
    }
    private static void assertProjectScope(ApplicationVersionOperation operation, ApplicationInfo app) {
        if (operation == null || !app.getTopUnit().equals(operation.getTopUnit()) || !app.getApplicationId().equals(operation.getApplicationId())
                || !app.getProjectIdentity().equals(operation.getProjectIdentity())) throw invalid("operation_unavailable");
        try { operation.getType(); operation.getState(); operation.getPhase(); }
        catch (RuntimeException error) { throw invalid("operation_unavailable"); }
    }
    private static JSONObject view(ApplicationVersionOperation operation) {
        JSONObject evidence = publicFields(operation.getCheckpointJson(), SAFE_EVIDENCE), result = publicFields(operation.getResultJson(), SAFE_RESULT);
        JSONObject view = JSONObject.of("operationId", operation.getOperationId(), "operationType", operation.getOperationType(), "state", operation.getOperationState(),
                "phase", operation.getOperationPhase(), "dbApplied", evidence.getBooleanValue("dbApplied"), "canRetry", Set.of("FAILED", "NEEDS_REVIEW").contains(operation.getOperationState()),
                "expectedRevision", String.valueOf(operation.getExpectedRevision()), "expectedGeneration", String.valueOf(operation.getExpectedGeneration()),
                "contentDigest", operation.getContentDigest(), "createTime", operation.getCreateTime(), "lastUpdateTime", operation.getLastUpdateTime(), "checkpoint", evidence, "result", result);
        view.put("canReconcile", operation.getType() == ApplicationVersionOperation.Type.IMPORT
                && !Set.of(ApplicationVersionOperation.State.SUCCEEDED, ApplicationVersionOperation.State.ABANDONED).contains(operation.getState()));
        JSONObject input = operation.getFrozenInputJson();
        if (input != null && input.get("tracking") instanceof JSONObject tracking) view.put("tracking", validateTracking(tracking));
        for (String field : List.of("commitId", "tagName", "tagObjectId", "counts", "syncStatus", "appliedRevision", "appliedGeneration", "generation", "stage", "sessionId",
                "sourceType", "sourceTagName", "sourceTagObjectId", "sourceContentDigest", "releaseSourceContentDigest", "projectedContentDigest")) {
            if (result.containsKey(field)) view.put(field, result.get(field)); else if (evidence.containsKey(field)) view.put(field, evidence.get(field));
        }
        if (evidence.getBooleanValue("dbApplied") && result.get("changed") instanceof Boolean) view.put("changed", result.get("changed"));
        boolean restoreApplied = operation.getType() == ApplicationVersionOperation.Type.RESTORE && evidence.getBooleanValue("dbApplied");
        view.put("canAbandonManualSync", operation.getType() == ApplicationVersionOperation.Type.GIT_SYNC
                && Set.of(ApplicationVersionOperation.State.FAILED, ApplicationVersionOperation.State.NEEDS_REVIEW).contains(operation.getState()));
        view.put("canAbandonGitSync", automaticGitSyncCanStop(operation)
                && Set.of(ApplicationVersionOperation.State.FAILED, ApplicationVersionOperation.State.NEEDS_REVIEW).contains(operation.getState()));
        if (operation.getState() == ApplicationVersionOperation.State.ABANDONED && evidence.getBooleanValue("gitSyncAbandoned")) view.put("syncStatus", "GIT_SYNC_ABANDONED");
        else if (restoreApplied && operation.getState() != ApplicationVersionOperation.State.SUCCEEDED) view.put("syncStatus", "DB_APPLIED_GIT_PENDING");
        if (operation.getErrorCode() != null) view.put("error", JSONObject.of("code", operation.getErrorCode(), "detail", operation.getErrorDetail())); return view;
    }
    private static boolean automaticGitSyncCanStop(ApplicationVersionOperation operation) {
        boolean dbApplied = operation.getCheckpointJson() != null && operation.getCheckpointJson().getBooleanValue("dbApplied");
        return switch (operation.getType()) {
            case SNAPSHOT -> !dbApplied && Set.of(ApplicationVersionOperation.Phase.ARTIFACT_READY,
                    ApplicationVersionOperation.Phase.LOCAL_COMMITTED, ApplicationVersionOperation.Phase.BRANCH_PUSHED,
                    ApplicationVersionOperation.Phase.REMOTE_VERIFIED).contains(operation.getPhase());
            case RELEASE -> !dbApplied && Set.of(ApplicationVersionOperation.Phase.ARTIFACT_READY,
                    ApplicationVersionOperation.Phase.LOCAL_COMMITTED, ApplicationVersionOperation.Phase.TAG_CREATED,
                    ApplicationVersionOperation.Phase.BRANCH_PUSHED, ApplicationVersionOperation.Phase.TAG_PUSHED,
                    ApplicationVersionOperation.Phase.REMOTE_VERIFIED).contains(operation.getPhase());
            case RESTORE -> dbApplied && Set.of(ApplicationVersionOperation.Phase.DB_APPLIED,
                    ApplicationVersionOperation.Phase.LOCAL_COMMITTED, ApplicationVersionOperation.Phase.BRANCH_PUSHED,
                    ApplicationVersionOperation.Phase.REMOTE_VERIFIED).contains(operation.getPhase());
            default -> false;
        };
    }
    private static JSONObject publicFields(JSONObject value, Set<String> fields) {
        JSONObject result = new JSONObject(); if (value != null) for (String field : fields) if (value.containsKey(field)) result.put(field, copyValue(value.get(field))); return result;
    }
    private static Object copyValue(Object value) { return JSON.parse(JSON.toJSONString(value, JSONWriter.Feature.WriteMapNullValue)); }
    private static ObjectException invalid(String key) { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_version_operation." + key)); }
}
