package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.application.utils.WorkspaceArchive;
import net.locode.platform.application.utils.WorkspaceArtifactCodec;
import net.locode.platform.application.utils.WorkspaceReferences;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dao.FlowInfoDao;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.*;

/** 版本主入口的工件读写：文件身份、来源映射、目录和草稿一起提交。由调用方管理事务。 */
@Component
public class WorkspaceVersionArtifacts {
    @Autowired private ApplicationDocumentManager documents;
    @Autowired private WorkspaceSyncManager workspaceSync;
    @Autowired private PageDraftDao pages;
    @Autowired private PageDefineDao publishedPages;
    @Autowired private OptApiDraftDao apis;
    @Autowired private OptApiInfoDao publishedApis;
    @Autowired private FlowInfoDao flows;

    public void stampSources(String applicationId, String family, String idField, JSONArray values) {
        JSONObject sources = workspaceSync.getSnapshot(applicationId).getJSONObject("fileTree").getJSONObject("archiveSources");
        JSONObject familySources = sources == null ? null : sources.getJSONObject(family);
        for (int i = 0; i < values.size(); i++) {
            JSONObject item = JSONObject.from(values.get(i));
            values.set(i, item);
            String id = item.getString(idField);
            String source = StringUtils.defaultIfBlank(item.getString("sourceId"), id);
            if (familySources != null) for (String key : familySources.keySet())
                if (id.equals(familySources.getString(key))) source = key;
            item.put("sourceId", source);
        }
    }

    static JSONObject sourceRegistry(ImportPlan plan, String family) {
        JSONObject sources = plan.manifest().getJSONObject("archiveSources");
        JSONObject registry = sources.getJSONObject(family);
        if (registry == null) { registry = new JSONObject(); sources.put(family, registry); }
        return registry;
    }

    public WorkspaceArchive.Prepared export(String applicationId, boolean published) {
        JSONObject manifest = workspaceSync.getSnapshot(applicationId).getJSONObject("fileTree");
        Map<String, JSONObject> objects = new LinkedHashMap<>();
        collect(objects, published ? publishedPages.listPageWithDefByApplicationId(applicationId)
            : pages.listPageWithDefByApplicationId(applicationId), "pageId");
        collect(objects, published ? publishedApis.listApiWithDefByApplicationId(applicationId)
            : apis.listApiWithDefByApplicationId(applicationId), "optApiId");
        Map<String, JSONObject> selectedFlows = new HashMap<>();
        for (Object value : flows.listObjectsByProperties(Map.of("applicationId", applicationId))) {
            JSONObject flow = (JSONObject) JSON.toJSON(value);
            if (deleted(flow)) continue;
            int version = flow.getIntValue("flowVersion");
            if (published ? version <= 0 : version != 0) continue;
            String id = flow.getString("flowCode");
            JSONObject previous = selectedFlows.get(id);
            if (previous == null || version > previous.getIntValue("flowVersion")) selectedFlows.put(id, flow);
        }
        objects.putAll(selectedFlows);
        // 回收站对象不随活动 workspace 导出，即使仍保留已发布版本。
        if (manifest.getJSONArray("tombstones") != null) for (Object value : manifest.getJSONArray("tombstones"))
            objects.remove(((JSONObject) value).getString("remoteId"));
        for (ApplicationDocument document : documents.listApplicationDocumentsWithContent(applicationId)) {
            if (Boolean.TRUE.equals(document.isDeleted()) || ApplicationDocument.isSingletonDocType(document.getDocType())) continue;
            objects.put(document.getDocId(), (JSONObject) JSON.toJSON(document));
        }
        Map<String, JSONObject> nodes = new HashMap<>();
        Map<String, String> exclusions = new HashMap<>();
        for (Object value : manifest.getJSONArray("nodes")) {
            JSONObject node = (JSONObject) value;
            if (!"file".equals(node.getString("type"))) continue;
            String id = node.getString("remoteId");
            nodes.put(id, node);
            if (published && !objects.containsKey(id)) exclusions.put(id, "尚未发布");
        }
        List<WorkspaceArchive.Artifact> artifacts = new ArrayList<>();
        JSONObject sources = manifest.getJSONObject("archiveSources");
        for (Map.Entry<String, JSONObject> item : objects.entrySet()) {
            JSONObject node = nodes.get(item.getKey());
            if (node == null) throw invalid("对象缺少 workspace 节点，请先修复数据：" + item.getKey());
            String type = node.getString("fileType");
            JSONObject object = item.getValue();
            String sourceId = StringUtils.defaultIfBlank(object.getString("sourceId"), item.getKey());
            JSONObject familySources = sources == null ? null : sources.getJSONObject(WorkspaceReferences.family(type));
            if (familySources != null) {
                for (String key : familySources.keySet()) if (item.getKey().equals(familySources.getString(key))) sourceId = key;
            }
            object.put("sourceId", sourceId);
            artifacts.add(WorkspaceArtifactCodec.encode(type, object));
        }
        return WorkspaceArchive.prepare(applicationId, manifest, artifacts, exclusions, published);
    }

