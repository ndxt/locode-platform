package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationImportMappingDao;
import net.locode.platform.application.dao.ApplicationImportSessionDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ImportMappingObjectKey;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.po.ApplicationImportMapping;
import net.locode.platform.application.po.ApplicationImportSession;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.service.ApiPublicationDigest;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.page.service.PagePublicationDigest;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.service.FlowDefine;
import net.locode.platform.workflow.service.FlowPublicationDigest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.*;

/** Import commits first. Each native publication and its receipt then commit in one independent transaction. */
@Component
public class ProjectImportPublicationRunner {
    private static final Logger logger = LoggerFactory.getLogger(ProjectImportPublicationRunner.class);
    @Autowired private ApplicationImportSessionDao sessions;
    @Autowired private ApplicationInfoDao applications;
    @Autowired private ApplicationImportMappingDao mappings;
    @Autowired private ProjectImportNativeTargetLoader targets;
    @Autowired private ProjectWriteGateManager gate;
    @Autowired private PageDraftDao pages;
    @Autowired private PageDefineManager pagePublisher;
    @Autowired private OptApiDraftDao apis;
    @Autowired private OptApiInfoManager apiPublisher;
    @Autowired private FlowDefine flowPublisher;
    @Autowired private PlatformTransactionManager transactions;

    public void run(ApplicationVersionOperation operation, UserInfo user, boolean retryFailures) {
        if (operation.getState() != ApplicationVersionOperation.State.SUCCEEDED
                || !"IMPORT_CONTENT".equals(operation.getFrozenInputJson().getString("stage"))) throw error("stage");
        List<String> pending = tx().execute(status -> pending(operation, user, retryFailures));
        for (String token : pending) {
            try {
                tx().executeWithoutResult(status -> publishOne(operation, user, token, retryFailures));
            } catch (RuntimeException failure) {
                logger.error("Imported draft publication failed: applicationId={}, operationId={}, target={}",
                        operation.getApplicationId(), operation.getOperationId(), token, failure);
                // Publication rolled back. Record its failure separately and continue the remaining objects.
                try {
                    tx().executeWithoutResult(status -> {
                        ApplicationImportSession session = locked(operation, user);
                        JSONObject report = session.getResultJson().getJSONObject("publication");
                        JSONObject row = find(report, token);
                        if (row == null || Set.of("SUCCEEDED", "SKIPPED").contains(row.getString("status"))) return;
                        row.put("status", "FAILED"); row.put("message", failureMessage(failure));
                        save(session, report);
                    });
                } catch (RuntimeException receiptFailure) {
                    // The uncommitted item stays PENDING and can be resumed; never repeat completed receipts.
                    logger.error("Import publication receipt unavailable: applicationId={}, operationId={}, target={}",
                            operation.getApplicationId(), operation.getOperationId(), token, receiptFailure);
                }
            }
        }
    }

    /** Called inside the import transaction, after native drafts and identity mappings have been saved. */
    void prepare(ApplicationVersionOperation operation, UserInfo user) {
        ApplicationImportSession session = locked(operation, user);
        if (session.getResultJson().getJSONObject("publication") != null) throw error("stage");
        JSONArray queue = candidates(operation.getFrozenInputJson().getJSONObject("applyPlan"));
        ApplicationInfo app = applications.getObjectById(operation.getApplicationId());
        List<ImportMappingObjectKey> sourceKeys = queue.stream().map(value -> ((JSONObject) value).getJSONObject("sourceKey"))
                .map(value -> ImportMappingObjectKey.of(value.getString("kind"), value.getJSONObject("key"))).toList();
        Map<String, ApplicationImportMapping> evidence = new HashMap<>();
        for (ApplicationImportMapping mapping : mappings.listMappingsBySource(app,
                operation.getFrozenInputJson().getString("sourceProjectIdentity"), sourceKeys))
            evidence.put(mapping.getObjectKind() + ":" + mapping.getSourceKeyJson(), mapping);
        for (Object value : queue) {
            JSONObject row = (JSONObject) value;
            TypedKey source = readKey(row.getJSONObject("sourceKey"));
            ApplicationImportMapping mapping = evidence.get(source.kind() + ":" + source.keyJson());
            if (mapping != null && operation.getOperationId().equals(mapping.getLastOperationId())
                    && Objects.equals(mapping.getTargetKeyJson(), readKey(row.getJSONObject("targetKey")).keyJson())) {
                row.put("expectedTargetDigest", mapping.getLastImportedTargetDigest());
            } else {
                row.put("status", "FAILED"); row.put("message", I18nSupport.getMessage("error.project_import_publication.draft_changed"));
            }
        }
        save(session, JSONObject.of("operationId", operation.getOperationId(), "results", queue));
    }

