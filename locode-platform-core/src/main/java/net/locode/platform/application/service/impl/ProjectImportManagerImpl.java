package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.OperationBeginResult;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.*;
import net.locode.platform.application.service.ProjectImportApplyManager.FrozenPlan;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.system.po.UserInfo;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Objects;
import java.util.Set;

/** 不跨文件IO持有数据库事务，避免旧RR读视图进入实际APPEND事务。 */
@Service("projectImportManager")
@Transactional(propagation = Propagation.NOT_SUPPORTED)
public class ProjectImportManagerImpl implements ProjectImportManager {
    private static final Logger logger = LoggerFactory.getLogger(ProjectImportManagerImpl.class);
    @Autowired private ProjectImportPlanManager plans;
    @Autowired private ProjectImportApplyManager applyManager;
    @Autowired private ProjectVersionArtifactManager artifacts;
    @Autowired private ApplicationVersionOperationManager operations;
    @Autowired private ObjectProvider<ProjectImportSessionManager> sessions;
    private static final Set<String> FIELDS = Set.of("planId", "fingerprint", "idempotencyKey", "expectedRevision", "expectedGeneration");

    @Override
    public JSONObject execute(String appId, JSONObject command, UserInfo user) throws Exception {
        validate(command);
        JSONObject requestFacts = new JSONObject(command); requestFacts.remove("idempotencyKey");
        String requestFingerprint = ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(requestFacts));
        ApplicationVersionOperation old = operations.getInternalByIdempotency(appId, command.getString("idempotencyKey"), user);
        if (old != null) {
            if (old.getType() != ApplicationVersionOperation.Type.IMPORT || !requestFingerprint.equals(old.getRequestFingerprint())) throw invalid("idempotency_conflict");
            return operations.getOperation(appId, old.getOperationId(), user);
        }
        FrozenPlan plan = plans.getFrozenPlan(appId, command.getString("planId"), command.getString("fingerprint"), user);
        if (!plan.expectedProjectRevision().toString().equals(command.getString("expectedRevision"))
                || !plan.expectedGeneration().toString().equals(command.getString("expectedGeneration"))) throw invalid("stale");
        JSONObject input = JSONObject.of("planId", command.getString("planId"), "applyPlan", plan.toFacts(),
                "sourceProjectIdentity", plan.archive().manifest().getString("sourceProjectIdentity"),
                "contentDigest", plan.archive().manifest().getString("contentDigest"));
        input.put("tracking", JSONObject.of("kind", "import", "command", new JSONObject(command)));
        OperationBeginResult begin = operations.begin(appId, ApplicationVersionOperation.Type.IMPORT, command.getString("idempotencyKey"),
                requestFingerprint, command.getString("expectedRevision"), command.getString("expectedGeneration"), input, user);
        if (!begin.created()) return operations.getOperation(appId, begin.operation().getOperationId(), user);
        return run(appId, begin.operation(), plan.archive(), user);
    }

    @Override
    public JSONObject retry(String appId, String id, UserInfo user) throws Exception {
        ApplicationVersionOperation operation = operations.getInternal(appId, id, user);
        if (operation.getType() != ApplicationVersionOperation.Type.IMPORT) throw invalid("operation_type");
        if (operation.getFrozenInputJson() != null && "IMPORT_DESIGN".equals(operation.getFrozenInputJson().getString("stage")))
            return sessions.getObject().retryDesign(appId, id, user);
        if (operation.getState() == ApplicationVersionOperation.State.SUCCEEDED) {
            publishImported(appId, operation, user);
            return operations.getOperation(appId, id, user);
        }
        boolean sessionPrepared = operation.getPhase() == ApplicationVersionOperation.Phase.PREPARED && operation.getFrozenInputJson() != null
                && "IMPORT_CONTENT".equals(operation.getFrozenInputJson().getString("stage"));
        if (operation.getState() == ApplicationVersionOperation.State.RUNNING
                || !sessionPrepared && !Set.of(ApplicationVersionOperation.Phase.ARTIFACT_READY, ApplicationVersionOperation.Phase.DB_APPLIED).contains(operation.getPhase())) throw invalid("review_required");
        // DB_APPLIED已经在同一事务中持久化结果；即使目标后来有改动也只能补齐成功收据。
        ProjectArchivePackage archive = null;
        if (sessionPrepared) {
            archive = artifacts.read(operation.getFrozenInputJson().getString("sourceArtifactKey"), operation.getFrozenInputJson().getString("contentDigest"));
            frozen(operation, archive);
        } else if (operation.getPhase() == ApplicationVersionOperation.Phase.ARTIFACT_READY) {
            archive = artifacts.read(operation.getArtifactKey(), operation.getContentDigest());
            frozen(operation, archive);
        } else if (operation.getResultJson() == null || !operation.getCheckpointJson().getBooleanValue("dbApplied")) throw invalid("review_required");
        operation = operations.retry(appId, id, operation.getPhase(), user);
        return run(appId, operation, archive, user);
    }

    private JSONObject run(String appId, ApplicationVersionOperation operation, ProjectArchivePackage archive, UserInfo user) {
        try {
            if (operation.getPhase() == ApplicationVersionOperation.Phase.PREPARED) {
                frozen(operation, archive);
                String key = artifacts.write(operation.getOperationId(), "import", archive);
                operation = operations.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.ARTIFACT_READY,
                        new JSONObject(), key, null, archive.manifest().getString("contentDigest"), user);
            }
            if (operation.getPhase() == ApplicationVersionOperation.Phase.ARTIFACT_READY) {
                // 仅使用持久包，执行不会回采源项目或依赖内存计划仍存在。
                archive = artifacts.read(operation.getArtifactKey(), operation.getContentDigest());
                applyManager.apply(appId, frozen(operation, archive).withOperationId(operation.getOperationId()), user);
                operation = operations.getInternal(appId, operation.getOperationId(), user);
            }
            if (operation.getPhase() != ApplicationVersionOperation.Phase.DB_APPLIED || operation.getResultJson() == null
                    || !operation.getCheckpointJson().getBooleanValue("dbApplied")) throw invalid("review_required");
            operations.markSucceeded(appId, operation.getOperationId(), ApplicationVersionOperation.Phase.DB_APPLIED, operation.getResultJson(), user);
        } catch (Exception failure) {
            logger.error("Template import failed: applicationId={}, operationId={}, phase={}",
                    appId, operation.getOperationId(), operation.getPhase(), failure);
            try {
                ApplicationVersionOperation current = operations.getInternal(appId, operation.getOperationId(), user);
                if (current.getState() != ApplicationVersionOperation.State.SUCCEEDED) {
                    String detail = I18nSupport.getMessage("error.project_import.execution_failed");
                    if (current.getPhase() == ApplicationVersionOperation.Phase.DB_APPLIED)
                        operations.markNeedsReview(appId, current.getOperationId(), current.getPhase(), "IMPORT_RECEIPT_INCOMPLETE", detail, user);
                    else operations.markFailed(appId, current.getOperationId(), current.getPhase(), "IMPORT_FAILED", detail, user);
                }
            } catch (Exception journalUnavailable) { throw invalid("review_required"); }
        }
        publishImported(appId, operations.getInternal(appId, operation.getOperationId(), user), user);
        return operations.getOperation(appId, operation.getOperationId(), user);
    }

    private void publishImported(String appId, ApplicationVersionOperation operation, UserInfo user) {
        if (operation.getState() != ApplicationVersionOperation.State.SUCCEEDED
                || operation.getFrozenInputJson() == null || !"IMPORT_CONTENT".equals(operation.getFrozenInputJson().getString("stage"))) return;
        // Import has committed. Publication failures cannot change its durable success receipt.
        try { sessions.getObject().publishImported(appId, operation.getOperationId(), user); }
        catch (RuntimeException failure) {
            logger.error("Imported drafts await publication: applicationId={}, operationId={}", appId, operation.getOperationId(), failure);
        }
    }

    @Override
    public JSONObject executeAccepted(String appId, ApplicationVersionOperation operation, ProjectArchivePackage archive, UserInfo user) {
        if (operation == null || operation.getType() != ApplicationVersionOperation.Type.IMPORT
                || operation.getFrozenInputJson() == null || !"IMPORT_CONTENT".equals(operation.getFrozenInputJson().getString("stage"))) throw invalid("input");
        return run(appId, operation, archive, user);
    }

    private static FrozenPlan frozen(ApplicationVersionOperation operation, ProjectArchivePackage archive) {
        if (operation.getFrozenInputJson() == null || archive == null) throw invalid("review_required");
        FrozenPlan plan = FrozenPlan.fromFacts(operation.getFrozenInputJson().getJSONObject("applyPlan"), archive);
        if (!Objects.equals(plan.expectedProjectIdentity(), operation.getProjectIdentity())
                || !Objects.equals(plan.expectedProjectRevision(), operation.getExpectedRevision()) || !Objects.equals(plan.expectedGeneration(), operation.getExpectedGeneration())
                || !Objects.equals(archive.manifest().getString("contentDigest"), operation.getFrozenInputJson().getString("contentDigest"))
                || !Objects.equals(archive.manifest().getString("sourceProjectIdentity"), operation.getFrozenInputJson().getString("sourceProjectIdentity"))) throw invalid("review_required");
        return plan;
    }

    private static void validate(JSONObject command) {
        if (command == null || !command.keySet().equals(FIELDS)
                || !(command.get("planId") instanceof String plan) || !plan.matches("[A-Za-z0-9_-]{22}")
                || !(command.get("fingerprint") instanceof String digest) || !digest.matches("[0-9a-f]{64}")
                || !(command.get("idempotencyKey") instanceof String key) || !key.matches("[!-~]{1,64}")
                || !(command.get("expectedRevision") instanceof String revision) || !(command.get("expectedGeneration") instanceof String generation)) throw invalid("input");
        GitConfigValidator.parseRevision(revision); GitConfigValidator.parseRevision(generation);
    }

    private static ObjectException invalid(String key) { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import." + key)); }
}