    private static void collect(Map<String, JSONObject> target, List<?> values, String idField) {
        for (Object value : values) {
            JSONObject object = (JSONObject) JSON.toJSON(value);
            if (!deleted(object)) target.put(object.getString(idField), object);
        }
    }

    private static boolean deleted(JSONObject value) {
        return Boolean.TRUE.equals(value.get("deleted")) || "T".equals(value.get("deleted"));
    }

    public record ImportPlan(String applicationId, String revision, JSONObject manifest,
            Map<String, Map<String, String>> mappings, List<WorkspaceSyncOperation> operations) { }

    /** 在任何工件写入前分配所有 ID。目录来源按来源应用区分，业务对象沿用 sourceId。 */
    public ImportPlan plan(String applicationId, WorkspaceArchive.Prepared archive) {
        documents.lockDocument(applicationId, null, ApplicationDocument.DOC_TYPE_WORKSPACE, null);
        JSONObject snapshot = workspaceSync.getSnapshot(applicationId);
        JSONObject manifest = JSON.parseObject(snapshot.getJSONObject("fileTree").toJSONString());
        JSONObject sources = manifest.getJSONObject("archiveSources");
        if (sources == null) { sources = new JSONObject(); manifest.put("archiveSources", sources); }
        String sourceApp = archive.index().getString("sourceApplicationId");
        Map<String, Map<String, String>> mappings = new HashMap<>();
        mappings.put("application", Map.of(sourceApp, applicationId));
        Map<String, String> nodeIds = new HashMap<>();
        Map<String, JSONObject> entries = new HashMap<>();
        for (Object value : archive.index().getJSONArray("artifacts")) {
            JSONObject entry = (JSONObject) value;
            String remoteId = entry.getString("remoteId");
            String family = WorkspaceReferences.family(entry.getString("fileType"));
            String sourceId = StringUtils.defaultIfBlank(entry.getJSONObject("metadata").getString("sourceId"), remoteId);
            JSONObject familySources = sources.getJSONObject(family);
            if (familySources == null) { familySources = new JSONObject(); sources.put(family, familySources); }
            String target = applicationId.equals(sourceApp) ? remoteId : familySources.getString(sourceId);
            if (StringUtils.isBlank(target)) target = findSource(applicationId, family, sourceId);
            if (StringUtils.isBlank(target)) target = "document".equals(family)
                ? UUID.randomUUID().toString().replace("-", "") : UuidOpt.getUuidAsString22();
            assertTarget(applicationId, family, target);
            if (mappings.computeIfAbsent(family, ignored -> new HashMap<>()).containsValue(target))
                throw invalid("导入包存在重复来源身份：" + sourceId);
            mappings.get(family).put(remoteId, target);
            familySources.put(sourceId, target);
            String nodeId = applicationId.equals(sourceApp) ? entry.getString("nodeId") : target;
            for (Object current : manifest.getJSONArray("nodes")) {
                JSONObject node = (JSONObject) current;
                if (target.equals(node.getString("remoteId"))) nodeId = node.getString("id");
            }
            for (Object current : manifest.getJSONArray("tombstones")) {
                JSONObject node = (JSONObject) current;
                if (target.equals(node.getString("remoteId"))) throw invalid("来源对象已在回收站，请先恢复或明确删除：" + sourceId);
            }
            nodeIds.put(entry.getString("nodeId"), nodeId);
            entries.put(entry.getString("nodeId"), entry);
        }
        JSONObject directories = sources.getJSONObject("directories");
        if (directories == null) { directories = new JSONObject(); sources.put("directories", directories); }
        for (Object value : archive.workspace().getJSONArray("nodes")) {
            JSONObject node = (JSONObject) value;
            if (!"directory".equals(node.getString("type"))) continue;
            String key = sourceApp + ":" + node.getString("id");
            String target = applicationId.equals(sourceApp) ? node.getString("id") : directories.getString(key);
            if (StringUtils.isBlank(target)) target = UuidOpt.getUuidAsString22();
            directories.put(key, target);
            nodeIds.put(node.getString("id"), target);
        }
        Map<String, String> fileIds = new HashMap<>();
        for (String family : List.of("page", "api", "flow", "document")) fileIds.putAll(mappings.getOrDefault(family, Map.of()));
        fileIds.putAll(nodeIds);
        mappings.put("file", fileIds);
        JSONArray mergedNodes = manifest.getJSONArray("nodes");
        Set<String> targetIds = new HashSet<>(nodeIds.values());
        mergedNodes.removeIf(value -> targetIds.contains(((JSONObject) value).getString("id")));
        List<WorkspaceSyncOperation> operations = new ArrayList<>();
        for (Object value : archive.workspace().getJSONArray("nodes")) {
            JSONObject node = JSON.parseObject(((JSONObject) value).toJSONString());
            String oldNodeId = node.getString("id");
            String targetId = nodeIds.get(oldNodeId);
            node.put("id", targetId);
            node.put("parentId", nodeIds.get(node.getString("parentId")));
            JSONObject entry = entries.get(oldNodeId);
            if (entry != null) {
                String remoteId = mappings.get(WorkspaceReferences.family(entry.getString("fileType"))).get(entry.getString("remoteId"));
                node.put("remoteId", remoteId);
                WorkspaceSyncOperation operation = new WorkspaceSyncOperation();
                operation.setKind("upsert"); operation.setNodeId(targetId); operation.setRemoteId(remoteId);
                operation.setFileType(entry.getString("fileType")); operation.setNode(node);
                operation.setDraft(WorkspaceArtifactCodec.decode(entry, archive.contents().get(entry.getString("path"))));
                operations.add(operation);
            }
            mergedNodes.add(node);
        }
        return new ImportPlan(applicationId, snapshot.getString("revision"), manifest, mappings, operations);
    }

