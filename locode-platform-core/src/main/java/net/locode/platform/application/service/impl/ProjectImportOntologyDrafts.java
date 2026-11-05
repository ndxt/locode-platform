package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.ontology.service.OntologyDocumentStore;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** A formal import replaces only its module's editable ontology root and groups, without publishing. */
@Component
public class ProjectImportOntologyDrafts {
    @Autowired private ApplicationDocumentDao documents;
    @Autowired private ApplicationDocumentManager documentManager;
    @Autowired private WorkspaceSyncManager workspace;
    @Autowired private ProjectWriteGateManager gate;

    public List<JSONObject> currentDrafts(String applicationId, String moduleId, boolean currentRead) {
        List<ApplicationDocument> rows = documents.listObjectsBySql("select * from F_APPLICATION_DOCUMENT"
                        + " where APPLICATION_ID=? and MODULE_ID=? and DOC_TYPE=?"
                        + " order by DOC_ID" + (currentRead ? " for update" : ""),
                new Object[]{applicationId, moduleId, ApplicationDocument.DOC_TYPE_ONTOLOGY});
        return rows == null ? List.of() : rows.stream().filter(row -> !Boolean.TRUE.equals(row.isDeleted()))
                .map(ProjectImportNativeKeys::entity).toList();
    }

    public static boolean matches(List<JSONObject> current, JSONObject definition) {
        if (definition == null || current == null || current.size() != 1 || !root(current.get(0))) return false;
        Object content = JSON.parse(current.get(0).getString("docContent"));
        return Arrays.equals(ProjectArchiveSupport.canonicalBytes(content), ProjectArchiveSupport.canonicalBytes(rootContent(definition)));
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public String apply(ApplicationInfo application, String moduleId, JSONObject definition, UserInfo user) {
        String app = application.getApplicationId();
        gate.requireScope(app, ProjectWriteGateManager.WriteMode.VERSION);
        ApplicationDocument workspaceDocument = documentManager.lockDocument(app, null, ApplicationDocument.DOC_TYPE_WORKSPACE, null);
        if (DatabaseOptUtils.getScalarObjectQuery(documents,
                "select MODULE_ID from F_MODULE_INFO where APPLICATION_ID=? and MODULE_ID=? for update", new Object[]{app, moduleId}) == null)
            throw invalid();
        List<JSONObject> current = currentDrafts(app, moduleId, true);
        List<JSONObject> roots = current.stream().filter(ProjectImportOntologyDrafts::root).toList();
        if (roots.size() > 1 || definition == null) throw invalid();
        ApplicationDocument root = roots.isEmpty() ? new ApplicationDocument() : roots.get(0).toJavaObject(ApplicationDocument.class);
        if (roots.isEmpty()) {
            root.setDocId(UuidOpt.getUuidAsString32()); root.setApplicationId(app); root.setModuleId(moduleId);
            root.setDocType(ApplicationDocument.DOC_TYPE_ONTOLOGY); root.setDocName(moduleId + "模型");
        }
        root.setDocContent(rootContent(definition).toJSONString(JSONWriter.Feature.WriteMapNullValue));
        root = documentManager.saveImportedDocument(root, user.getUserCode());

        JSONObject stored = workspaceDocument.getDocContent() == null ? new JSONObject() : JSON.parseObject(workspaceDocument.getDocContent());
        JSONObject tree = stored.getJSONObject("fileTree"), sync = stored.getJSONObject("workspaceSync");
        JSONArray nodes = tree == null || tree.getJSONArray("nodes") == null ? new JSONArray() : tree.getJSONArray("nodes");
        String revision = sync == null ? "0" : sync.getString("revision");
        String nextRevision;
        try { nextRevision = Long.toString(Math.addExact(Long.parseLong(revision), 1)); } catch (RuntimeException error) { throw invalid(); }
        Set<String> groupIds = new HashSet<>();
        for (JSONObject row : current) if (!root.getDocId().equals(row.getString("docId"))) groupIds.add(row.getString("docId"));
        Set<String> registeredGroups = new HashSet<>();
        List<WorkspaceSyncOperation> changes = new ArrayList<>();
        JSONObject rootNode = null;
        for (Object value : nodes) {
            JSONObject node = (JSONObject) value;
            if (!"file".equals(node.getString("type")) || !ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(node.getString("docType"))) continue;
            String remote = node.getString("remoteId");
            if (root.getDocId().equals(remote)) {
                if (rootNode != null) throw invalid();
                rootNode = JSON.parseObject(node.toJSONString(JSONWriter.Feature.WriteMapNullValue));
            } else if (groupIds.contains(remote)) {
                changes.add(operation("delete", node)); registeredGroups.add(remote);
            }
        }
        for (String id : groupIds) if (!registeredGroups.contains(id)) documentManager.deleteDocument(id);
        long now = System.currentTimeMillis();
        if (rootNode == null) rootNode = JSONObject.of("id", root.getDocId(), "type", "file", "name", root.getDocName(),
                "parentId", null, "docType", ApplicationDocument.DOC_TYPE_ONTOLOGY, "remoteId", root.getDocId(), "createdAt", now, "createdBy", user.getUserCode());
        WorkspaceSyncOperation metadata = operation("metadata", rootNode);
        rootNode.put("updatedAt", now); rootNode.put("updatedBy", user.getUserCode()); rootNode.put("contentRevision", nextRevision);
        metadata.setNode(rootNode); changes.add(metadata);
        WorkspaceSyncCommitCommand command = new WorkspaceSyncCommitCommand();
        command.setOperationId(UuidOpt.getUuidAsString32()); command.setTransactionId(command.getOperationId());
        command.setClientId("project-ontology-import"); command.setBaseRevision(revision); command.setExpectedGeneration(gate.scopeGeneration(app));
        command.setOperations(changes);
        workspace.commitArchive(app, command, user);
        return root.getDocId();
    }

    private static WorkspaceSyncOperation operation(String kind, JSONObject node) {
        WorkspaceSyncOperation operation = new WorkspaceSyncOperation();
        operation.setKind(kind); operation.setNodeId(node.getString("id")); operation.setDocType(node.getString("docType"));
        operation.setRemoteId(node.getString("remoteId")); operation.setExpectedNodeRevision(node.getString("nodeRevision"));
        operation.setExpectedContentRevision(node.getString("contentRevision"));
        return operation;
    }

    private static JSONObject rootContent(JSONObject definition) {
        JSONObject content = JSON.parseObject(definition.toJSONString(JSONWriter.Feature.WriteMapNullValue));
        content.put(OntologyDocumentStore.GROUP_KEY, ""); return content;
    }

    private static boolean root(JSONObject row) {
        String text = row.getString("docContent");
        if (text == null || text.isBlank()) return true;
        if (!JSON.isValidObject(text)) return false;
        String group = JSON.parseObject(text).getString(OntologyDocumentStore.GROUP_KEY);
        return group == null || group.isEmpty();
    }

    private static ObjectException invalid() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_apply.domain_invalid"));
    }
}
