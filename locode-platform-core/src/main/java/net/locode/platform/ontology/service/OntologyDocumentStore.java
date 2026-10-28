package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.QueryUtils;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/** 本体的语义分组独立于文件名称；领域写入与 workspace 修订使用同一事务。 */
@Service
@Transactional
public class OntologyDocumentStore {
    public static final String GROUP_KEY = "x-ontology-group";
    @Autowired private ApplicationDocumentDao documents;
    @Autowired private ObjectProvider<WorkspaceSyncManager> workspace;
    @Autowired private ProjectWriteGateManager projectWriteGate;

    private static final String SCOPE_SQL = " from F_APPLICATION_DOCUMENT where APPLICATION_ID = ?"
        + " and MODULE_ID = ? and DOC_TYPE = ? and IS_DELETED = 'F'";

    public int countDocuments(String app, String module, String type) {
        return ((Number) DatabaseOptUtils.getScalarObjectQuery(documents, "select count(*)" + SCOPE_SQL,
            new Object[]{app, module, type})).intValue();
    }

    public List<ApplicationDocument> listDocumentPage(String app, String module, String type, int offset, int limit) {
        String sql = QueryUtils.buildLimitQuerySQL("select *" + SCOPE_SQL + " order by DOC_NAME, DOC_ID",
            offset, limit, false, documents.getDBtype());
        return documents.listObjectsBySql(sql, new Object[]{app, module, type});
    }

    public List<ApplicationDocument> scopedDocuments(String app, String module, String type) {
        return documents.listObjectsBySql("select *" + SCOPE_SQL, new Object[]{app, module, type});
    }

    public String key(ApplicationDocument row) {
        JSONObject content = StringUtils.isBlank(row.getDocContent()) ? new JSONObject() : JSONObject.parseObject(row.getDocContent());
        return ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(row.getDocType())
            ? content.getString(GROUP_KEY) == null ? "" : content.getString(GROUP_KEY)
            : content.getString("candidateId");
    }

    @Transactional(readOnly = true)
    public ApplicationDocument find(String app, String module, String type, String key) {
        List<ApplicationDocument> matches = scopedDocuments(app, module, type).stream()
            .filter(row -> StringUtils.equals(StringUtils.defaultString(key), StringUtils.defaultString(key(row)))).toList();
        if (matches.size() > 1) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "本体分组身份重复，请修复数据");
        return matches.isEmpty() ? null : matches.get(0);
    }

    @Transactional(readOnly = true)
    public JSONObject getDocumentJson(String app, String module, String type, String key) {
        ApplicationDocument row = find(app, module, type, key);
        return row == null || StringUtils.isBlank(row.getDocContent()) ? null : JSONObject.parseObject(row.getDocContent());
    }

    @Transactional(readOnly = true)
    public Map<String, JSONObject> listDocumentJsons(String app, String module, String type) {
        Map<String, JSONObject> result = new LinkedHashMap<>();
        for (ApplicationDocument row : scopedDocuments(app, module, type)) {
            if (StringUtils.isBlank(row.getDocContent())) continue;
            if (result.put(key(row), JSONObject.parseObject(row.getDocContent())) != null)
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "本体分组身份重复，请修复数据");
        }
        return result;
    }

    public ApplicationDocument lockDocument(String app, String module, String type, String key) {
        // 锁顺序与普通 workspace 写入一致：先目录，再本体权限作用域。
        workspace.getObject().getSnapshot(app);
        documents.getDocumentForUpdate(ApplicationDocument.buildSingletonDocId(app, ApplicationDocument.DOC_TYPE_WORKSPACE));
        DatabaseOptUtils.getScalarObjectQuery(documents,
            "select MODULE_ID from F_MODULE_INFO where MODULE_ID = ? for update", new Object[]{module});
        ApplicationDocument row = find(app, module, type, key);
        if (row != null) return documents.getDocumentForUpdate(row.getDocId());
        row = new ApplicationDocument();
        row.setDocId(UuidOpt.getUuidAsString22());
        row.setApplicationId(app);
        row.setModuleId(module);
        row.setDocType(type);
        row.setDocName(StringUtils.isBlank(key) ? module + "模型" : key);
        JSONObject content = new JSONObject();
        content.put(ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(type) ? GROUP_KEY : "candidateId", StringUtils.defaultString(key));
        row.setDocContent(content.toJSONString());
        return row;
    }

    public void updateLockedDocument(ApplicationDocument row, String content, String user, Date time) {
        String expectedGeneration = projectWriteGate.scopeGeneration(row.getApplicationId());
        Date now = time == null ? new Date() : time;
        String identity = key(row);
        JSONObject value = JSONObject.parseObject(content);
        if (ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(row.getDocType())) value.put(GROUP_KEY, identity);
        row.setDocContent(value.toJSONString(JSONWriter.Feature.WriteMapNullValue));
        row.setLastUpdator(user);
        row.setLastUpdateTime(now);
        boolean creating = documents.getDocumentById(row.getDocId()) == null;
        if (creating) {
            row.setCreator(user);
            row.setCreateTime(now);
            documents.saveDocument(row);
        } else {
            if (Boolean.TRUE.equals(row.isDeleted())) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "请先恢复模型文件");
            documents.updateDocumentContent(row);
        }
        JSONObject snapshot = workspace.getObject().getSnapshot(row.getApplicationId());
        JSONObject manifest = snapshot.getJSONObject("fileTree");
        JSONArray nodes = manifest.getJSONArray("nodes");
        JSONObject node = null;
        for (Object item : nodes) {
            JSONObject candidate = (JSONObject) item;
            if (row.getDocId().equals(candidate.getString("remoteId"))) { node = candidate; break; }
        }
        if (node == null) {
            if (!creating) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "模型缺少 workspace 登记，请先执行数据迁移");
            // 自动生成明确选择根目录；文件面板创建由其 parentId 决定目录。
            node = JSONObject.of("id", row.getDocId(), "remoteId", row.getDocId(), "type", "file",
                "fileType", ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(row.getDocType()) ? "ontology" : "document",
                "docType", row.getDocType(), "name", row.getDocName(), "parentId", null, "createdAt", now.getTime());
        }
        node.put("updatedAt", Math.max(now.getTime(), node.getLongValue("updatedAt") + 1));
        WorkspaceSyncOperation operation = new WorkspaceSyncOperation();
        operation.setKind("metadata");
        operation.setNodeId(node.getString("id"));
        operation.setRemoteId(row.getDocId());
        operation.setFileType(node.getString("fileType"));
        operation.setNode(node);
        WorkspaceSyncCommitCommand command = new WorkspaceSyncCommitCommand();
        command.setOperationId(UUID.randomUUID().toString());
        command.setTransactionId(command.getOperationId());
        command.setClientId("ontology");
        command.setBaseRevision(snapshot.getString("revision"));
        command.setExpectedGeneration(expectedGeneration);
        command.setOperations(List.of(operation));
        UserInfo current = new UserInfo();
        current.setUserCode(user);
        workspace.getObject().commit(row.getApplicationId(), command, current);
    }
}