    private String findSource(String applicationId, String family, String sourceId) {
        return switch (family) {
            case "page" -> pages.findPageBySourceId(applicationId, sourceId);
            case "api" -> apis.findApiBySourceId(applicationId, sourceId);
            case "flow" -> flows.findFlowBySourceId(applicationId, sourceId);
            default -> null;
        };
    }

    private void assertTarget(String applicationId, String family, String id) {
        Object target = switch (family) {
            case "page" -> pages.getObjectById(id);
            case "api" -> apis.getObjectById(id);
            case "flow" -> flows.getObjectByProperties(Map.of("flowCode", id, "flowVersion", 0));
            default -> documents.getDocumentById(id);
        };
        if (target == null && "page".equals(family)) target = publishedPages.getObjectById(id);
        if (target == null && "api".equals(family)) target = publishedApis.getObjectById(id);
        if (target == null) return;
        JSONObject object = (JSONObject) JSON.toJSON(target);
        if (!applicationId.equals(object.getString("applicationId")) || deleted(object))
            throw invalid("导入目标属于其他应用或已被回收：" + id);
    }

    public void commit(ImportPlan plan, String userCode, boolean publish) {
        List<WorkspaceSyncOperation> operations = new ArrayList<>();
        WorkspaceSyncOperation replacement = new WorkspaceSyncOperation();
        replacement.setKind("replaceManifest"); replacement.setNodeId("*"); replacement.setManifest(plan.manifest());
        operations.add(replacement);
        for (WorkspaceSyncOperation operation : plan.operations()) {
            JSONObject draft = (JSONObject) WorkspaceReferences.rewrite(operation.getDraft(), plan.mappings());
            if (draft.get("docContent") instanceof String content && !"md".equals(operation.getFileType()) && JSON.isValid(content))
                draft.put("docContent", JSON.toJSONString(WorkspaceReferences.rewrite(JSON.parse(content), plan.mappings())));
            JSONObject definition = draft.getJSONObject("pageDefinition");
            if (definition != null && definition.containsKey("id")) definition.put("id", operation.getRemoteId());
            JSONObject schemaProps = draft.getJSONObject("schemaProps");
            if (schemaProps != null && schemaProps.getJSONObject("gatewayEditorDocument") != null)
                schemaProps.getJSONObject("gatewayEditorDocument").put("id", operation.getRemoteId());
            draft.put("applicationId", plan.applicationId());
            operation.setDraft(draft);
            operation.setPublish(publish && !"document".equals(WorkspaceReferences.family(operation.getFileType())));
            operations.add(operation);
        }
        WorkspaceSyncCommitCommand command = new WorkspaceSyncCommitCommand();
        command.setOperationId(UuidOpt.getUuidAsString22()); command.setTransactionId(UuidOpt.getUuidAsString22());
        command.setClientId("offline-import"); command.setBaseRevision(plan.revision()); command.setOperations(operations);
        UserInfo user = new UserInfo(); user.setUserCode(userCode);
        workspaceSync.commitArchive(plan.applicationId(), command, user);
    }

    private static ObjectException invalid(String message) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, message);
    }
}
