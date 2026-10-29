package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.WorkspaceReconciliationDao;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ArtifactModuleResolver;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.application.utils.WorkspaceFilePaths;
import net.locode.platform.application.utils.WorkspaceDocTypes;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.dde.utils.ApiFakeDataCodec;
import net.locode.platform.framework.common.ArtifactIdentity;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.service.FlowDefine;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

@Slf4j
@Service
@Transactional
public class WorkspaceSyncManagerImpl implements WorkspaceSyncManager {
    private static final int MAX_CHANGE_COUNT = 1000;
    private static final int MAX_CHANGE_BYTES = 1024 * 1024;
    private static final int MAX_RECEIPT_COUNT = 200;
    private static final int MAX_RECEIPT_BYTES = 256 * 1024;
    private static final long RECEIPT_RETENTION_MILLIS = 7L * 24L * 60L * 60L * 1000L;
    // Negative outcomes fence late requests, so ordinary receipt eviction must never remove them.
    private static final int MAX_RESOLVED_OPERATION_COUNT = 1000;
    private static final int MAX_RESOLUTION_REQUEST_BYTES = 16 * 1024 * 1024;

    @Autowired
    private ApplicationDocumentManager applicationDocumentManager;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private ProjectWriteGateManager projectWriteGateManager;

    @Autowired
    private PageDefineManager pageDefineManager;

    @Autowired
    private OptApiInfoManager optApiInfoManager;

    @Autowired
    private OptApiDraftDao optApiDraftDao;

    @Autowired
    private FlowDefine flowDefine;

    @Autowired
    private ArtifactModuleResolver artifactModuleResolver;

    @Autowired
    private WorkspaceReconciliationDao reconciliationDao;

    @Override
    @Transactional(readOnly = true)
    public JSONObject previewReconciliation(String applicationId, String parentId) {
        assertApplicationId(applicationId);
        JSONObject workspace = object(applicationDocumentManager.getDocumentJson(
            applicationId, null, ApplicationDocument.DOC_TYPE_WORKSPACE, null));
        JSONObject result = reconciliationPlan(applicationId, workspace, parentId);
        ApplicationInfo application = applicationInfoDao.getObjectExcludeLazyById(applicationId);
        if (application != null) {
            result.put("applicationName", application.getAppName());
            result.put("tenantId", application.getTopUnit());
        }
        result.putAll(projectWriteGateManager.projectState(applicationId));
        return result;
    }

    private JSONObject reconciliationPlan(String applicationId, JSONObject workspace, String parentId) {
        JSONObject result = WorkspaceReconciliation.plan(applicationId,
            normalizeManifest(workspace.get("fileTree"), applicationId), reconciliationDao.listArtifacts(applicationId), parentId);
        result.put("revision", normalizeWorkspaceSync(workspace.get("workspaceSync")).getString("revision"));
        return result;
    }

    @Override
    @Transactional(readOnly = true)
    public JSONObject previewConsistency(String applicationId, String parentId) {
        assertApplicationId(applicationId);
        JSONObject workspace = object(applicationDocumentManager.getDocumentJson(applicationId, null, ApplicationDocument.DOC_TYPE_WORKSPACE, null));
        JSONObject result = consistencyPlan(applicationId, workspace, parentId);
        ApplicationInfo application = applicationInfoDao.getObjectExcludeLazyById(applicationId);
        if (application != null) {
            result.put("applicationName", application.getAppName());
            result.put("tenantId", application.getTopUnit());
        }
        result.putAll(projectWriteGateManager.projectState(applicationId));
        return result;
    }

    private JSONObject consistencyPlan(String applicationId, JSONObject workspace, String parentId) {
        JSONObject result = WorkspaceConsistency.plan(applicationId, normalizeManifest(workspace.get("fileTree"), applicationId),
            reconciliationDao.listArtifactMetadata(applicationId), parentId,
            remoteId -> reconciliationDao.readPageTypeSource(applicationId, remoteId));
        result.put("revision", normalizeWorkspaceSync(workspace.get("workspaceSync")).getString("revision"));
        return result;
    }

    @Override
    public JSONObject reconcile(String applicationId, JSONObject request, UserInfo currentUser) {
        return projectWriteGateManager.execute(applicationId, request != null && request.get("expectedGeneration") instanceof String value ? value : null,
                currentUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> reconcileInScope(applicationId, request, currentUser));
    }

