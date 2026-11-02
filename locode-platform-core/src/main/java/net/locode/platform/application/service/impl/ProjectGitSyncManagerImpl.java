package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.OperationBeginResult;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.ApplicationVersionOperationManager;
import net.locode.platform.application.service.GitRepoManager;
import net.locode.platform.application.service.ProjectGitSyncManager;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.*;

/** Frozen refs and per-ref receipts make partial or disconnected synchronization recoverable. */
@Service("projectGitSyncManager")
public class ProjectGitSyncManagerImpl implements ProjectGitSyncManager {
    @Autowired private ApplicationInfoDao applicationInfoDao;
    @Autowired private GitRepoManager repositories;
    @Autowired private ApplicationVersionOperationManager operations;
    private static final long TTL = 30 * 60 * 1000L;
    private static final Set<String> COMMAND_FIELDS = Set.of("planId", "fingerprint", "expectedRevision",
            "expectedGeneration", "configRevision", "idempotencyKey");
    private final Map<String, Plan> plans = new LinkedHashMap<>();
    private record Plan(String owner, JSONObject facts, long expiresAt) { }

    @Override
    public JSONObject plan(String appId, JSONObject request, UserInfo user) throws Exception {
        if (request == null || !Set.of("skippedRefs").containsAll(request.keySet())) throw error("invalid_command");
        Set<String> skipped = new LinkedHashSet<>();
        if (request.containsKey("skippedRefs")) {
            if (!(request.get("skippedRefs") instanceof JSONArray values) || values.size() > 1000) throw error("invalid_command");
            for (Object value : values) if (!(value instanceof String ref) || !skipped.add(ref)) throw error("invalid_command");
        }
        ApplicationInfo before = app(appId, user);
        if (!configuration(before).getBooleanValue("enabled")) throw error("remote_required");
        JSONObject preview = repositories.previewSync(before);
        ApplicationInfo current = app(appId, user);
        if (!Objects.equals(before.getProjectIdentity(), current.getProjectIdentity())
                || !Objects.equals(before.getProjectRevision(), current.getProjectRevision())
                || !Objects.equals(before.getGeneration(), current.getGeneration())
                || !Objects.equals(before.getGitConfigRevision(), current.getGitConfigRevision())) throw error("stale_plan");
        JSONArray rows = preview.getJSONArray("rows");
        if (rows == null || rows.size() > 1000) throw error("invalid_command");
        Set<String> available = new HashSet<>(); boolean canExecute = true;
        for (Object value : rows) {
            if (!(value instanceof JSONObject row) || !available.add(row.getString("ref"))) throw error("invalid_command");
            boolean skip = skipped.contains(row.getString("ref")); row.put("skipped", skip);
            if (!skip && "CONFLICT".equals(row.getString("action"))) canExecute = false;
            if (skip) row.keySet().retainAll(Set.of("ref", "kind", "action", "skipped"));
        }
        if (!available.containsAll(skipped)) throw error("invalid_command");
        JSONObject facts = JSONObject.of("planId", UuidOpt.getUuidAsString22(), "applicationId", appId,
                "topUnit", current.getTopUnit(), "projectIdentity", current.getProjectIdentity(),
                "expectedRevision", current.getProjectRevision().toString(), "expectedGeneration", current.getGeneration().toString(),
                "configRevision", current.getGitConfigRevision().toString(), "repositoryKey", repositories.repositoryKey(current),
                "rows", rows, "canExecute", canExecute);
        // The journal has a strict 256 KiB bound. Reject before the first external effect,
        // reserving room for per-ref hash keys, receipts and terminal decision evidence.
        long receiptBytes = 0;
        for (Object value : rows) {
            JSONObject row = (JSONObject) value;
            if (!row.getBooleanValue("skipped")) receiptBytes += 80L + ProjectArchiveSupport.canonicalBytes(compactReceipt(row)).length;
        }
        if (ProjectArchiveSupport.canonicalBytes(facts).length > 200 * 1024 || receiptBytes > 200 * 1024) {
            facts.put("canExecute", false);
            facts.put("diagnostics", JSONArray.of(JSONObject.of("severity", "ERROR", "code", "sync.evidence_budget",
                    "message", I18nSupport.getMessage("error.project_git_sync.evidence_budget"))));
        }
        facts.put("fingerprint", ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(facts)));
        long expires = System.currentTimeMillis() + TTL;
        synchronized (plans) {
            plans.entrySet().removeIf(entry -> entry.getValue().expiresAt() < System.currentTimeMillis());
            if (plans.size() >= 128) plans.remove(plans.keySet().iterator().next());
            plans.put(facts.getString("planId"), new Plan(user.getUserCode(), copy(facts), expires));
        }
        JSONObject result = copy(facts); result.remove("topUnit"); result.put("expiresAt", new Date(expires)); result.put("skippedRefs", new JSONArray(skipped));
        return result;
    }

    @Override
    public JSONObject execute(String appId, JSONObject command, UserInfo user) throws Exception {
        validateCommand(command);
        String fingerprint = ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(command));
        ApplicationVersionOperation old = operations.getInternalByIdempotency(appId, command.getString("idempotencyKey"), user);
        if (old != null) {
            if (old.getType() != ApplicationVersionOperation.Type.GIT_SYNC || !fingerprint.equals(old.getRequestFingerprint())) throw error("idempotency_conflict");
            return operations.getOperation(appId, old.getOperationId(), user);
        }
        Plan plan;
        synchronized (plans) { plan = plans.get(command.getString("planId")); }
        if (plan == null || plan.expiresAt() < System.currentTimeMillis() || !plan.owner().equals(user.getUserCode())
                || !appId.equals(plan.facts().getString("applicationId")) || !plan.facts().getBooleanValue("canExecute")) throw error("stale_plan");
        for (String field : List.of("fingerprint", "expectedRevision", "expectedGeneration", "configRevision"))
            if (!Objects.equals(command.get(field), plan.facts().get(field))) throw error("stale_plan");
        ApplicationInfo app = app(appId, user); assertFrozen(app, plan.facts(), true);
        return repositories.withRepositoryLock(app, () -> {
            assertFrozen(app(appId, user), plan.facts(), true);
            JSONObject input = copy(plan.facts()); input.put("tracking", JSONObject.of("kind", "sync", "command", copy(command)));
            OperationBeginResult begin = operations.begin(appId, ApplicationVersionOperation.Type.GIT_SYNC,
                    command.getString("idempotencyKey"), fingerprint, command.getString("expectedRevision"),
                    command.getString("expectedGeneration"), input, user);
            return begin.created() ? run(appId, begin.operation(), user) : operations.getOperation(appId, begin.operation().getOperationId(), user);
        });
    }

    @Override
    public JSONObject retry(String appId, String operationId, UserInfo user) throws Exception {
        ApplicationVersionOperation original = operations.getInternal(appId, operationId, user);
        if (original.getType() != ApplicationVersionOperation.Type.GIT_SYNC) throw error("invalid_command");
        if (Set.of(ApplicationVersionOperation.State.SUCCEEDED, ApplicationVersionOperation.State.ABANDONED).contains(original.getState()))
            return operations.getOperation(appId, operationId, user);
        ApplicationInfo app = app(appId, user); assertFrozen(app, original.getFrozenInputJson(), false);
        return repositories.withRepositoryLock(app, () -> {
            ApplicationVersionOperation current = operations.getInternal(appId, operationId, user);
            assertFrozen(app(appId, user), current.getFrozenInputJson(), false);
            return run(appId, operations.retry(appId, operationId, current.getPhase(), user), user);
        });
    }

    private JSONObject run(String appId, ApplicationVersionOperation operation, UserInfo user) throws Exception {
        try {
            JSONObject frozen = operation.getFrozenInputJson();
            JSONArray rows = frozen.getJSONArray("rows");
            for (Object value : rows) {
                JSONObject row = (JSONObject) value;
                if (row.getBooleanValue("skipped")) continue;
                String key = ProjectArchiveSupport.sha256(row.getString("ref").getBytes(java.nio.charset.StandardCharsets.UTF_8));
                JSONObject done = operation.getCheckpointJson() == null ? null : operation.getCheckpointJson().getJSONObject("synchronizedRefs");
                if (done != null && done.containsKey(key)) continue;
                ApplicationInfo app = app(appId, user); assertFrozen(app, frozen, false);
                JSONObject receipt = compactReceipt(repositories.synchronizeRef(app, copy(row)));
                operation = operations.recordPhase(appId, operation.getOperationId(), operation.getPhase(), operation.getPhase(),
                        JSONObject.of("synchronizedRefs", JSONObject.of(key, receipt)), null, null, null, user);
            }
            ApplicationInfo current = app(appId, user); assertFrozen(current, frozen, false);
            for (Object value : rows) {
                JSONObject row = (JSONObject) value;
                if (!row.getBooleanValue("skipped")) repositories.verifySynchronizedRef(current, copy(row));
            }
            if (operation.getPhase() == ApplicationVersionOperation.Phase.PREPARED)
                operation = operations.recordPhase(appId, operation.getOperationId(), operation.getPhase(), ApplicationVersionOperation.Phase.REMOTE_VERIFIED,
                        JSONObject.of("remoteVerified", true), null, null, null, user);
            JSONArray skipped = new JSONArray();
            for (Object value : rows) { JSONObject row = (JSONObject) value; if (row.getBooleanValue("skipped")) skipped.add(row.getString("ref")); }
            operations.markSucceeded(appId, operation.getOperationId(), operation.getPhase(),
                    JSONObject.of("syncStatus", skipped.isEmpty() ? "SYNCED" : "SYNCED_WITH_SKIPS", "remoteVerified", true,
                            "skippedRefs", skipped, "synchronizedRefs", operation.getCheckpointJson().getJSONObject("synchronizedRefs"),
                            "counts", JSONObject.of("refs", rows.size(), "skipped", skipped.size())), user);
        } catch (Exception failure) {
            // Ref updates are separate external effects; a failed response never proves no update.
            ApplicationVersionOperation persisted = operations.getInternal(appId, operation.getOperationId(), user);
            if (!Set.of(ApplicationVersionOperation.State.SUCCEEDED, ApplicationVersionOperation.State.ABANDONED).contains(persisted.getState()))
                operations.markNeedsReview(appId, persisted.getOperationId(), persisted.getPhase(), "GIT_SYNC_REVIEW_REQUIRED",
                        I18nSupport.getMessage("error.project_git_sync.review_required"), user);
        }
        return operations.getOperation(appId, operation.getOperationId(), user);
    }

    private void assertFrozen(ApplicationInfo app, JSONObject facts, boolean checkRevision) {
        if (!app.getTopUnit().equals(facts.getString("topUnit")) || !app.getProjectIdentity().equals(facts.getString("projectIdentity"))
                || !app.getGeneration().toString().equals(facts.getString("expectedGeneration"))
                || !app.getGitConfigRevision().toString().equals(facts.getString("configRevision"))
                || !repositories.repositoryKey(app).equals(facts.getString("repositoryKey"))
                || !configuration(app).getBooleanValue("enabled")
                || checkRevision && !app.getProjectRevision().toString().equals(facts.getString("expectedRevision"))) throw error("stale_plan");
    }
    private ApplicationInfo app(String id, UserInfo user) {
        ApplicationInfo app = applicationInfoDao.getObjectById(id);
        if (app == null || user == null || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(app.getAppStatus())) throw error("authorization");
        SecurityMetadata.assertAdminOrDeveloper(app.getTopUnit(), id, user.getUserCode());
        GitConfigValidator.readStored(app.getGitConfig(), app.getProjectIdentity()); return app;
    }
    private static JSONObject configuration(ApplicationInfo app) { return GitConfigValidator.readStored(app.getGitConfig(), app.getProjectIdentity()); }
    private static void validateCommand(JSONObject command) {
        if (command == null || !command.keySet().equals(COMMAND_FIELDS)) throw error("invalid_command");
        for (String field : COMMAND_FIELDS) if (!(command.get(field) instanceof String)) throw error("invalid_command");
        if (!command.getString("planId").matches("[A-Za-z0-9_-]{22}") || !command.getString("fingerprint").matches("[0-9a-f]{64}")
                || !command.getString("idempotencyKey").matches("[!-~]{1,64}")) throw error("invalid_command");
        for (String field : List.of("expectedRevision", "expectedGeneration", "configRevision"))
            if (!command.getString(field).matches("0|[1-9][0-9]*")) throw error("invalid_command");
    }
    private static JSONObject copy(JSONObject value) { return JSON.parseObject(JSON.toJSONString(value, JSONWriter.Feature.WriteMapNullValue)); }
    private static JSONObject compactReceipt(JSONObject value) {
        JSONObject result = new JSONObject();
        for (String field : List.of("ref", "action", "desiredObjectId", "commitId"))
            if (value.containsKey(field)) result.put(field, value.get(field));
        return result;
    }
    private static ObjectException error(String key) { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_git_sync." + key)); }
}