    private List<String> pending(ApplicationVersionOperation operation, UserInfo user, boolean retryFailures) {
        ApplicationImportSession session = locked(operation, user);
        JSONObject report = session.getResultJson().getJSONObject("publication");
        if (report == null) return List.of();
        if (!operation.getOperationId().equals(report.getString("operationId"))) throw error("stage");
        if (!"COMPLETED".equals(session.getSessionState())) {
            session.setSessionState("COMPLETED"); save(session, report);
        }
        return report.getJSONArray("results").stream().map(value -> (JSONObject) value)
                .filter(value -> "PENDING".equals(value.getString("status")) || retryFailures && "FAILED".equals(value.getString("status")))
                .map(ProjectImportPublicationRunner::token).toList();
    }

    private void publishOne(ApplicationVersionOperation operation, UserInfo user, String token, boolean retryFailures) {
        ApplicationImportSession session = locked(operation, user);
        JSONObject report = session.getResultJson().getJSONObject("publication"), row = find(report, token);
        if (row == null || !("PENDING".equals(row.getString("status")) || retryFailures && "FAILED".equals(row.getString("status")))) return;
        // Keep the generation accepted by the import. Never adopt a later replacement's generation.
        String generation = operation.getResultJson().getString("generation");
        gate.execute(operation.getApplicationId(), generation, user, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            ApplicationInfo app = applications.getObjectById(operation.getApplicationId());
            TypedKey key = readKey(row.getJSONObject("targetKey"));
            ProjectImportNativeTargetLoader.NativeTarget target = targets.loadNativeTargets(app, List.of(key), true).get(key);
            if (target == null || !target.authorized() || !target.existing() || target.deleted()
                    || !retryFailures && (row.getString("expectedTargetDigest") == null || !row.getString("expectedTargetDigest").equals(target.contentDigest())))
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_publication.draft_changed"));
            // An explicit retry publishes the current repaired draft; it never rewrites import lineage.
            publish(row, app, user);
            row.put("status", "SUCCEEDED"); row.remove("message");
            gate.markChanged(operation.getApplicationId());
            return null;
        });
        save(session, report);
    }

    private void publish(JSONObject row, ApplicationInfo app, UserInfo user) {
        String id = row.getString("targetId");
        switch (row.getString("kind")) {
            case "page" -> {
                PageDraft draft = pages.getObjectById(id);
                if (draft == null || !app.getApplicationId().equals(draft.getApplicationId())) throw error("stage");
                row.put("name", draft.getPageName());
                pagePublisher.publishPageDraft(id, user.getUserCode(), PagePublicationDigest.digest(draft));
            }
            case "api" -> {
                OptApiDraft draft = apis.getObjectById(id);
                if (draft == null || !app.getApplicationId().equals(draft.getApplicationId())) throw error("stage");
                row.put("name", draft.getOptName());
                apiPublisher.publishOptApiDraft(id, user.getUserCode(), ApiPublicationDigest.digest(draft));
            }
            case "flow" -> {
                FlowInfo draft = flowPublisher.getFlowInfo(id, 0);
                if (draft == null || !app.getApplicationId().equals(draft.getApplicationId())) throw error("stage");
                row.put("name", draft.getFlowName());
                int version = flowPublisher.publishFlowDef(id, FlowPublicationDigest.digest(draft));
                if (version <= 0) throw error("stage");
                row.put("flowVersion", version);
            }
            default -> throw error("stage");
        }
    }

    private ApplicationImportSession locked(ApplicationVersionOperation operation, UserInfo user) {
        ApplicationInfo app = applications.getApplicationForUpdate(operation.getApplicationId());
        ApplicationImportSession session = sessions.lock(operation.getFrozenInputJson().getString("sessionId"));
        if (app == null || session == null || !Objects.equals(app.getProjectIdentity(), operation.getProjectIdentity())
                || !Objects.equals(app.getProjectIdentity(), session.getProjectIdentity()) || !Objects.equals(app.getTopUnit(), session.getTopUnit())
                || !app.getApplicationId().equals(session.getApplicationId())
                || !operation.getOperationId().equals(session.getContextJson().getString("activeOperationId"))
                || !Objects.equals(user.getUserCode(), session.getContextJson().getString("reviewOperator") == null
                    ? session.getCreator() : session.getContextJson().getString("reviewOperator"))) throw error("stage");
        return session;
    }

    /** Frozen actions contain actual import decisions; reuse/bind-only objects must never be published. */
    static JSONArray candidates(JSONObject plan) {
        Map<TypedKey, TypedKey> bindings = new HashMap<>();
        for (Object value : plan.getJSONArray("bindings")) {
            JSONObject row = (JSONObject) value; bindings.put(readKey(row.getJSONObject("source")), readKey(row.getJSONObject("target")));
        }
        JSONArray result = new JSONArray(); Set<TypedKey> seen = new HashSet<>();
        for (Object value : plan.getJSONArray("actions")) {
            JSONObject action = (JSONObject) value; TypedKey source = readKey(action.getJSONObject("sourceKey"));
            if (!Set.of("page", "api", "flow").contains(source.kind()) || !Set.of("CREATE", "UPDATE").contains(action.getString("decision"))) continue;
            TypedKey target = bindings.get(source); if (target == null || !seen.add(target)) continue;
            String field = switch (source.kind()) { case "page" -> "pageId"; case "api" -> "optApiId"; default -> "flowCode"; };
            result.add(JSONObject.of("kind", target.kind(), "targetId", target.key().getString(field), "status", "PENDING",
                    "sourceKey", JSONObject.of("kind", source.kind(), "key", source.key()), "targetKey", JSONObject.of("kind", target.kind(), "key", target.key())));
        }
        // Publish dependencies before the pages that call them. Failures still do not stop later objects.
        result.sort(Comparator.comparingInt(value -> List.of("flow", "api", "page").indexOf(((JSONObject) value).getString("kind"))));
        return result;
    }

    private void save(ApplicationImportSession session, JSONObject report) {
        summarize(report); session.getResultJson().put("publication", report);
        long revision = session.getSessionRevision();
        if (sessions.advance(session, revision) != 1) throw error("stale");
        session.setSessionRevision(revision + 1);
    }

    static void summarize(JSONObject report) {
        JSONArray rows = report.getJSONArray("results"); JSONObject counts = JSONObject.of("total", rows.size());
        for (String status : List.of("SUCCEEDED", "FAILED", "SKIPPED", "PENDING"))
            counts.put(switch (status) { case "SUCCEEDED" -> "succeeded"; case "FAILED" -> "failed"; case "SKIPPED" -> "skipped"; default -> "pending"; },
                    rows.stream().map(value -> (JSONObject) value).filter(value -> status.equals(value.getString("status"))).count());
        report.put("counts", counts);
        report.put("state", counts.getIntValue("pending") > 0 ? "RUNNING" : counts.getIntValue("failed") > 0 ? "PARTIAL" : "COMPLETED");
    }

    static JSONObject publicReport(JSONObject report) {
        if (report == null) return null;
        JSONObject result = JSON.parseObject(report.toJSONString());
        for (Object value : result.getJSONArray("results")) {
            JSONObject row = (JSONObject) value; row.remove("sourceKey"); row.remove("targetKey"); row.remove("expectedTargetDigest");
        }
        return result;
    }

    private static JSONObject find(JSONObject report, String token) {
        return report.getJSONArray("results").stream().map(value -> (JSONObject) value)
                .filter(value -> token.equals(token(value))).findFirst().orElse(null);
    }
    private static String token(JSONObject row) { return row.getString("kind") + ":" + row.getString("targetId"); }
    private static TypedKey readKey(JSONObject row) { return TypedKey.of(row.getString("kind"), row.getJSONObject("key")); }
    private TransactionTemplate tx() {
        TransactionTemplate template = new TransactionTemplate(transactions);
        template.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        template.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        template.setTimeout(90); return template;
    }
    private static String failureMessage(Throwable failure) {
        for (Throwable current = failure; current != null; current = current.getCause())
            if (current instanceof ObjectException && current.getMessage() != null) return current.getMessage();
        return I18nSupport.getMessage("error.project_import_publication.failed");
    }
    private static ObjectException error(String code) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_session." + code));
    }
}