    private JSONObject reconcileInScope(String applicationId, JSONObject request, UserInfo currentUser) {
        if (request == null || (request.containsKey("scope") && !"consistency".equals(request.getString("scope")))
            || StringUtils.isBlank(request.getString("operationId"))
            || StringUtils.isBlank(request.getString("clientId")) || request.getJSONArray("items") == null
            || request.getJSONArray("items").isEmpty() || request.getJSONArray("items").size() > 100) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, WorkspaceReconciliation.message("request"));
        }
        String operationId = request.getString("operationId");
        validateIdentifier(operationId, "operationId");
        validateIdentifier(request.getString("clientId"), "clientId");
        parseRequiredRevision(request.getString("baseRevision"), "baseRevision");
        String fingerprint = "reconciliation:" + WorkspaceReconciliation.digest(request);
        LockedWorkspace locked = lockWorkspace(applicationId);
        JSONObject sync = locked.workspaceSync();
        assertOperationNotFenced(sync, operationId);
        JSONObject previous = findReceipt(sync, operationId);
        if (previous != null) {
            if (!fingerprint.equals(previous.getString("fingerprint"))) {
                throw conflict("WORKSPACE_RECONCILIATION_CONFLICT", WorkspaceReconciliation.message("changed"), sync, false, new JSONArray());
            }
            JSONObject replay = deepCopy(previous.getJSONObject("result"));
            replay.put("idempotentReplay", true);
            return replay;
        }
        if (!Objects.equals(sync.getString("revision"), request.getString("baseRevision"))) {
            throw conflict("WORKSPACE_RECONCILIATION_CONFLICT", WorkspaceReconciliation.message("changed"), sync, false, new JSONArray());
        }
        JSONObject plan;
        try {
            plan = "consistency".equals(request.getString("scope"))
                ? consistencyPlan(applicationId, locked.workspaceDoc(), request.getString("parentId"))
                : reconciliationPlan(applicationId, locked.workspaceDoc(), request.getString("parentId"));
        } catch (ObjectException error) {
            throw conflict("WORKSPACE_RECONCILIATION_CONFLICT", WorkspaceReconciliation.message("changed"), sync, false, new JSONArray());
        }
        Map<String, JSONObject> candidates = new HashMap<>();
        for (Object value : plan.getJSONArray("items")) {
            JSONObject item = (JSONObject) value;
            candidates.put(item.getString("identity"), item);
        }
        List<WorkspaceSyncOperation> operations = new ArrayList<>();
        JSONArray results = new JSONArray();
        boolean consistency = "consistency".equals(request.getString("scope"));
        JSONObject repairedManifest = normalizeManifest(locked.workspaceDoc().get("fileTree"), applicationId);
        boolean repaired = false;
        Set<String> seen = new HashSet<>();
        Date now = DatetimeOpt.currentUtilDate();
        String nextRevision = String.valueOf(parseRevision(sync.getString("revision"), 0L) + 1);
        for (Object value : request.getJSONArray("items")) {
            JSONObject selected = object(value);
            JSONObject item = candidates.get(selected.getString("identity"));
            if (item == null || !seen.add(selected.getString("identity")) || "blocked".equals(item.getString("status"))
                || !Objects.equals(item.getString("fingerprint"), selected.getString("fingerprint"))) {
                throw conflict("WORKSPACE_RECONCILIATION_CONFLICT", WorkspaceReconciliation.message("changed"), sync, false, new JSONArray());
            }
            boolean existing = "registered".equals(item.getString("status"));
            results.add(JSONObject.of("identity", item.getString("identity"), "docType", item.getString("docType"),
                "remoteId", item.getString("remoteId"), "nodeId", item.getString("nodeId"), "status", existing ? "existing" : "recovered"));
            if (consistency) {
                results.getJSONObject(results.size() - 1).put("action", item.getString("action"));
                if (!existing) {
                    WorkspaceConsistency.apply(repairedManifest, item, now.getTime(), currentUser.getUserCode());
                    repaired = true;
                }
                continue;
            }
            if (existing) continue;
            JSONObject node = JSONObject.of("id", item.getString("nodeId"), "remoteId", item.getString("remoteId"),
                "type", "file", "docType", item.getString("docType"), "name", item.getString("proposedName"),
                "parentId", plan.get("parentId"), "createdAt", now.getTime(), "updatedAt", now.getTime(),
                "contentRevision", nextRevision);
            if (item.containsKey("apiTaskType")) node.put("apiTaskType", item.get("apiTaskType"));
            WorkspaceSyncOperation operation = new WorkspaceSyncOperation();
            operation.setKind("metadata");
            operation.setNodeId(item.getString("nodeId"));
            operation.setRemoteId(item.getString("remoteId"));
            operation.setDocType(item.getString("docType"));
            operation.setNode(node);
            operations.add(operation);
        }
        if (repaired) {
            WorkspaceSyncOperation replacement = new WorkspaceSyncOperation();
            replacement.setKind("replaceManifest");
            replacement.setManifest(repairedManifest);
            operations.add(replacement);
        }
        JSONObject updatedWorkspace = locked.workspaceDoc();
        String revision = sync.getString("revision");
        if (!operations.isEmpty()) {
            WorkspaceSyncCommitCommand command = new WorkspaceSyncCommitCommand();
            command.setOperationId(operationId);
            command.setTransactionId(operationId);
            command.setClientId(request.getString("clientId"));
            command.setBaseRevision(revision);
            command.setOperations(operations);
            revision = commit(applicationId, command, currentUser, false).getString("revision");
            updatedWorkspace = object(applicationDocumentManager.getDocumentJson(
                applicationId, null, ApplicationDocument.DOC_TYPE_WORKSPACE, null));
            sync = normalizeWorkspaceSync(updatedWorkspace.get("workspaceSync"));
            JSONArray receipts = array(sync.get("recentOperations"));
            receipts.removeIf(value -> operationId.equals(object(value).getString("operationId")));
            sync.put("recentOperations", receipts);
        }
        JSONObject result = JSONObject.of("applicationId", applicationId, "operationId", operationId,
            "revision", revision, "items", results);
        result.putAll(projectWriteGateManager.projectState(applicationId));
        appendReceipt(sync, operationId, fingerprint, revision, now.getTime(), result);
        updatedWorkspace.put("workspaceSync", sync);
        applicationDocumentManager.updateLockedDocument(locked.document(), updatedWorkspace.toJSONString(), currentUser.getUserCode(), now);
        return result;
    }

    @Override
    public Object commitArtifact(String applicationId, WorkspaceSyncOperation operation, UserInfo currentUser) {
        projectWriteGateManager.requireScope(applicationId, ProjectWriteGateManager.WriteMode.CONTENT);
        String action = operation.getKind();
        if (!Set.of("create", "update", "delete", "restore", "purge").contains(action)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "不支持的工件操作：" + action);
        }
        LockedWorkspace locked = lockWorkspace(applicationId);
        JSONObject manifest = normalizeManifest(locked.workspaceDoc().get("fileTree"), applicationId);
        String remoteId = ArtifactIdentity.normalize(operation.getRemoteId());
        Object existing = readDraft(applicationId, operation.getDocType(), remoteId);
        boolean recycled = "restore".equals(action) || "purge".equals(action);
        JSONObject node = null;
        for (Object value : array(manifest.get(recycled ? "tombstones" : "nodes"))) {
            JSONObject candidate = object(value);
            if (StringUtils.isNotBlank(remoteId) && remoteId.equals(candidate.getString("remoteId"))) {
                node = deepCopy(candidate);
                break;
            }
        }
        if ("create".equals(action)) {
            if (existing != null || node != null) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "工件已存在");
            }
            remoteId = StringUtils.defaultIfBlank(remoteId, UuidOpt.getUuidAsString22());
            node = deepCopy(object(operation.getNode()));
            node.put("id", remoteId);
            node.put("remoteId", remoteId);
            node.put("type", "file");
            node.put("docType", operation.getDocType());
            node.put("createdAt", System.currentTimeMillis());
        } else {
            if (node == null || existing == null || isDraftDeleted(existing) != recycled) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "工件状态或 workspace 登记不一致：" + remoteId);
            }
            String docType = node.getString("docType");
            if (!Objects.equals(docType, operation.getDocType()) &&
                    !(isPageType(docType) && isPageType(operation.getDocType()))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "工件类型与 workspace 不一致");
            }
            operation.setDocType(docType);
            if ("update".equals(action) && operation.getNode() != null && operation.getNode().containsKey("name")) {
                node.put("name", operation.getNode().get("name"));
            }
        }
        if ("restore".equals(action)) {
            String parentId = node.getString("parentId");
            if (StringUtils.isNotBlank(parentId) && findNode(array(manifest.get("nodes")), parentId) == null) {
                node.remove("parentId");
            }
            node.remove("deletedAt");
            node.remove("deletedBy");
        }
        node.put("updatedAt", System.currentTimeMillis());
        operation.setNode(node);
        operation.setNodeId(node.getString("id"));
        operation.setRemoteId(remoteId);
        if ("create".equals(action) || "update".equals(action)) {
            if (operation.getDraft() == null) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "保存工件必须提供正文");
            }
            operation.setKind("upsert");
        } else if ("purge".equals(action)) {
            if (isDocumentType(operation.getDocType())) applicationDocumentManager.deleteDocumentPermanently(remoteId);
            else if (isPageType(operation.getDocType())) pageDefineManager.deleteFromRecycleBin(applicationId, List.of(remoteId));
            else if ("api".equals(operation.getDocType())) optApiInfoManager.deleteFromRecycleBin(applicationId, List.of(remoteId));
            else if ("flow".equals(operation.getDocType())) flowDefine.deleteFromRecycleBin(applicationId, List.of(remoteId));
            String removedId = remoteId;
            JSONArray tombstones = array(manifest.get("tombstones"));
            tombstones.removeIf(value -> removedId.equals(object(value).getString("remoteId")));
            manifest.put("tombstones", tombstones);
            operation.setKind("replaceManifest");
            operation.setManifest(manifest);
        }
        WorkspaceSyncCommitCommand command = new WorkspaceSyncCommitCommand();
        command.setOperationId(UUID.randomUUID().toString());
        command.setTransactionId(command.getOperationId());
        command.setClientId("server");
        command.setBaseRevision(locked.workspaceSync().getString("revision"));
        command.setOperations(List.of(operation));
        commit(applicationId, command, currentUser, false);
        return "purge".equals(action) ? null : readDraft(applicationId, operation.getDocType(), remoteId);
    }

    @Override
    @Transactional(readOnly = true)
    public JSONObject getSnapshot(String applicationId) {
        assertApplicationId(applicationId);
        JSONObject workspaceDoc = applicationDocumentManager.getDocumentJson(
                applicationId, null, ApplicationDocument.DOC_TYPE_WORKSPACE, null);
        return buildSnapshot(applicationId, workspaceDoc);
    }

    @Override
    @Transactional(readOnly = true)
    public JSONObject getChanges(String applicationId, String sinceRevision) {
        assertApplicationId(applicationId);
        JSONObject workspaceDoc = object(applicationDocumentManager.getDocumentJson(
                applicationId, null, ApplicationDocument.DOC_TYPE_WORKSPACE, null));
        JSONObject workspaceSync = normalizeWorkspaceSync(workspaceDoc.get("workspaceSync"));
        long since = parseRevision(sinceRevision, 0L);
        long current = parseRevision(workspaceSync.getString("revision"), 0L);
        long minimum = parseRevision(workspaceSync.getString("minRetainedRevision"), current);
        JSONObject result = new JSONObject();
        result.put("applicationId", applicationId);
        result.put("mode", workspaceSync.getString("mode"));
        result.put("revision", String.valueOf(current));
        result.put("minRetainedRevision", String.valueOf(minimum));
        result.putAll(projectWriteGateManager.projectState(applicationId));
        if (since > current) {
            result.put("resetRequired", true);
            result.put("changes", new JSONArray());
            return result;
        }
        if (since < minimum && since != current) {
            result.put("resetRequired", true);
            result.put("changes", new JSONArray());
            return result;
        }
        JSONArray selected = new JSONArray();
        for (Object value : array(workspaceSync.get("changes"))) {
            JSONObject change = object(value);
            if (parseRevision(change.getString("revision"), 0L) > since) {
                selected.add(deepCopy(change));
            }
        }
        JSONArray changedNodes = new JSONArray();
        for (int index = 0; index < selected.size(); index++) {
            JSONArray eventNodes = selected.getJSONObject(index).getJSONArray("nodes");
            if (eventNodes != null) changedNodes.addAll(eventNodes);
        }
        enrichDocumentModules(applicationId, changedNodes);
        result.put("resetRequired", false);
        result.put("changes", selected);
        return result;
    }

    @Override
    @Transactional
    public JSONObject getContents(String applicationId, JSONArray items) {
        assertApplicationId(applicationId);
        if (items != null && items.size() > 100) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.workspace_read_limit"));
        }
        // Draft writers take this same workspace lock. Do not insert a workspace
        // merely to read it, and never label a newer body with a stale revision.
        ApplicationDocument document = applicationDocumentManager.lockExistingDocument(
            applicationId, ApplicationDocument.DOC_TYPE_WORKSPACE);
        JSONObject workspace = document == null ? new JSONObject() : object(document.getDocContent());
        JSONObject sync = normalizeWorkspaceSync(workspace.get("workspaceSync"));
        JSONObject manifest = normalizeManifest(workspace.get("fileTree"), applicationId);
        stampMissingRevisions(manifest, sync.getString("revision"));
        JSONArray results = new JSONArray();
        for (Object value : items == null ? new JSONArray() : items) {
            JSONObject request = object(value);
            String remoteId = request.getString("remoteId");
            String docType = request.getString("docType");
            JSONObject item = new JSONObject();
            item.put("remoteId", remoteId);
            item.put("docType", docType);
            JSONObject node = array(manifest.get("nodes")).stream().map(this::object)
                .filter(candidate -> Objects.equals(remoteId, candidate.getString("remoteId"))
                    && Objects.equals(docType, candidate.getString("docType")))
                .findFirst().orElse(null);
            if (node != null) {
                item.put("nodeId", node.getString("id"));
                item.put("nodeRevision", node.getString("nodeRevision"));
                item.put("contentRevision", node.getString("contentRevision"));
            }
            if (node == null) {
                item.put("status", "not_found");
                results.add(item);
                continue;
            }
            if (StringUtils.isNotBlank(request.getString("contentRevision"))
                    && !Objects.equals(request.getString("contentRevision"), node.getString("contentRevision"))) {
                item.put("status", "version_changed");
                results.add(item);
                continue;
            }
            Object draft = readDraft(applicationId, docType, remoteId);
            if (draft == null || isDraftDeleted(draft)) {
                item.put("status", "not_found");
            } else {
                item.put("status", "ok");
                item.put("draft", JSON.toJSON(draft));
            }
            results.add(item);
        }
        JSONObject response = new JSONObject();
        response.put("applicationId", applicationId);
        response.put("revision", sync.getString("revision"));
        response.put("items", results);
        return response;
    }

    @Override
    @Transactional
    public JSONObject getOperationReceipt(String applicationId, String operationId) {
        assertApplicationId(applicationId);
        validateIdentifier(operationId, "operationId");
        ApplicationDocument document = applicationDocumentManager.lockExistingDocument(
            applicationId, ApplicationDocument.DOC_TYPE_WORKSPACE);
        JSONObject workspace = document == null ? new JSONObject() : object(document.getDocContent());
        JSONObject sync = normalizeWorkspaceSync(workspace.get("workspaceSync"));
        JSONObject receipt = findReceipt(sync, operationId);
        JSONObject resolution = findResolution(sync, operationId);
        JSONObject response = JSONObject.of("applicationId", applicationId, "operationId", operationId,
            "currentRevision", sync.getString("revision"));
        response.putAll(projectWriteGateManager.projectState(applicationId));
        if (resolution != null && receipt == null && validResolution(applicationId, operationId, sync, resolution)) {
            response.put("status", "not-committed");
            response.put("result", deepCopy(resolution));
        } else if (receipt == null || resolution != null) {
            response.put("status", "unknown");
        } else {
            response.put("status", "committed");
            response.put("result", deepCopy(receipt.getJSONObject("result")));
            response.put("fileTree", deepCopy(normalizeManifest(workspace.get("fileTree"), applicationId)));
        }
        return response;
    }

    @Override
    public JSONObject resolveUncertainOperation(String applicationId, String operationId,
            String originalRequestJson, UserInfo currentUser) {
        assertApplicationId(applicationId);
        if (StringUtils.isBlank(operationId) || StringUtils.isBlank(originalRequestJson)
                || originalRequestJson.getBytes(StandardCharsets.UTF_8).length > MAX_RESOLUTION_REQUEST_BYTES) {
            throw resolutionInputError();
        }
        WorkspaceSyncCommitCommand command;
        try {
            command = WorkspaceSyncCommitCommand.fromJson(JSON.parseObject(originalRequestJson));
        } catch (ObjectException error) {
            throw error;
        } catch (RuntimeException error) {
            throw resolutionInputError();
        }
        if (!Objects.equals(operationId, command.getOperationId())) throw resolutionInputError();
        // Same database transaction and lock order as commit: application, then workspace.
        // A resolver cannot observe the middle of the original transaction.
        return projectWriteGateManager.execute(applicationId, command.getExpectedGeneration(), currentUser,
            ProjectWriteGateManager.WriteMode.CONTENT, () -> resolveUncertainLocked(applicationId,
                command, sha256(originalRequestJson), currentUser));
    }

    private JSONObject resolveUncertainLocked(String applicationId, WorkspaceSyncCommitCommand command,
            String requestDigest, UserInfo user) {
        validateCommand(command, false);
        ApplicationDocument document = applicationDocumentManager.lockExistingDocument(
            applicationId, ApplicationDocument.DOC_TYPE_WORKSPACE);
        if (document == null) return uncertainResolution(applicationId, command, null, "WORKSPACE_MISSING");
        JSONObject workspace = object(document.getDocContent());
        JSONObject sync = normalizeWorkspaceSync(workspace.get("workspaceSync"));
        String fingerprint = requestFingerprint(command);
        JSONObject receipt = findReceipt(sync, command.getOperationId());
        JSONObject existing = findResolution(sync, command.getOperationId());
        if (receipt != null && existing != null) return uncertainResolution(applicationId, command, sync, "OUTCOME_CONFLICT");
        if (receipt != null) {
            if (!fingerprint.equals(receipt.getString("fingerprint"))) {
                return uncertainResolution(applicationId, command, sync, "REQUEST_MISMATCH");
            }
            JSONObject result = receipt.getJSONObject("result");
            if (result == null || !"committed".equals(result.getString("status"))
                    || !applicationId.equals(result.getString("applicationId"))
                    || !command.getOperationId().equals(result.getString("operationId"))
                    || !command.getTransactionId().equals(result.getString("transactionId"))
                    || !command.getExpectedGeneration().equals(result.getString("generation"))) {
                return uncertainResolution(applicationId, command, sync, "RECEIPT_MISMATCH");
            }
            JSONObject response = resolutionResponse(applicationId, command.getOperationId(), sync, "committed", result);
            response.put("requestDigest", requestDigest);
            response.put("fingerprint", fingerprint);
            return response;
        }
        if (existing != null) {
            if (!validResolution(applicationId, command.getOperationId(), sync, existing)
                    || command.getOperations().size() != 1
                    || !command.getTransactionId().equals(existing.getString("transactionId"))
                    || !command.getClientId().equals(existing.getString("clientId"))
                    || !command.getBaseRevision().equals(existing.getString("baseRevision"))
                    || !operationNodeId(command.getOperations().get(0)).equals(existing.getString("nodeId"))
                    || !Objects.equals(command.getOperations().get(0).getRemoteId(), existing.getString("remoteId"))
                    || !fingerprint.equals(existing.getString("fingerprint"))
                    || !requestDigest.equals(existing.getString("requestDigest"))
                    || !command.getExpectedGeneration().equals(existing.getString("generation"))) {
                return uncertainResolution(applicationId, command, sync, "REQUEST_MISMATCH");
            }
            return resolutionResponse(applicationId, command.getOperationId(), sync, "not-committed", existing);
        }
        // A fence closes only the original operation; it never writes its artifact payload.
        if (command.getOperations().size() != 1) return uncertainResolution(applicationId, command, sync, "SCOPE_UNSUPPORTED");
        WorkspaceSyncOperation operation = command.getOperations().get(0);
        boolean planUpdate = "upsert".equals(operation.getKind())
                && "plan".equals(operation.getDocType()) && operation.getDraft() != null
                && StringUtils.isNotBlank(operation.getExpectedNodeRevision())
                && ApplicationDocument.DOC_TYPE_DEVELOP_PLAN.equals(operation.getNode().getString("docType"))
                && ApplicationDocument.DOC_TYPE_DEVELOP_PLAN.equals(operation.getDraft().getString("docType"))
                && applicationId.equals(operation.getDraft().getString("applicationId"))
                && operation.getRemoteId().equals(operation.getDraft().getString("docId"));
        boolean newApi = "api".equals(operation.getDocType())
                && StringUtils.isBlank(operation.getExpectedContentRevision())
                && StringUtils.isBlank(operation.getExpectedNodeRevision());
        if (!"upsert".equals(operation.getKind()) || (!newApi && !planUpdate)
                || !Boolean.FALSE.equals(operation.getPublish()) || operation.getDraft() == null
                || !operation.getRemoteId().equals(operationNodeId(operation))) {
            return uncertainResolution(applicationId, command, sync, "SCOPE_UNSUPPORTED");
        }
        long now = System.currentTimeMillis();
        String proofFailure = proveRetainedAbsence(applicationId, sync, command, now);
        if (proofFailure != null) return uncertainResolution(applicationId, command, sync, proofFailure);
        if (!planUpdate) {
            JSONObject manifest = normalizeManifest(workspace.get("fileTree"), applicationId);
            for (String bucket : List.of("nodes", "tombstones")) {
                for (Object item : array(manifest.get(bucket))) {
                    JSONObject node = object(item);
                    if (operationNodeId(operation).equals(node.getString("id"))
                            || operation.getRemoteId().equals(node.getString("remoteId"))) {
                        return uncertainResolution(applicationId, command, sync, "TARGET_PRESENT");
                    }
                }
            }
            // Check global identities as well: cross-application collisions are never absence.
            if (optApiInfoManager.getOptApiDraft(operation.getRemoteId()) != null
                    || optApiInfoManager.getOptApiInfo(operation.getRemoteId()) != null) {
                return uncertainResolution(applicationId, command, sync, "TARGET_PRESENT");
            }
        }
        JSONArray resolutions = array(sync.get("resolvedOperations"));
        if (resolutions.size() >= MAX_RESOLVED_OPERATION_COUNT) {
            return uncertainResolution(applicationId, command, sync, "RESOLUTION_CAPACITY");
        }
        JSONObject result = JSONObject.of("status", "not-committed", "applicationId", applicationId,
            "operationId", command.getOperationId(), "transactionId", command.getTransactionId(),
            "clientId", command.getClientId(), "baseRevision", command.getBaseRevision(),
            "generation", command.getExpectedGeneration(), "requestDigest", requestDigest,
            "fingerprint", fingerprint, "fenced", true, "proofRevision", sync.getString("revision"),
            "resolvedAt", new Date(now).toInstant().toString(), "resolvedBy", user.getUserCode(),
            "nodeId", operationNodeId(operation), "remoteId", operation.getRemoteId(), "docType", operation.getDocType());
        if (planUpdate) result.put("docType", ApplicationDocument.DOC_TYPE_DEVELOP_PLAN);
        resolutions.add(result);
        sync.put("resolvedOperations", resolutions);
        workspace.put("workspaceSync", sync);
        projectWriteGateManager.markChanged(applicationId);
        applicationDocumentManager.updateLockedDocument(document, workspace.toJSONString(), user.getUserCode(), new Date(now));
        return resolutionResponse(applicationId, command.getOperationId(), sync, "not-committed", result);
    }

    /** A complete, recent server journal is evidence; mere missing artifacts/receipts never is. */
    private String proveRetainedAbsence(String applicationId, JSONObject sync, WorkspaceSyncCommitCommand command, long now) {
        if (!"v2".equals(sync.getString("mode"))) return "PROTOCOL_UNSUPPORTED";
        long base = parseRequiredRevision(command.getBaseRevision(), "baseRevision");
        long current = parseRevision(sync.getString("revision"), -1L);
        long minimum = parseRevision(sync.getString("minRetainedRevision"), -1L);
        if (base < 1 || current < base || minimum < 0 || minimum > base || current - base > MAX_CHANGE_COUNT) return "HISTORY_PRUNED";
        Map<Long, JSONObject> receiptsByRevision = new HashMap<>();
        for (Object value : array(sync.get("recentOperations"))) {
            JSONObject r = object(value), result = object(r.get("result"));
            long revision = parseRevision(r.getString("revision"), -1L);
            if (revision < base || revision > current) continue;
            long timestamp = r.getLongValue("timestamp");
            // Only normal committed receipts are proof anchors; reconciliation no-ops are not.
            if (!"committed".equals(result.getString("status"))) continue;
            if (timestamp < now - RECEIPT_RETENTION_MILLIS || timestamp > now
                    || !applicationId.equals(result.getString("applicationId"))
                    || !Long.toString(revision).equals(result.getString("revision"))
                    || StringUtils.isBlank(r.getString("operationId"))
                    || !r.getString("operationId").equals(result.getString("operationId"))
                    || StringUtils.isBlank(result.getString("transactionId"))
                    || !validDigest(r.getString("fingerprint"))
                    || !command.getExpectedGeneration().equals(result.getString("generation"))) return "RECEIPT_WINDOW_UNPROVEN";
            if (command.getOperationId().equals(r.getString("operationId"))
                    || command.getTransactionId().equals(result.getString("transactionId"))) return "ORIGINAL_WRITE_IN_HISTORY";
            if (receiptsByRevision.put(revision, r) != null) return "HISTORY_AMBIGUOUS";
        }
        if (!receiptsByRevision.containsKey(base)) return "RECEIPT_WINDOW_UNPROVEN";
        TreeMap<Long, JSONObject> tail = new TreeMap<>();
        for (Object value : array(sync.get("changes"))) {
            JSONObject change = object(value);
            long revision = parseRevision(change.getString("revision"), -1L);
            if (revision <= base) continue;
            if (revision > current || tail.put(revision, change) != null) return "HISTORY_AMBIGUOUS";
        }
        if (tail.size() != current - base) return "HISTORY_GAP";
        long expected = base;
        for (Map.Entry<Long, JSONObject> entry : tail.entrySet()) {
            if (entry.getKey() != ++expected) return "HISTORY_GAP";
            JSONObject change = entry.getValue();
            if (command.getOperationId().equals(change.getString("operationId"))
                    || command.getTransactionId().equals(change.getString("transactionId"))) return "ORIGINAL_WRITE_IN_HISTORY";
            JSONObject receipt = receiptsByRevision.get(entry.getKey());
            JSONObject result = receipt == null ? null : receipt.getJSONObject("result");
            if (result == null || StringUtils.isBlank(change.getString("operationId"))
                    || StringUtils.isBlank(change.getString("transactionId"))
                    || !change.getString("operationId").equals(receipt.getString("operationId"))
                    || !change.getString("operationId").equals(result.getString("operationId"))
                    || !change.getString("transactionId").equals(result.getString("transactionId"))) return "RECEIPT_WINDOW_UNPROVEN";
        }
        return null;
    }

    private JSONObject uncertainResolution(String applicationId, WorkspaceSyncCommitCommand command, JSONObject sync, String reason) {
        JSONObject response = resolutionResponse(applicationId, command.getOperationId(), sync, "unknown", null);
        response.put("reason", reason);
        return response;
    }

    private JSONObject resolutionResponse(String applicationId, String operationId, JSONObject sync, String status, JSONObject result) {
        JSONObject response = JSONObject.of("applicationId", applicationId, "operationId", operationId,
            "status", status, "currentRevision", sync == null ? null : sync.getString("revision"));
        response.putAll(projectWriteGateManager.projectState(applicationId));
        if (result != null) response.put("result", deepCopy(result));
        return response;
    }

    private ObjectException resolutionInputError() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.workspace_recovery.input"));
    }

    private JSONObject findResolution(JSONObject sync, String operationId) {
        for (Object value : array(sync.get("resolvedOperations"))) {
            JSONObject result = object(value);
            if (operationId.equals(result.getString("operationId"))) return result;
        }
        return null;
    }

    private boolean validDigest(String value) {
        return value != null && value.matches("[0-9a-f]{64}");
    }

    private boolean validResolution(String applicationId, String operationId, JSONObject sync, JSONObject result) {
        long base = parseRevision(result.getString("baseRevision"), -1L);
        long proof = parseRevision(result.getString("proofRevision"), -1L);
        if (!"not-committed".equals(result.getString("status")) || !Boolean.TRUE.equals(result.get("fenced"))
                || !applicationId.equals(result.getString("applicationId")) || !operationId.equals(result.getString("operationId"))
                || StringUtils.isBlank(result.getString("transactionId")) || StringUtils.isBlank(result.getString("clientId"))
                || parseRevision(result.getString("generation"), -1L) < 0 || base < 1 || proof < base
                || proof > parseRevision(sync.getString("revision"), -1L)
                || !validDigest(result.getString("fingerprint")) || !validDigest(result.getString("requestDigest"))
                || !("api".equals(result.getString("docType"))
                    || ApplicationDocument.DOC_TYPE_DEVELOP_PLAN.equals(result.getString("docType")))
                || StringUtils.isBlank(result.getString("remoteId"))
                || !result.getString("remoteId").equals(result.getString("nodeId"))
                || StringUtils.isBlank(result.getString("resolvedBy"))) return false;
        try {
            if (java.time.Instant.parse(result.getString("resolvedAt")).toEpochMilli() > System.currentTimeMillis()) return false;
        } catch (RuntimeException error) { return false; }
        return array(sync.get("resolvedOperations")).stream()
            .filter(value -> operationId.equals(object(value).getString("operationId"))).count() == 1;
    }

    private void assertOperationNotFenced(JSONObject sync, String operationId) {
        // Even a malformed fence is fail-closed for writes; it is never a negative proof for readers.
        if (findResolution(sync, operationId) != null) {
            throw conflict("WORKSPACE_OPERATION_FENCED", I18nSupport.getMessage("error.workspace_recovery.fenced"),
                sync, false, new JSONArray());
        }
    }

    private String sha256(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 is not available", error);
        }
    }

    @Override
    public JSONObject commit(
            String applicationId,
            WorkspaceSyncCommitCommand command,
            UserInfo currentUser) {
        return projectWriteGateManager.execute(applicationId, command == null ? null : command.getExpectedGeneration(),
                currentUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> commit(applicationId, command, currentUser, false));
    }

    @Override
    public JSONObject commitArchive(String applicationId, WorkspaceSyncCommitCommand command, UserInfo currentUser) {
        projectWriteGateManager.requireScope(applicationId, ProjectWriteGateManager.WriteMode.VERSION);
        return commit(applicationId, command, currentUser, true);
    }

    private JSONObject commit(String applicationId, WorkspaceSyncCommitCommand command,
            UserInfo currentUser, boolean archive) {
        validateCommand(command, archive);
        LockedWorkspace locked = lockWorkspace(applicationId);
        JSONObject workspaceSync = locked.workspaceSync();
        if (!"v2".equalsIgnoreCase(workspaceSync.getString("mode"))) {
            throw conflict("WORKSPACE_SYNC_V2_REQUIRED",
                    "当前项目尚未启用工作区同步 V2", workspaceSync, false, new JSONArray());
        }

        String requestFingerprint = requestFingerprint(command);
        assertOperationNotFenced(workspaceSync, command.getOperationId());
        JSONObject existingReceipt = findReceipt(workspaceSync, command.getOperationId());
        if (existingReceipt != null) {
            String existingFingerprint = existingReceipt.getString("fingerprint");
            if (StringUtils.isNotBlank(existingFingerprint) &&
                    !Objects.equals(existingFingerprint, requestFingerprint)) {
                throw conflict("WORKSPACE_IDEMPOTENCY_MISMATCH",
                        "operationId 已用于不同的工作区请求",
                        workspaceSync, false, new JSONArray());
            }
            JSONObject result = deepCopy(object(existingReceipt.get("result")));
            if (command.getOperations().stream()
                    .anyMatch(operation -> "replaceManifest".equals(operation.getKind()))) {
                result.put("fileTree", normalizeManifest(locked.workspaceDoc().get("fileTree"), applicationId));
            }
            result.put("idempotentReplay", true);
            return result;
        }

        long currentRevision = parseRevision(workspaceSync.getString("revision"), 0L);
        long baseRevision = parseRequiredRevision(command.getBaseRevision(), "baseRevision");
        JSONArray changes = array(workspaceSync.get("changes"));
        JSONObject manifest = normalizeManifest(locked.workspaceDoc().get("fileTree"), applicationId);
        stampMissingRevisions(manifest, String.valueOf(currentRevision));
        validateDesignDocumentAbsence(applicationId, command, workspaceSync, manifest,
                baseRevision, currentRevision);
        validateBaseRevision(command, workspaceSync, changes, manifest,
                baseRevision, currentRevision);
        JSONObject previousManifest = deepCopy(manifest);
        Set<String> previousNodeIds = new HashSet<>(manifestNodesById(manifest).keySet());
        validateExpectedVersions(command.getOperations(), manifest, workspaceSync);
        long nextRevision = currentRevision + 1L;
        String revision = String.valueOf(nextRevision);
        Date now = DatetimeOpt.currentUtilDate();
        String nowText = now.toInstant().toString();

        JSONObject proposedManifest = deepCopy(manifest);
        for (WorkspaceSyncOperation operation : command.getOperations()) {
            validateExistingNodeIdentity(proposedManifest, operation);
            proposedManifest = applyManifestOperation(proposedManifest, operation, revision, currentUser.getUserCode());
        }
        validateManifest(proposedManifest);
        Set<String> recycledObjects = new HashSet<>();
        for (WorkspaceSyncOperation operation : command.getOperations()) {
            validateExistingNodeIdentity(previousManifest, operation);
        }
        JSONArray artifacts = new JSONArray();
        for (WorkspaceSyncOperation operation : command.getOperations()) {
            validateExistingNodeIdentity(manifest, operation);
            String nativeModuleId = null;
            try {
                if ("delete".equals(operation.getKind())) {
                    recycleOperationTargets(applicationId, manifest, operation, recycledObjects);
                } else {
                    DraftOperationResult saved = applyDraftOperation(applicationId, operation, currentUser, now);
                    nativeModuleId = saved == null ? null : saved.moduleId();
                    if (saved != null && (nativeModuleId != null || saved.correctedDraft() != null)) {
                        JSONObject artifact = JSONObject.of("nodeId", operationNodeId(operation), "remoteId", operation.getRemoteId(),
                            "docType", operation.getDocType());
                        if (nativeModuleId != null) artifact.put("moduleId", nativeModuleId);
                        if (saved.correctedDraft() != null) artifact.put("draft", saved.correctedDraft());
                        artifacts.add(artifact);
                    }
                }
            } catch (ObjectException error) {
                throw artifactFailure(applicationId, command, operation, workspaceSync, error);
            }
            manifest = applyManifestOperation(manifest, operation, revision, currentUser.getUserCode());
            if (nativeModuleId != null && isDocumentType(operation.getDocType())) {
                JSONArray persistedNodes = manifest.getJSONArray("nodes");
                for (int index = 0; index < persistedNodes.size(); index++) {
                    JSONObject persisted = persistedNodes.getJSONObject(index);
                    if (operationNodeId(operation).equals(persisted.getString("id")))
                        persisted.put("remoteModuleId", nativeModuleId);
                }
            }
        }
        manifest.put("applicationId", applicationId);
        manifest.put("updatedAt", nowText);
        manifest.put("updatedBy", currentUser.getUserCode());
        validateManifest(manifest);

        JSONObject result = new JSONObject();
        result.put("status", "committed");
        result.put("applicationId", applicationId);
        result.put("operationId", command.getOperationId());
        result.put("transactionId", command.getTransactionId());
        result.put("revision", revision);
        result.put("nodes", committedNodes(manifest, command.getOperations()));
        if (!artifacts.isEmpty()) result.put("artifacts", artifacts);
        result.put("deletedNodeIds", deletedNodeIds(previousNodeIds, manifest, command.getOperations()));
        if (command.getOperations().stream()
                .anyMatch(operation -> "replaceManifest".equals(operation.getKind()))) {
            // A full replacement may stamp many node/content revisions. Returning the
            // committed manifest lets V2 clients update their local metadata atomically
            // without issuing another full snapshot request.
            result.put("fileTree", deepCopy(manifest));
        }

        JSONObject change = buildChange(command, revision, nowText,
                previousManifest, manifest, previousNodeIds);
        changes.add(change);
        trimArray(changes, MAX_CHANGE_COUNT, MAX_CHANGE_BYTES);
        workspaceSync.put("protocolVersion", 2);
        workspaceSync.put("mode", "v2");
        workspaceSync.put("revision", revision);
        workspaceSync.put("changes", changes);
        workspaceSync.put("minRetainedRevision", minimumRetainedRevision(changes, revision));
        workspaceSync.put("updatedAt", nowText);
        workspaceSync.put("updatedBy", currentUser.getUserCode());
        projectWriteGateManager.markChanged(applicationId);
        result.putAll(projectWriteGateManager.projectState(applicationId));
        appendReceipt(workspaceSync, command.getOperationId(), requestFingerprint,
                revision, now.getTime(), result);

        JSONObject workspaceDoc = locked.workspaceDoc();
        workspaceDoc.put("fileTree", manifest);
        workspaceDoc.put("workspaceSync", workspaceSync);
        applicationDocumentManager.updateLockedDocument(
                locked.document(), workspaceDoc.toJSONString(), currentUser.getUserCode(), now);
        return result;
    }

    private void validateCommand(WorkspaceSyncCommitCommand command, boolean archive) {
        if (command == null || StringUtils.isBlank(command.getOperationId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.field_required", "operationId"));
        }
        if (StringUtils.isBlank(command.getTransactionId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.field_required", "transactionId"));
        }
        if (StringUtils.isBlank(command.getClientId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.field_required", "clientId"));
        }
        validateIdentifier(command.getOperationId(), "operationId");
        validateIdentifier(command.getTransactionId(), "transactionId");
        validateIdentifier(command.getClientId(), "clientId");
        parseRequiredRevision(command.getBaseRevision(), "baseRevision");
        if (command.getOperations() == null || command.getOperations().isEmpty()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.field_required", "operations"));
        }
        if (!archive && command.getOperations().size() > 100) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.workspace_commit_limit"));
        }
        Set<String> supportedKinds = Set.of(
                "upsert", "metadata", "delete", "restore", "replaceManifest");
        long replaceCount = command.getOperations().stream()
                .filter(operation -> operation != null &&
                        "replaceManifest".equals(operation.getKind()))
                .count();
        if (replaceCount > 1 || (!archive && replaceCount > 0 && command.getOperations().size() != 1)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.workspace_replace_manifest_only"));
        }
        for (WorkspaceSyncOperation operation : command.getOperations()) {
            if (operation == null || !supportedKinds.contains(operation.getKind())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_operation_unsupported",
                                operation == null ? "null" : operation.getKind()));
            }
            validateOperation(operation);
        }
    }

    private void validateIdentifier(String value, String field) {
        if (value.length() > 160) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.field_length_exceeded", field));
        }
    }

    private void validateDesignDocumentAbsence(String applicationId, WorkspaceSyncCommitCommand command,
            JSONObject workspaceSync, JSONObject manifest, long baseRevision, long currentRevision) {
        if (command.getExpectedNoDesignDocuments() == null) return;
        List<WorkspaceSyncOperation> writes = command.getOperations().stream()
                .filter(operation -> !"metadata".equals(operation.getKind())).toList();
        boolean firstDesignOnly = Boolean.TRUE.equals(command.getExpectedNoDesignDocuments())
                && writes.size() == 1 && "upsert".equals(writes.get(0).getKind())
                && "tableDesign".equals(writes.get(0).getDocType())
                && ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(writes.get(0).getNode().getString("docType"))
                && findNode(array(manifest.get("nodes")), operationNodeId(writes.get(0))) == null
                && command.getOperations().stream().filter(operation -> "metadata".equals(operation.getKind()))
                        .allMatch(operation -> "directory".equals(operation.getNode().getString("type"))
                                && findNode(array(manifest.get("nodes")), operationNodeId(operation)) == null);
        if (!firstDesignOnly) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.workspace_first_design_only"));
        }
        if (baseRevision != currentRevision) {
            throw conflict("WORKSPACE_DESIGN_DISCOVERY_STALE",
                    I18nSupport.getMessage("error.611.workspace_design_discovery_stale"),
                    workspaceSync, false, new JSONArray());
        }
        // All native document writers take the same application/workspace lock. The
        // inventory includes active documents missing from the workspace manifest.
        if (!applicationDocumentManager.listDocumentSummaries(applicationId, null,
                ApplicationDocument.DOC_TYPE_TABLE_DESIGN).isEmpty()
                || array(manifest.get("nodes")).stream().map(this::object)
                        .anyMatch(node -> "file".equals(node.getString("type"))
                                && ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(node.getString("docType")))) {
            throw conflict("WORKSPACE_DESIGN_DOCUMENT_EXISTS",
                    I18nSupport.getMessage("error.611.workspace_design_document_exists"),
                    workspaceSync, false, new JSONArray());
        }
    }

    private void validateOperation(WorkspaceSyncOperation operation) {
        String kind = operation.getKind();
        if ("replaceManifest".equals(kind)) {
            if (operation.getManifest() == null) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_manifest_missing"));
            }
            return;
        }
        String nativeDocType = StringUtils.defaultIfBlank(operation.getDocType(),
                operation.getNode() == null ? null : operation.getNode().getString("docType"));
        if ("api".equals(nativeDocType) || isDocumentType(nativeDocType)) {
            operation.setRemoteId(ArtifactIdentity.normalize(operation.getRemoteId()));
            if (operation.getNode() != null) {
                operation.getNode().put("remoteId", ArtifactIdentity.normalize(operation.getNode().getString("remoteId")));
            }
        } else {
            operation.setRemoteId(StringUtils.trim(operation.getRemoteId()));
        }
        String nodeId = operationNodeId(operation);
        if (StringUtils.isBlank(nodeId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.workspace_node_id_required"));
        }
        validateIdentifier(nodeId, "nodeId");
        if (operation.getNode() != null &&
                StringUtils.isNotBlank(operation.getNode().getString("id")) &&
                !nodeId.equals(operation.getNode().getString("id"))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.workspace_node_id_mismatch", nodeId));
        }
        if ("delete".equals(kind)) {
            if (StringUtils.isNotBlank(operation.getDocType())) {
                validateDocType(operation.getDocType());
            }
            return;
        }
        if (operation.getNode() == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.workspace_node_metadata_required", kind, nodeId));
        }
        String type = operation.getNode().getString("type");
        if (!"file".equals(type) && !"directory".equals(type)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.workspace_node_type_invalid", nodeId));
        }
        if (StringUtils.isBlank(operation.getNode().getString("name"))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.workspace_node_name_required", nodeId));
        }
        if ("file".equals(type)) {
            String docType = StringUtils.defaultIfBlank(
                    operation.getDocType(), operation.getNode().getString("docType"));
            validateDocType(docType);
            if (!docType.equals(operation.getNode().getString("docType"))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.workspace.doc_type_mismatch", docType, operation.getNode().getString("docType")));
            }
            operation.setDocType(docType);
            if (isDocumentType(docType)) {
                if (Boolean.TRUE.equals(operation.getPublish())) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "普通文档没有发布操作");
                }
            }
            if (StringUtils.isBlank(operation.getRemoteId()) &&
                    StringUtils.isBlank(operation.getNode().getString("remoteId"))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_remote_id_required", nodeId));
            }
            String remoteId = StringUtils.defaultIfBlank(operation.getRemoteId(),
                operation.getNode().getString("remoteId"));
            if (!remoteId.equals(operation.getNode().getString("remoteId"))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "操作与目录节点的对象 ID 不一致");
            }
            operation.setRemoteId(remoteId);
            if ("upsert".equals(kind) && operation.getDraft() == null) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_draft_payload_required", nodeId));
            }
        } else if (StringUtils.isNotBlank(operation.getDocType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.workspace_directory_doctype_forbidden", nodeId));
        }
    }

    private void validateDocType(String docType) {
        WorkspaceDocTypes.require(docType);
        if (!Set.of("page", "mobile", "react-page", "api", "flow", "requirement", "plan", "tableDesign", "ontology", "ontoCandidate").contains(docType)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.workspace_doc_type_unsupported", docType));
        }
    }

    private void assertApplicationId(String applicationId) {
        if (StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.application_id_blank"));
        }
    }

    /**
     * 锁定应用级 workspace 文档行（insert-or-lock-update），
     * 文档内容即原 locodeIde 形状：{fileTree, workspaceSync}
     */
    private LockedWorkspace lockWorkspace(String applicationId) {
        assertApplicationId(applicationId);
        ApplicationDocument document = applicationDocumentManager.lockDocument(
                applicationId, null, ApplicationDocument.DOC_TYPE_WORKSPACE, null);
        JSONObject workspaceDoc = object(document.getDocContent());
        JSONObject workspaceSync = normalizeWorkspaceSync(workspaceDoc.get("workspaceSync"));
        return new LockedWorkspace(document, workspaceDoc, workspaceSync);
    }

    private JSONObject buildSnapshot(String applicationId, JSONObject source) {
        JSONObject workspaceDoc = source == null ? new JSONObject() : source;
        JSONObject workspaceSync = normalizeWorkspaceSync(workspaceDoc.get("workspaceSync"));
        JSONObject response = new JSONObject();
        response.put("applicationId", applicationId);
        response.put("mode", workspaceSync.getString("mode"));
        response.put("revision", workspaceSync.getString("revision"));
        response.put("minRetainedRevision", workspaceSync.getString("minRetainedRevision"));
        response.putAll(projectWriteGateManager.projectState(applicationId));
        JSONObject manifest = deepCopy(normalizeManifest(workspaceDoc.get("fileTree"), applicationId));
        JSONArray nodes = array(manifest.get("nodes"));
        enrichDocumentModules(applicationId, nodes);
        if (nodes.stream().anyMatch(value -> "api".equals(object(value).getString("docType")))) {
            Map<String, String> taskTypes = new HashMap<>();
            for (OptApiDraft draft : optApiDraftDao.listTaskTypesByApplicationId(applicationId)) {
                if (StringUtils.isNotBlank(draft.getTaskType())) {
                    taskTypes.put(draft.getOptApiId(), draft.getTaskType());
                }
            }
            for (int index = 0; index < nodes.size(); index++) {
                JSONObject node = nodes.getJSONObject(index);
                if (!"api".equals(node.getString("docType"))) continue;
                String remoteId = StringUtils.defaultIfBlank(node.getString("remoteId"), node.getString("id"));
                String taskType = taskTypes.get(remoteId);
                if (taskType != null) node.put("apiTaskType", taskType);
            }
        }
        manifest.put("nodes", nodes);
        response.put("fileTree", manifest);
        JSONObject publicWorkspaceSync = new JSONObject();
        publicWorkspaceSync.put("protocolVersion", workspaceSync.getIntValue("protocolVersion"));
        publicWorkspaceSync.put("mode", workspaceSync.getString("mode"));
        publicWorkspaceSync.put("revision", workspaceSync.getString("revision"));
        publicWorkspaceSync.put("minRetainedRevision",
                workspaceSync.getString("minRetainedRevision"));
        if (workspaceSync.containsKey("updatedAt")) {
            publicWorkspaceSync.put("updatedAt", workspaceSync.get("updatedAt"));
        }
        if (workspaceSync.containsKey("updatedBy")) {
            publicWorkspaceSync.put("updatedBy", workspaceSync.get("updatedBy"));
        }
        response.put("workspaceSync", publicWorkspaceSync);
        return response;
    }

    /** Native ownership is metadata, not a folder convention or an ontology body requirement. */
    private void enrichDocumentModules(String applicationId, JSONArray nodes) {
        if (nodes.stream().noneMatch(value -> isDocumentType(object(value).getString("docType")))) return;
        Map<String, String> modules = new HashMap<>();
        for (ApplicationDocument document : applicationDocumentManager.listDocumentModuleMetadata(applicationId)) {
            modules.put(document.getDocId(), StringUtils.defaultString(document.getModuleId()));
        }
        for (int index = 0; index < nodes.size(); index++) {
            JSONObject node = nodes.getJSONObject(index);
            if (!isDocumentType(node.getString("docType"))) continue;
            String remoteId = StringUtils.defaultIfBlank(node.getString("remoteId"), node.getString("id"));
            node.remove("remoteModuleId");
            if (modules.containsKey(remoteId)) node.put("remoteModuleId", modules.get(remoteId));
        }
    }

    private JSONObject normalizeWorkspaceSync(Object value) {
        JSONObject workspaceSync = object(value);
        workspaceSync.putIfAbsent("protocolVersion", 2);
        workspaceSync.putIfAbsent("mode", "v2");
        workspaceSync.putIfAbsent("revision", "0");
        workspaceSync.putIfAbsent("minRetainedRevision", workspaceSync.getString("revision"));
        workspaceSync.put("changes", array(workspaceSync.get("changes")));
        workspaceSync.put("recentOperations", array(workspaceSync.get("recentOperations")));
        return workspaceSync;
    }

    private JSONObject normalizeManifest(Object value, String applicationId) {
        JSONObject manifest = object(value);
        manifest.putIfAbsent("version", 1);
        manifest.put("applicationId", applicationId);
        manifest.putIfAbsent("updatedAt", "");
        manifest.put("nodes", array(manifest.get("nodes")));
        manifest.put("tombstones", array(manifest.get("tombstones")));
        return manifest;
    }

    private void validateBaseRevision(
            WorkspaceSyncCommitCommand command,
            JSONObject workspaceSync,
            JSONArray changes,
            JSONObject manifest,
            long baseRevision,
            long currentRevision) {
        if (baseRevision > currentRevision) {
            throw conflict("WORKSPACE_REVISION_AHEAD", "客户端版本高于服务端版本",
                    workspaceSync, true, new JSONArray());
        }
        if (baseRevision == currentRevision) {
            return;
        }
        long minimum = parseRevision(workspaceSync.getString("minRetainedRevision"), currentRevision);
        if (baseRevision < minimum) {
            throw conflict("WORKSPACE_HISTORY_EXPIRED", "增量历史已过期，请重新获取快照",
                    workspaceSync, true, new JSONArray());
        }
        Set<String> incoming = touchedNodeIds(command.getOperations(), manifest);
        JSONArray collisions = new JSONArray();
        for (Object value : changes) {
            JSONObject change = object(value);
            if (parseRevision(change.getString("revision"), 0L) <= baseRevision) {
                continue;
            }
            JSONArray changedNodeIds = array(change.get("touchedNodeIds"));
            boolean wildcardCollision = incoming.contains("*") || changedNodeIds.contains("*");
            for (Object touched : changedNodeIds) {
                String nodeId = String.valueOf(touched);
                String collisionId = wildcardCollision ? "*" : nodeId;
                if ((wildcardCollision || incoming.contains(nodeId)) &&
                        !collisions.contains(collisionId)) {
                    collisions.add(collisionId);
                }
            }
        }
        if (!collisions.isEmpty()) {
            throw conflict("WORKSPACE_CONFLICT", "工作区已包含相同节点的更新",
                    workspaceSync, false, collisions);
        }
    }

    private void validateExpectedVersions(
            List<WorkspaceSyncOperation> operations,
            JSONObject manifest,
            JSONObject workspaceSync) {
        Map<String, JSONObject> nodes = manifestNodesById(manifest);
        JSONArray conflicts = new JSONArray();
        for (WorkspaceSyncOperation operation : operations) {
            if ("replaceManifest".equals(operation.getKind())) {
                continue;
            }
            String nodeId = operationNodeId(operation);
            JSONObject existing = nodes.get(nodeId);
            if (StringUtils.isNotBlank(operation.getExpectedNodeRevision()) &&
                    !Objects.equals(operation.getExpectedNodeRevision(),
                            existing == null ? null : existing.getString("nodeRevision"))) {
                conflicts.add(versionConflict(nodeId, "nodeRevision",
                        operation.getExpectedNodeRevision(),
                        existing == null ? null : existing.getString("nodeRevision")));
            }
            if (StringUtils.isNotBlank(operation.getExpectedContentRevision()) &&
                    !Objects.equals(operation.getExpectedContentRevision(),
                            existing == null ? null : existing.getString("contentRevision"))) {
                conflicts.add(versionConflict(nodeId, "contentRevision",
                        operation.getExpectedContentRevision(),
                        existing == null ? null : existing.getString("contentRevision")));
            }
        }
        if (!conflicts.isEmpty()) {
            throw conflict("WORKSPACE_VERSION_CONFLICT", "文件版本已经变化",
                    workspaceSync, false, conflicts);
        }
    }


    private boolean isDraftDeleted(Object draft) {
        JSONObject json = (JSONObject) JSON.toJSON(draft);
        Object deleted = json.get("deleted");
        return Boolean.TRUE.equals(deleted) || "T".equals(deleted);
    }

    private void recycleOperationTargets(String applicationId, JSONObject manifest,
            WorkspaceSyncOperation operation, Set<String> recycledObjects) {
        JSONArray nodes = array(manifest.get("nodes"));
        Set<String> targetIds = collectSubtreeIds(nodes, operationNodeId(operation));
        targetIds.add(operationNodeId(operation));
        boolean foundFile = false;
        for (Object value : nodes) {
            JSONObject node = object(value);
            if (!targetIds.contains(node.getString("id")) || !"file".equals(node.getString("type"))) {
                continue;
            }
            foundFile = true;
            String remoteId = node.getString("remoteId");
            if (recycledObjects.add(remoteId)) {
                recycleDraft(applicationId, node.getString("docType"), remoteId);
            }
        }
        if (!foundFile && StringUtils.isNotBlank(operation.getRemoteId()) &&
                StringUtils.isNotBlank(operation.getDocType()) && recycledObjects.add(operation.getRemoteId())) {
            recycleDraft(applicationId, operation.getDocType(), operation.getRemoteId());
        }
    }

    private void validateExistingNodeIdentity(JSONObject manifest, WorkspaceSyncOperation operation) {
        Map<String, JSONObject> existing = manifestNodesById(manifest);
        if ("replaceManifest".equals(operation.getKind())) {
            for (Object value : array(operation.getManifest().get("nodes"))) {
                JSONObject node = object(value);
                assertNodeIdentity(existing.get(node.getString("id")), node);
            }
            return;
        }
        JSONObject node = existing.get(operationNodeId(operation));
        if (node == null) {
            return;
        }
        if ("delete".equals(operation.getKind())) {
            if ((StringUtils.isNotBlank(operation.getRemoteId()) &&
                    !Objects.equals(operation.getRemoteId(), node.getString("remoteId"))) ||
                (StringUtils.isNotBlank(operation.getDocType()) &&
                    !Objects.equals(operation.getDocType(), node.getString("docType")))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "删除操作与已有文件对象不一致");
            }
        } else {
            assertNodeIdentity(node, operation.getNode(), "upsert".equals(operation.getKind()) && operation.getDraft() != null);
        }
    }

    private void assertNodeIdentity(JSONObject existing, JSONObject incoming) { assertNodeIdentity(existing, incoming, false); }

    private void assertNodeIdentity(JSONObject existing, JSONObject incoming, boolean rendererConversion) {
        if (existing == null || incoming == null) {
            return;
        }
        for (String field : List.of("type", "docType", "remoteId")) {
            // A content upsert may change a PageInfo renderer while preserving its resource identity.
            if ("docType".equals(field) && rendererConversion && isPageType(existing.getString(field)) && isPageType(incoming.getString(field))) { continue; }
            if (!Objects.equals(existing.getString(field), incoming.getString(field))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "目录节点不能改变已有文件的对象标识或类型");
            }
        }
    }

    private JSONObject applyManifestOperation(
            JSONObject manifest,
            WorkspaceSyncOperation operation,
            String revision,
            String userCode) {
        String kind = StringUtils.defaultString(operation.getKind());
        if ("replaceManifest".equals(kind)) {
            if (operation.getManifest() == null) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_manifest_missing"));
            }
            JSONObject replacement = deepCopy(operation.getManifest());
            replacement.put("nodes", array(replacement.get("nodes")));
            replacement.put("tombstones", array(replacement.get("tombstones")));
            stampReplacementRevisions(manifest, replacement, revision);
            return replacement;
        }
        String nodeId = operationNodeId(operation);
        if (StringUtils.isBlank(nodeId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.workspace_node_id_required"));
        }
        JSONArray nodes = array(manifest.get("nodes"));
        JSONArray tombstones = array(manifest.get("tombstones"));
        if ("delete".equals(kind)) {
            JSONObject deletedNode = findNode(nodes, nodeId);
            Set<String> removedIds = collectSubtreeIds(nodes, nodeId);
            removedIds.add(nodeId);
            for (Object value : nodes) {
                JSONObject removed = object(value);
                if (removedIds.contains(removed.getString("id"))) {
                    JSONObject removedTombstone = deepCopy(removed);
                    removedTombstone.put("deletedAt", new Date().toInstant().toString());
                    removedTombstone.put("deletedBy", userCode);
                    mergeTombstone(tombstones, removedTombstone);
                }
            }
            nodes.removeIf(value -> removedIds.contains(object(value).getString("id")));
            JSONObject tombstone = deletedNode != null ? deepCopy(deletedNode) : operation.getTombstone() == null
                    ? new JSONObject()
                    : deepCopy(operation.getTombstone());
            tombstone.put("id", nodeId);
            if (StringUtils.isNotBlank(operation.getRemoteId())) {
                tombstone.put("remoteId", operation.getRemoteId());
            }
            if (StringUtils.isNotBlank(operation.getDocType())) {
                tombstone.put("docType", operation.getDocType());
            }
            tombstone.putIfAbsent("deletedAt", new Date().toInstant().toString());
            tombstone.putIfAbsent("deletedBy", userCode);
            mergeTombstone(tombstones, tombstone);
        } else {
            JSONObject node = operation.getNode() == null
                    ? findNode(nodes, nodeId)
                    : deepCopy(operation.getNode());
            if (node == null) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_sync_missing_node_metadata", nodeId));
            }
            node.put("id", nodeId);
            node.put("nodeRevision", revision);
            if (operation.getDraft() != null || "restore".equals(kind) && "file".equals(node.getString("type"))) {
                node.put("contentRevision", revision);
            }
            replaceNode(nodes, node);
            tombstones.removeIf(value -> tombstoneMatches(object(value), nodeId, operation.getRemoteId()));
        }
        manifest.put("nodes", nodes);
        manifest.put("tombstones", tombstones);
        return manifest;
    }

    private DraftOperationResult applyDraftOperation(
            String applicationId,
            WorkspaceSyncOperation operation,
            UserInfo currentUser,
            Date now) {
        String kind = StringUtils.defaultString(operation.getKind());
        if ("metadata".equals(kind) || "replaceManifest".equals(kind) ||
                StringUtils.isBlank(operation.getDocType())) {
            return null;
        }
        String remoteId = StringUtils.defaultIfBlank(operation.getRemoteId(), operationNodeId(operation));
        if ("delete".equals(kind)) {
            recycleDraft(applicationId, operation.getDocType(), remoteId);
            return null;
        }
        if ("restore".equals(kind)) {
            restoreDraft(applicationId, operation.getDocType(), remoteId);
            return null;
        }
        if (!"upsert".equals(kind) || operation.getDraft() == null) {
            return null;
        }
        Object stored = readDraft(applicationId, operation.getDocType(), remoteId);
        if ((stored != null && isDraftDeleted(stored)) || isDraftDeleted(operation.getDraft())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "回收状态只能通过删除或恢复操作变更");
        }
        JSONObject draftData = deepCopy(operation.getDraft());
        draftData.put("deleted", false);
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectExcludeLazyById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.604.application_not_found"));
        }
        String docType = operation.getDocType();
        if (isDocumentType(docType)) {
            ApplicationDocument draft = draftData.toJavaObject(ApplicationDocument.class);
            if (StringUtils.isNotBlank(draft.getApplicationId())
                    && !applicationId.equals(draft.getApplicationId())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.project_write.target"));
            }
            if (StringUtils.isNotBlank(draft.getDocType()) && !docType.equals(draft.getDocType())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "文档正文与目录节点的类型不一致");
            }
            draft.setDocId(remoteId);
            draft.setApplicationId(applicationId);
            draft.setDocType(docType);
            draft.setDocName(operation.getNode().getString("name"));
            ApplicationDocument saved = applicationDocumentManager.saveWorkspaceDocument(draft, currentUser.getUserCode());
            // Source snapshots can be corrected by the table-design guard. Acknowledge the
            // exact saved body without rereading it or changing the frozen request payload.
            JSONObject correctedDraft = ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(docType)
                    && !Objects.equals(operation.getDraft().getString("docContent"), saved.getDocContent())
                    ? JSON.parseObject(JSON.toJSONString(saved)) : null;
            return new DraftOperationResult(StringUtils.defaultString(saved.getModuleId()), correctedDraft);
        }
        if (isPageType(docType)) {
            PageDraft draft = draftData.toJavaObject(PageDraft.class);
            PageDraft existing = (PageDraft) stored;
            draft.setPageId(remoteId);
            draft.setApplicationId(applicationId);

            draft.setTopUnit(applicationInfo.getTopUnit());
            draft.setLastUpdator(currentUser.getUserCode());
            draft.setLastUpdateTime(now);
            if (existing == null) {
                pageDefineManager.createPageDraft(draft);
            } else {
                pageDefineManager.updatePageDraft(draft);
            }
            if (Boolean.TRUE.equals(operation.getPublish())) {
                pageDefineManager.publishPageDraft(remoteId, currentUser.getUserCode());
            }
            return null;
        }
        if ("api".equals(docType)) {
            // Map-to-bean conversion bypasses the field's streaming JSON reader.
            // Normalize structured examples before Fastjson coerces them to String.
            if (draftData.containsKey("fakeData")) {
                draftData.put("fakeData", ApiFakeDataCodec.toText(draftData.get("fakeData")));
            }
            OptApiDraft draft = draftData.toJavaObject(OptApiDraft.class);
            OptApiDraft existing = (OptApiDraft) stored;
            draft.setOptApiId(remoteId);
            draft.setApplicationId(applicationId);

            draft.setTopUnit(applicationInfo.getTopUnit());
            draft.setLastUpdator(currentUser.getUserCode());
            draft.setLastUpdateTime(now);
            if (existing == null) {
                draft.setCreator(currentUser.getUserCode());
                draft.setCreateTime(now);
                optApiInfoManager.createOptApiDraft(draft);
            } else {
                optApiInfoManager.updateOptApiDraft(draft);
            }
            if (operation.getNode() != null && StringUtils.isNotBlank(draft.getTaskType())) {
                operation.getNode().put("apiTaskType", draft.getTaskType());
            }
            if (Boolean.TRUE.equals(operation.getPublish())) {
                optApiInfoManager.publishOptApiDraft(remoteId, currentUser.getUserCode());
            }
            return new DraftOperationResult(draft.getModuleId(), null);
        }
        if ("flow".equals(docType)) {
            FlowInfo draft = draftData.toJavaObject(FlowInfo.class);
            FlowInfo existing = (FlowInfo) stored;
            draft.setFlowCode(remoteId);
            draft.setFlowVersion(0);
            draft.setApplicationId(applicationId);
            draft.setModuleId(artifactModuleResolver.requireFlowModule(applicationId,
                draft.getModuleId(), existing == null ? null : existing.getModuleId()));
            draft.setTopUnit(applicationInfo.getTopUnit());
            draft.setLastUpdator(currentUser.getUserCode());
            draft.setLastUpdateTime(now);
            if (existing == null) {
                flowDefine.saveNewFlowDefine(draft);
            } else {
                flowDefine.updateFlowDefine(draft);
            }
            if (Boolean.TRUE.equals(operation.getPublish())) {
                flowDefine.publishFlowDef(remoteId, null);
            }
            return new DraftOperationResult(draft.getModuleId(), null);
        }
        return null;
    }

    private ObjectException artifactFailure(String applicationId, WorkspaceSyncCommitCommand command,
            WorkspaceSyncOperation operation, JSONObject sync, ObjectException error) {
        // Leave transport, database and version-conflict semantics intact.
        if (error.getExceptionCode() != ObjectException.DATA_VALIDATE_ERROR
                && error.getExceptionCode() != ObjectException.PARAMETER_NOT_CORRECT) return error;
        JSONObject details = JSONObject.of("status", "rejected", "code", "WORKSPACE_ARTIFACT_VALIDATION_FAILED",
            "category", "validation", "retryable", false, "applicationId", applicationId,
            "operationId", command.getOperationId(), "transactionId", command.getTransactionId(),
            "baseRevision", command.getBaseRevision(), "currentRevision", sync.getString("revision"),
            "nodeId", operationNodeId(operation), "remoteId", operation.getRemoteId(),
            "docType", operation.getDocType(), "businessCode", error.getExceptionCode(), "message", error.getMessage());
        if (error.getObjectData() instanceof JSONObject cause) {
            details.put("cause", deepCopy(cause));
            for (String key : List.of("moduleId", "field")) {
                if (cause.containsKey(key)) details.put(key, cause.get(key));
            }
        }
        return new ObjectException(details, error.getExceptionCode(), error.getMessage(), error);
    }

    private Object readDraft(String applicationId, String docType, String remoteId) {
        if (StringUtils.isBlank(remoteId) || StringUtils.isBlank(docType)) {
            return null;
        }
        if (isDocumentType(docType)) {
            ApplicationDocument draft = applicationDocumentManager.getDocumentById(remoteId);
            if (draft != null) {
                assertApplication(applicationId, draft.getApplicationId(), remoteId);
                validateDocumentType(docType, draft.getDocType());
            }
            return draft;
        }
        if (isPageType(docType)) {
            PageDraft draft = pageDefineManager.getPageDraft(remoteId);
            if (draft != null) {
                assertApplication(applicationId, draft.getApplicationId(), remoteId);
            }
            return draft;
        }
        if ("api".equals(docType)) {
            OptApiDraft draft = optApiInfoManager.getOptApiDraft(remoteId);
            if (draft != null) {
                assertApplication(applicationId, draft.getApplicationId(), remoteId);
            }
            return draft;
        }
        if ("flow".equals(docType)) {
            FlowInfo draft = flowDefine.getFlowInfo(remoteId, 0);
            if (draft != null) {
                assertApplication(applicationId, draft.getApplicationId(), remoteId);
            }
            return draft;
        }
        return null;
    }

    private void recycleDraft(String applicationId, String docType, String remoteId) {
        Object draft = readDraft(applicationId, docType, remoteId);
        if (draft == null) {
            return;
        }
        if (isDocumentType(docType)) {
            applicationDocumentManager.deleteDocument(remoteId);
        } else if (isPageType(docType)) {
            pageDefineManager.moveToRecycleBin(remoteId);
        } else if ("api".equals(docType)) {
            optApiInfoManager.moveToRecycleBin(remoteId);
        } else if ("flow".equals(docType)) {
            flowDefine.moveToRecycleBin(remoteId);
        }
    }

    private void restoreDraft(String applicationId, String docType, String remoteId) {
        Object draft = readDraft(applicationId, docType, remoteId);
        if (draft == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.604.workspace_draft_not_found", remoteId));
        }
        if (isDocumentType(docType)) {
            applicationDocumentManager.restoreDocument(remoteId);
        } else if (isPageType(docType)) {
            pageDefineManager.recoverFromRecycleBin(remoteId);
        } else if ("api".equals(docType)) {
            optApiInfoManager.recoverFromRecycleBin(remoteId);
        } else if ("flow".equals(docType)) {
            flowDefine.recoverFromRecycleBin(remoteId);
        }
    }

    private void assertApplication(String expected, String actual, String remoteId) {
        if (!expected.equals(actual)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.workspace_draft_app_mismatch", remoteId));
        }
    }

    private JSONObject buildChange(
            WorkspaceSyncCommitCommand command,
            String revision,
            String timestamp,
            JSONObject previousManifest,
            JSONObject manifest,
            Set<String> previousNodeIds) {
        JSONObject change = new JSONObject();
        change.put("revision", revision);
        change.put("operationId", command.getOperationId());
        change.put("transactionId", command.getTransactionId());
        change.put("clientId", command.getClientId());
        change.put("timestamp", timestamp);
        change.put("touchedNodeIds",
                new JSONArray(touchedNodeIds(command.getOperations(), previousManifest)));
        JSONArray summaries = new JSONArray();
        for (WorkspaceSyncOperation operation : command.getOperations()) {
            JSONObject summary = new JSONObject();
            summary.put("kind", operation.getKind());
            summary.put("nodeId", operationNodeId(operation));
            summary.put("remoteId", operation.getRemoteId());
            summary.put("docType", operation.getDocType());
            summaries.add(summary);
        }
        change.put("operations", summaries);
        change.put("nodes", committedNodes(manifest, command.getOperations()));
        JSONArray deletedIds = deletedNodeIds(previousNodeIds, manifest, command.getOperations());
        change.put("deletedNodeIds", deletedIds);
        JSONArray tombstones = new JSONArray();
        for (Object value : array(manifest.get("tombstones"))) {
            JSONObject tombstone = object(value);
            if (deletedIds.contains(tombstone.getString("id"))) {
                tombstones.add(deepCopy(tombstone));
            }
        }
        change.put("tombstones", tombstones);
        change.put("requiresSnapshot", command.getOperations().stream()
                .anyMatch(operation -> "replaceManifest".equals(operation.getKind())));
        return change;
    }

    private void appendReceipt(
            JSONObject workspaceSync,
            String operationId,
            String fingerprint,
            String revision,
            long timestamp,
            JSONObject result) {
        JSONArray receipts = array(workspaceSync.get("recentOperations"));
        long cutoff = timestamp - RECEIPT_RETENTION_MILLIS;
        receipts.removeIf(value -> object(value).getLongValue("timestamp") < cutoff);
        JSONObject receipt = new JSONObject();
        receipt.put("operationId", operationId);
        receipt.put("fingerprint", fingerprint);
        receipt.put("revision", revision);
        receipt.put("timestamp", timestamp);
        JSONObject compactResult = deepCopy(result);
        // Full manifests can be much larger than the bounded receipt log. Rebuild the
        // authoritative fileTree from the locked module on an idempotent replay instead.
        compactResult.remove("fileTree");
        receipt.put("result", compactResult);
        receipts.add(receipt);
        // A corrected document may exceed the soft log budget by itself. Keep the newest
        // receipt so a lost response can still be verified without replaying a native write.
        trimArray(receipts, MAX_RECEIPT_COUNT, MAX_RECEIPT_BYTES, 1);
        workspaceSync.put("recentOperations", receipts);
    }

    private String requestFingerprint(WorkspaceSyncCommitCommand command) {
        JSONObject request = new JSONObject();
        request.put("operationId", command.getOperationId());
        request.put("transactionId", command.getTransactionId());
        request.put("clientId", command.getClientId());
        request.put("baseRevision", command.getBaseRevision());
        if (command.getExpectedNoDesignDocuments() != null)
            request.put("expectedNoDesignDocuments", command.getExpectedNoDesignDocuments());
        JSONArray operations = new JSONArray();
        for (WorkspaceSyncOperation operation : command.getOperations()) {
            JSONObject fingerprint = (JSONObject) JSON.toJSON(operation);
            // Keep the protocol's omitted null controls while retaining every null member
            // of the draft. Its encoded JSON is an internal fingerprint value only.
            if (operation.getDraft() != null) {
                fingerprint.put("draft", JSON.toJSONString(operation.getDraft(),
                        JSONWriter.Feature.WriteMapNullValue));
            }
            operations.add(fingerprint);
        }
        request.put("operations", operations);
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(request.toJSONString().getBytes(StandardCharsets.UTF_8));
            StringBuilder encoded = new StringBuilder(digest.length * 2);
            for (byte value : digest) {
                encoded.append(String.format("%02x", value & 0xff));
            }
            return encoded.toString();
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is not available", exception);
        }
    }

    private JSONObject findReceipt(JSONObject workspaceSync, String operationId) {
        for (Object value : array(workspaceSync.get("recentOperations"))) {
            JSONObject receipt = object(value);
            if (operationId.equals(receipt.getString("operationId"))) {
                return receipt;
            }
        }
        return null;
    }

    /**
     * 工作区冲突：HTTP 409，冲突负载放在 ObjectException 的 objectData 中，
     * 由 controller 捕获后原样返回给前端。
     */
    private ObjectException conflict(
            String code,
            String message,
            JSONObject workspaceSync,
            boolean resetRequired,
            JSONArray conflicts) {
        JSONObject payload = new JSONObject();
        payload.put("status", "conflict");
        payload.put("code", code);
        payload.put("message", message);
        payload.put("currentRevision", workspaceSync.getString("revision"));
        payload.put("resetRequired", resetRequired);
        payload.put("conflicts", conflicts);
        return new ObjectException(payload, 409, message);
    }

    private JSONObject versionConflict(
            String nodeId,
            String field,
            String expected,
            String actual) {
        JSONObject conflict = new JSONObject();
        conflict.put("nodeId", nodeId);
        conflict.put("field", field);
        conflict.put("expected", expected);
        conflict.put("actual", actual);
        return conflict;
    }

    private Set<String> touchedNodeIds(
            List<WorkspaceSyncOperation> operations,
            JSONObject manifest) {
        Set<String> result = new HashSet<>();
        JSONArray manifestNodes = array(manifest.get("nodes"));
        Map<String, JSONObject> existingById = manifestNodesById(manifest);
        for (WorkspaceSyncOperation operation : operations) {
            String nodeId = operationNodeId(operation);
            if (StringUtils.isNotBlank(nodeId)) {
                result.add(nodeId);
            }
            if ("replaceManifest".equals(operation.getKind())) {
                result.add("*");
                continue;
            }
            JSONObject existing = existingById.get(nodeId);
            if ("delete".equals(operation.getKind())) {
                result.addAll(collectSubtreeIds(manifestNodes, nodeId));
                if (existing != null && StringUtils.isNotBlank(existing.getString("parentId"))) {
                    result.add(existing.getString("parentId"));
                }
                continue;
            }
            JSONObject node = operation.getNode();
            if (node == null) {
                continue;
            }
            boolean metadataChanged = existing == null || anyFieldChanged(
                    existing, node,
                    "type", "docType", "name", "parentId", "sortOrder", "remoteId");
            if (!metadataChanged) {
                continue;
            }
            if (existing != null && StringUtils.isNotBlank(existing.getString("parentId"))) {
                result.add(existing.getString("parentId"));
            }
            if (StringUtils.isNotBlank(node.getString("parentId"))) {
                result.add(node.getString("parentId"));
            }
        }
        return result;
    }

    private String operationNodeId(WorkspaceSyncOperation operation) {
        if (StringUtils.isNotBlank(operation.getNodeId())) {
            return operation.getNodeId();
        }
        return operation.getNode() == null ? null : operation.getNode().getString("id");
    }

    private Map<String, JSONObject> manifestNodesById(JSONObject manifest) {
        Map<String, JSONObject> result = new LinkedHashMap<>();
        for (Object value : array(manifest.get("nodes"))) {
            JSONObject node = object(value);
            if (StringUtils.isNotBlank(node.getString("id"))) {
                result.put(node.getString("id"), node);
            }
        }
        return result;
    }

    private Set<String> collectSubtreeIds(JSONArray nodes, String rootId) {
        Map<String, List<String>> children = new LinkedHashMap<>();
        for (Object value : nodes) {
            JSONObject node = object(value);
            String parentId = node.getString("parentId");
            if (parentId != null) {
                children.computeIfAbsent(parentId, key -> new ArrayList<>()).add(node.getString("id"));
            }
        }
        Set<String> result = new HashSet<>();
        List<String> queue = new ArrayList<>();
        queue.add(rootId);
        for (int index = 0; index < queue.size(); index++) {
            String current = queue.get(index);
            for (String child : children.getOrDefault(current, List.of())) {
                if (child != null && result.add(child)) {
                    queue.add(child);
                }
            }
        }
        return result;
    }

    private JSONObject findNode(JSONArray nodes, String nodeId) {
        for (Object value : nodes) {
            JSONObject node = object(value);
            if (nodeId.equals(node.getString("id"))) {
                return deepCopy(node);
            }
        }
        return null;
    }

    private JSONArray committedNodes(
            JSONObject manifest,
            List<WorkspaceSyncOperation> operations) {
        JSONArray result = new JSONArray();
        JSONArray nodes = array(manifest.get("nodes"));
        Set<String> added = new HashSet<>();
        for (WorkspaceSyncOperation operation : operations) {
            if ("delete".equals(operation.getKind()) ||
                    "replaceManifest".equals(operation.getKind())) {
                continue;
            }
            String nodeId = operationNodeId(operation);
            JSONObject node = findNode(nodes, nodeId);
            if (node != null && added.add(nodeId)) {
                result.add(node);
            }
        }
        return result;
    }

    private JSONArray deletedNodeIds(Set<String> previousNodeIds, JSONObject manifest,
            List<WorkspaceSyncOperation> operations) {
        Set<String> remainingIds = manifestNodesById(manifest).keySet();
        Set<String> candidates = new HashSet<>(previousNodeIds);
        for (WorkspaceSyncOperation operation : operations) {
            if ("delete".equals(operation.getKind())) candidates.add(operationNodeId(operation));
        }
        JSONArray result = new JSONArray();
        for (String nodeId : candidates) {
            if (!remainingIds.contains(nodeId)) result.add(nodeId);
        }
        return result;
    }

    private void replaceNode(JSONArray nodes, JSONObject replacement) {
        String nodeId = replacement.getString("id");
        for (int index = 0; index < nodes.size(); index++) {
            if (nodeId.equals(object(nodes.get(index)).getString("id"))) {
                nodes.set(index, replacement);
                return;
            }
        }
        nodes.add(replacement);
    }

    private void stampReplacementRevisions(
            JSONObject previousManifest,
            JSONObject replacementManifest,
            String revision) {
        Map<String, JSONObject> previousById = manifestNodesById(previousManifest);
        JSONArray stampedNodes = new JSONArray();
        for (Object value : array(replacementManifest.get("nodes"))) {
            JSONObject node = object(value);
            JSONObject previous = previousById.get(node.getString("id"));
            boolean metadataChanged = previous == null || anyFieldChanged(
                    previous, node,
                    "type", "docType", "name", "parentId", "sortOrder", "remoteId");
            boolean contentChanged = previous == null || anyFieldChanged(
                    previous, node,
                    "updatedAt", "lastUpdateTime", "remoteUpdatedAt", "remoteId", "docType");
            node.put("nodeRevision", metadataChanged
                    ? revision
                    : StringUtils.defaultIfBlank(previous.getString("nodeRevision"), revision));
            if ("file".equals(node.getString("type"))) {
                node.put("contentRevision", contentChanged
                        ? revision
                        : StringUtils.defaultIfBlank(
                                previous.getString("contentRevision"), revision));
            }
            stampedNodes.add(node);
        }
        replacementManifest.put("nodes", stampedNodes);
    }

    private void stampMissingRevisions(JSONObject manifest, String revision) {
        JSONArray nodes = new JSONArray();
        for (Object value : array(manifest.get("nodes"))) {
            JSONObject node = object(value);
            node.putIfAbsent("nodeRevision", revision);
            if ("file".equals(node.getString("type"))) {
                node.putIfAbsent("contentRevision", revision);
            }
            nodes.add(node);
        }
        manifest.put("nodes", nodes);
    }

    private boolean anyFieldChanged(JSONObject previous, JSONObject next, String... fields) {
        for (String field : fields) {
            if (!Objects.equals(previous.get(field), next.get(field))) {
                return true;
            }
        }
        return false;
    }

    private void mergeTombstone(JSONArray tombstones, JSONObject replacement) {
        String id = replacement.getString("id");
        String remoteId = replacement.getString("remoteId");
        tombstones.removeIf(value -> tombstoneMatches(object(value), id, remoteId));
        tombstones.add(replacement);
    }

    private boolean tombstoneMatches(JSONObject tombstone, String id, String remoteId) {
        return Objects.equals(id, tombstone.getString("id")) ||
                (StringUtils.isNotBlank(remoteId) &&
                        Objects.equals(remoteId, tombstone.getString("remoteId")));
    }

    @Override
    @Transactional(readOnly = true)
    public void validateImportNodes(String applicationId, List<JSONObject> incoming) {
        if (incoming == null || incoming.size() > 10000) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_plan.input"));
        String content = applicationDocumentManager.getDocumentContent(applicationId, null, ApplicationDocument.DOC_TYPE_WORKSPACE, null);
        Object raw = content == null || content.isBlank() ? null : JSON.parseObject(content).get("fileTree");
        JSONObject manifest = normalizeManifest(raw, applicationId);
        for (JSONObject node : incoming) {
            for (Object value : array(manifest.get("tombstones"))) {
                JSONObject recycled = object(value);
                if (Objects.equals(recycled.get("id"), node.get("id")) || node.get("remoteId") != null && Objects.equals(recycled.get("remoteId"), node.get("remoteId"))) {
                    if (!Objects.equals(recycled.get("id"), node.get("id"))) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_apply.target_changed"));
                    for (String field : List.of("type", "docType", "remoteId")) if (!Objects.equals(recycled.get(field), node.get(field)))
                        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_apply.target_changed"));
                }
            }
            WorkspaceSyncOperation operation = new WorkspaceSyncOperation(); operation.setKind("metadata"); operation.setNodeId(node.getString("id"));
            operation.setRemoteId(node.getString("remoteId")); operation.setDocType(node.getString("docType"));
            JSONObject old = findNode(array(manifest.get("nodes")), node.getString("id"));
            JSONObject merged = old == null ? new JSONObject() : deepCopy(old); merged.putAll(node); operation.setNode(merged);
            validateExistingNodeIdentity(manifest, operation); manifest = applyManifestOperation(manifest, operation, "0", "import-preview");
        }
        validateManifest(manifest);
    }

    private void validateManifest(JSONObject manifest) {
        repairOrphanParents(manifest);
        JSONArray nodes = array(manifest.get("nodes"));
        Set<String> ids = new HashSet<>();
        Set<String> paths = new HashSet<>();
        Set<String> siblings = new HashSet<>();
        Set<String> activeRemoteIds = new HashSet<>();
        Map<String, JSONObject> nodesById = new LinkedHashMap<>();
        for (Object value : nodes) {
            JSONObject node = object(value);
            String id = node.getString("id");
            if (StringUtils.isBlank(id) || !ids.add(id)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_manifest_duplicate_id", id));
            }
            nodesById.put(id, node);
            String type = node.getString("type");
            if (!"file".equals(type) && !"directory".equals(type)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_node_type_invalid", id));
            }
            String name = node.getString("name");
            if (StringUtils.isBlank(name) || name.matches(".*[<>:\"/\\\\|?*\\p{Cntrl}].*") ||
                    name.endsWith(".") || name.endsWith(" ") ||
                    name.matches("(?i)(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\\..*)?")) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_node_name_invalid", id));
            }
            if (!(node.get("createdAt") instanceof Number) ||
                    !(node.get("updatedAt") instanceof Number)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_manifest_timestamp_required", id));
            }
            String docType = node.getString("docType");
            if ("file".equals(type)) {
                validateDocType(docType);
                if (StringUtils.isBlank(node.getString("remoteId"))) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.workspace_remote_id_required", id));
                }
                if (!activeRemoteIds.add(node.getString("remoteId"))) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.workspace_manifest_duplicate_remote_id",
                                    node.getString("remoteId")));
                }
            } else if (StringUtils.isNotBlank(docType)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_directory_doctype_forbidden", id));
            }
            String segment = canonicalPathSegment(type, docType, name);
            if (StringUtils.isBlank(node.getString("parentId")) && WorkspaceFilePaths.isReservedRoot(segment)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "根目录名称保留给应用配置或固定文件夹：" + segment);
            }
            String siblingKey = StringUtils.defaultString(node.getString("parentId"), "<root>") +
                    "|" + canonicalPathSegment(type, docType, name).toLowerCase(Locale.ROOT);
            if (!siblings.add(siblingKey)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_manifest_duplicate_name", name));
            }
            String path = node.getString("path");
            if (StringUtils.isNotBlank(path) && !paths.add(path.toLowerCase(Locale.ROOT))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_manifest_duplicate_path", path));
            }
        }
        for (Object value : nodes) {
            JSONObject node = object(value);
            String parentId = node.getString("parentId");
            if (StringUtils.isNotBlank(parentId) && !ids.contains(parentId)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_manifest_parent_not_found",
                                node.getString("id")));
            }
            if (StringUtils.isNotBlank(parentId) &&
                    !"directory".equals(nodesById.get(parentId).getString("type"))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_manifest_parent_not_directory",
                                node.getString("id")));
            }
        }
        Map<String, String> parentById = new LinkedHashMap<>();
        for (Object value : nodes) {
            JSONObject node = object(value);
            parentById.put(node.getString("id"), node.getString("parentId"));
        }
        for (String nodeId : parentById.keySet()) {
            Set<String> visited = new HashSet<>();
            String current = nodeId;
            while (StringUtils.isNotBlank(current)) {
                if (!visited.add(current)) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.workspace_manifest_parent_cycle", nodeId));
                }
                current = parentById.get(current);
            }
        }
        Set<String> tombstoneIds = new HashSet<>();
        Set<String> tombstoneRemoteIds = new HashSet<>();
        for (Object value : array(manifest.get("tombstones"))) {
            JSONObject tombstone = object(value);
            String id = tombstone.getString("id");
            if (StringUtils.isBlank(id) || !tombstoneIds.add(id)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_manifest_tombstone_id_invalid", id));
            }
            String remoteId = tombstone.getString("remoteId");
            if (StringUtils.isNotBlank(remoteId) && !tombstoneRemoteIds.add(remoteId)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage(
                                "error.611.workspace_manifest_tombstone_remote_id_duplicate", remoteId));
            }
            if (ids.contains(id) ||
                    (StringUtils.isNotBlank(remoteId) && activeRemoteIds.contains(remoteId))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.workspace_manifest_tombstone_conflict", id));
            }
            if (StringUtils.isBlank(tombstone.getString("deletedAt"))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage(
                                "error.611.workspace_manifest_tombstone_deleted_at_required", id));
            }
        }
    }

    private String canonicalPathSegment(String type, String docType, String name) {
        return WorkspaceFilePaths.segment(type, docType, name);
    }

    /**
     * 容错修复：父目录节点缺失（如客户端删除目录未级联子节点）的节点挂回根目录，
     * 只记 warning 不阻断提交；修复后同名冲突等校验照常在 validateManifest 中生效。
     * 方法幂等，validateManifest 的多次调用只会修复一次。
     */
    private void repairOrphanParents(JSONObject manifest) {
        // array()/object() 都返回深拷贝，修改后必须放回 manifest 才生效。
        JSONArray nodes = array(manifest.get("nodes"));
        Set<String> ids = new HashSet<>();
        for (Object value : nodes) {
            if (value instanceof JSONObject node && StringUtils.isNotBlank(node.getString("id"))) {
                ids.add(node.getString("id"));
            }
        }
        boolean repaired = false;
        for (Object value : nodes) {
            if (!(value instanceof JSONObject node)) {
                continue;
            }
            String parentId = node.getString("parentId");
            if (StringUtils.isNotBlank(parentId) && !ids.contains(parentId)) {
                node.remove("parentId");
                repaired = true;
                log.warn("workspace manifest 节点 {} 的父目录 {} 不存在，已挂回根目录",
                        node.getString("id"), parentId);
            }
        }
        if (repaired) {
            manifest.put("nodes", nodes);
        }
    }

    private void trimArray(JSONArray values, int maxCount, int maxBytes) {
        trimArray(values, maxCount, maxBytes, 0);
    }

    private void trimArray(JSONArray values, int maxCount, int maxBytes, int minimumCount) {
        while (values.size() > minimumCount && (values.size() > maxCount ||
                values.toJSONString().getBytes(StandardCharsets.UTF_8).length > maxBytes)) {
            values.remove(0);
        }
    }

    private String minimumRetainedRevision(JSONArray changes, String fallback) {
        if (changes.isEmpty()) {
            return fallback;
        }
        long firstRevision = parseRevision(
                object(changes.get(0)).getString("revision"),
                parseRevision(fallback, 0L));
        return String.valueOf(Math.max(0L, firstRevision - 1L));
    }

    private long parseRequiredRevision(String value, String field) {
        if (StringUtils.isBlank(value)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.field_required", field));
        }
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException exception) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.field_format_error", field));
        }
    }

    private long parseRevision(String value, long fallback) {
        if (StringUtils.isBlank(value)) {
            return fallback;
        }
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException exception) {
            return fallback;
        }
    }

    private boolean isDocumentType(String docType) {
        return WorkspaceDocTypes.isDocument(docType);
    }

    private void validateDocumentType(String expected, String actual) {
        if (!Objects.equals(expected, actual)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.workspace.doc_type_mismatch", expected, actual));
        }
    }

    private boolean isPageType(String docType) {
        return "page".equals(docType) || "mobile".equals(docType) ||
                "react-page".equals(docType);
    }



    private JSONObject object(Object value) {
        if (value instanceof JSONObject jsonObject) {
            return deepCopy(jsonObject);
        }
        if (value instanceof Map<?, ?> map) {
            return JSON.parseObject(JSON.toJSONString(map));
        }
        if (value instanceof String text && StringUtils.isNotBlank(text)) {
            try {
                return JSON.parseObject(text);
            } catch (RuntimeException ignored) {
                return new JSONObject();
            }
        }
        return new JSONObject();
    }

    private JSONArray array(Object value) {
        if (value instanceof JSONArray jsonArray) {
            return JSON.parseArray(jsonArray.toJSONString());
        }
        if (value instanceof List<?> list) {
            return JSON.parseArray(JSON.toJSONString(list));
        }
        if (value instanceof String text && StringUtils.isNotBlank(text)) {
            try {
                return JSON.parseArray(text);
            } catch (RuntimeException ignored) {
                return new JSONArray();
            }
        }
        return new JSONArray();
    }

    private JSONObject deepCopy(JSONObject value) {
        return value == null ? new JSONObject() : JSON.parseObject(
                JSON.toJSONString(value, JSONWriter.Feature.WriteMapNullValue));
    }

    private record DraftOperationResult(String moduleId, JSONObject correctedDraft) {
    }

    private record LockedWorkspace(
            ApplicationDocument document,
            JSONObject workspaceDoc,
            JSONObject workspaceSync) {
    }
}
