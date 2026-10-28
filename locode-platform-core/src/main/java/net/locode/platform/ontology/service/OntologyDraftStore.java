package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.ontology.utils.OntologyDocumentValues;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Map;
import java.util.TreeMap;

/**
 * 本体草稿存储：使用 UUID 文档及 workspace 事务（DOC_TYPE=ontology）。
 * 默认（无名）文档存顶层定义（scope/groups 清单/共享值类型/共享策略/跨组 Link），
 * 分组文档（正文 x-ontology-group=groupId）存该组的 objects/links/actions/policies/lifecycles。
 * 合并读取 = 校验与发布的逻辑定义来源（ADR-6，见 ontology-storage-design.md §2）。
 */
@Service
public class OntologyDraftStore {

    public static final String DOC_TYPE = ApplicationDocument.DOC_TYPE_ONTOLOGY;

    /** 组文档参与合并的数组字段（groups/valueTypes 共享定义只在顶层文档维护） */
    private static final String[] MERGED_ARRAY_FIELDS = {
            "objects", "links", "actions", "policies", "lifecycles", "functions", "projections"
    };

    @Autowired
    private OntologyDocumentStore documentManager;

    public String getDefaultDraftId(String applicationId, String moduleId) {
        ApplicationDocument row = documentManager.find(applicationId, moduleId, DOC_TYPE, null);
        return row == null ? null : row.getDocId();
    }

    /**
     * 读取顶层（默认）草稿文档内容，不存在返回 null
     */
    @Transactional(readOnly = true)
    public JSONObject getDefaultDraft(String applicationId, String moduleId) {
        return documentManager.getDocumentJson(applicationId, moduleId, DOC_TYPE, null);
    }

    /**
     * 合并读取：默认文档为基底，叠加全部组文档的数组字段与 provenance 子图；
     * 模块没有任何 ontology 文档时返回 null
     */
    @Transactional(readOnly = true)
    public JSONObject getMergedDraft(String applicationId, String moduleId) {
        Map<String, JSONObject> documents = getDraftDocuments(applicationId, moduleId);
        if (documents.isEmpty()) {
            return null;
        }
        return mergeDocuments(documents);
    }

    /** Original fragments are needed for source-aware checks before a pure merge. */
    @Transactional(readOnly = true)
    public Map<String, JSONObject> getDraftDocuments(String applicationId, String moduleId) {
        return documentManager.listDocumentJsons(applicationId, moduleId, DOC_TYPE);
    }

    /** Pure merge shared by saved checks and read-only editor overlays. */
    public static JSONObject mergeDocuments(Map<String, JSONObject> documents) {
        JSONObject root = documents.get("");
        JSONObject merged = root == null ? new JSONObject()
                : JSONObject.parseObject(root.toJSONString(JSONWriter.Feature.WriteNulls));
        // Invalid collections are diagnosed at their source. They cannot replace healthy peers.
        for (String field : MERGED_ARRAY_FIELDS) {
            if (merged.containsKey(field) && !(merged.get(field) instanceof JSONArray)) {
                merged.put(field, new JSONArray());
            }
        }
        if (merged.containsKey("provenance") && !(merged.get("provenance") instanceof JSONObject)) {
            merged.put("provenance", new JSONObject());
        }
        if (merged.get("provenance") instanceof JSONObject provenance) {
            provenance.entrySet().removeIf(entry -> !(entry.getValue() instanceof JSONObject));
        }
        for (Map.Entry<String, JSONObject> entry : new TreeMap<>(documents).entrySet()) {
            if (entry.getKey().isEmpty() || entry.getValue() == null) {
                continue;
            }
            mergeGroupDocument(merged, JSONObject.parseObject(entry.getValue().toJSONString(JSONWriter.Feature.WriteNulls)));
        }
        return merged;
    }

    public JSONObject getRevisions(String applicationId, String moduleId) {
        JSONObject revisions = new JSONObject();
        documentManager.listDocumentJsons(applicationId, moduleId, DOC_TYPE).forEach((group, doc) -> {
            JSONObject version = OntologyDocumentValues.object(doc, "version");
            revisions.put(group, version == null ? 0L : version.getLongValue("number"));
        });
        return revisions;
    }

    private static void mergeGroupDocument(JSONObject merged, JSONObject groupDoc) {
        for (String field : MERGED_ARRAY_FIELDS) {
            if (!groupDoc.containsKey(field)) {
                continue;
            }
            Object raw = groupDoc.get(field);
            if (!(raw instanceof JSONArray source)) { continue; }
            JSONArray target = merged.getJSONArray(field);
            if (target == null) {
                target = new JSONArray();
                merged.put(field, target);
            }
            target.addAll(source);
        }
        JSONObject provenance = groupDoc.get("provenance") instanceof JSONObject object ? object : null;
        if (provenance != null && !provenance.isEmpty()) {
            if (merged.containsKey("provenance") && !(merged.get("provenance") instanceof JSONObject)) return;
            JSONObject mergedProvenance = merged.getJSONObject("provenance");
            if (mergedProvenance == null) {
                mergedProvenance = new JSONObject();
                merged.put("provenance", mergedProvenance);
            }
            for (Map.Entry<String, Object> category : provenance.entrySet()) {
                if (!(category.getValue() instanceof JSONObject categoryMap)) {
                    continue;
                }
                if (mergedProvenance.containsKey(category.getKey())
                        && !(mergedProvenance.get(category.getKey()) instanceof JSONObject)) continue;
                JSONObject targetCategory = mergedProvenance.getJSONObject(category.getKey());
                if (targetCategory == null) {
                    targetCategory = new JSONObject();
                    mergedProvenance.put(category.getKey(), targetCategory);
                }
                targetCategory.putAll(categoryMap);
            }
        }
    }

    /**
     * 加锁草稿文档（insert-or-lock-update，事务内使用）；
     * groupId 为空加锁顶层默认文档
     */
    @Transactional(propagation = Propagation.REQUIRED)
    public ApplicationDocument lockDraft(String applicationId, String moduleId, String groupId) {
        return documentManager.lockDocument(applicationId, moduleId, DOC_TYPE, groupId);
    }

    /**
     * 写回草稿内容（须与 lockDraft 同事务）
     */
    @Transactional(propagation = Propagation.REQUIRED)
    public void saveLockedDraft(ApplicationDocument document, JSONObject definition, String userCode) {
        documentManager.updateLockedDocument(document, definition == null ? null : definition.toJSONString(JSONWriter.Feature.WriteMapNullValue),
                userCode, null);
    }
}
