package net.locode.platform.ontology.binding;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.utils.TableDesignJsonUtils;
import net.locode.platform.ontology.service.OntologyDraftStore;
import net.locode.platform.ontology.utils.RequirementSectionHash;
import net.locode.platform.ontology.validation.OntologyDiagnostic;
import net.locode.platform.resource.dao.MetaColumnDao;
import net.locode.platform.resource.dao.MetaRelationDao;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 漂移检测（ONT-M2-006）：读取模块合并草稿，逐项核对来源工件的当前状态，
 * 产出 stale/broken 诊断（ONT-BIND/ONT-REF 族）。只诊断不修改本体（ADR-3/ADR-9：
 * 提示级，可忽略可关闭，不影响既有工件路径）。
 * 执行时机：草稿读取/发布前/定时任务（定时任务接入随 M7 灰度）。
 */
@Service
public class OntologyDriftDetector {

    @Autowired
    private OntologyDraftStore draftStore;

    @Autowired
    private ApplicationDocumentManager documentManager;

    @Autowired
    private MetaTableDao metaTableDao;

    @Autowired
    private MetaColumnDao metaColumnDao;

    @Autowired
    private MetaRelationDao metaRelationDao;

    @Autowired
    private DdeOntologyBindingAdapter ddeAdapter;

    @Autowired
    private WorkflowOntologyBindingAdapter workflowAdapter;

    /**
     * 检测模块本体草稿的来源漂移，返回诊断列表（无草稿返回空列表）
     */
    @Transactional(readOnly = true)
    public List<OntologyDiagnostic> detect(String applicationId, String moduleId) {
        var app = access.requireModule(applicationId, moduleId);
        Map<String, JSONObject> documents = draftStore.getDraftDocuments(applicationId, moduleId);
        if (documents.isEmpty()) { return new ArrayList<>(); }
        List<OntologyDiagnostic> structural = new net.locode.platform.ontology.validation.DefinitionSchemaValidator()
                .validateSources(documents);
        if (structural.stream().anyMatch(d -> OntologyDiagnostic.SEVERITY_ERROR.equals(d.getSeverity()))) {
            return structural;
        }
        for (JSONObject source : documents.values()) {
            if (source.get("scope") instanceof JSONObject) { access.requireScope(source, app, moduleId); }
        }
        JSONObject draft = OntologyDraftStore.mergeDocuments(documents);
        List<OntologyDiagnostic> scopeDiagnostics = sourceScope.validate(draft);
        List<OntologyDiagnostic> diagnostics = new ArrayList<>(structural);
        diagnostics.addAll(scopeDiagnostics);
        if (!scopeDiagnostics.isEmpty()) { return diagnostics; }
        JSONObject readable = new net.locode.platform.ontology.validation.DefinitionSchemaValidator()
                .readableDefinition(draft);
        diagnostics.addAll(detectSnapshot(applicationId, moduleId, readable));
        return diagnostics;
    }

    @Autowired
    private net.locode.platform.ontology.service.OntologyAccess access;
    @Autowired
    private net.locode.platform.ontology.validation.OntologySourceScope sourceScope;

    /** Validate exactly the snapshot held by the publishing transaction. */
    public List<OntologyDiagnostic> detectSnapshot(String applicationId, String moduleId, JSONObject draft) {
        List<OntologyDiagnostic> diagnostics = new ArrayList<>();
        if (draft == null) {
            return diagnostics;
        }
        detectTableBindings(draft, diagnostics,
                readTableSnapshots(applicationId, moduleId));
        detectLinkBindings(draft, diagnostics);
        detectImplementationStaleness(draft, diagnostics);
        detectWorkflowStaleness(draft, diagnostics);
        detectRequirementDrift(draft, diagnostics);
        return diagnostics;
    }

    /**
     * 表与列绑定：表/列已删除 → broken（ONT-REF-201）；列类型变化 → stale（ONT-BIND-110）
     */
    private void detectTableBindings(JSONObject draft, List<OntologyDiagnostic> diagnostics,
                                     Map<String, TableDesignJsonUtils.TableSnapshot> snapshots) {
        JSONArray objects = draft.getJSONArray("objects");
        if (objects == null) {
            return;
        }
        for (int i = 0; i < objects.size(); i++) {
            JSONObject object = objects.getJSONObject(i);
            String objectId = object.getString("id");
            JSONObject key = object.getJSONObject("key");
            JSONObject keySource = key == null ? null : key.getJSONObject("source");
            if (keySource == null || !"table".equals(keySource.getString("kind"))) {
                continue;
            }
            String tableId = keySource.getString("tableId");
            String path = "objects." + objectId;
            if (StringUtils.isBlank(tableId)) {
                continue;
            }
            MetaTable table = metaTableDao.getObjectById(tableId);
            TableDesignJsonUtils.TableSnapshot snapshot = snapshots.get(tableId);
            if (table == null && snapshot == null) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                        "ONT-REF-201", path + ".key.source",
                        "引用的 表 " + tableId + " 已删除（broken）", "OntologyDriftDetector")
                        .addRelated("table", tableId));
                continue;
            }
            if (table == null && !StringUtils.equals(
                    keySource.getString("version"), snapshot.tableHash())) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                        "ONT-BIND-110", path + ".key.source",
                        "来源表设计快照已变化（stale）", "OntologyDriftDetector")
                        .addRelated("table", tableId)
                        .addSuggestion("接受当前表结构快照", "sync-binding-hash", null));
            }
            JSONArray properties = object.getJSONArray("properties");
            if (properties == null) {
                continue;
            }
            for (int j = 0; j < properties.size(); j++) {
                JSONObject property = properties.getJSONObject(j);
                JSONObject source = property.getJSONObject("source");
                if (source == null || !"column".equals(source.getString("kind"))
                        || !StringUtils.equals(tableId, source.getString("tableId"))) {
                    continue;
                }
                String columnName = source.getString("column");
                String propPath = path + ".properties." + property.getString("id") + ".source";
                if (table == null) {
                    String currentHash = snapshot.columnHashes().get(columnName);
                    if (currentHash == null) {
                        diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                                "ONT-REF-201", propPath,
                                "引用的 列 " + tableId + "." + columnName + " 已删除（broken）",
                                "OntologyDriftDetector")
                                .addRelated("table", tableId));
                    } else if (!StringUtils.equals(source.getString("version"), currentHash)) {
                        diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                                "ONT-BIND-110", propPath,
                                "来源 " + tableId + "." + columnName
                                        + " 设计快照已变化（stale）",
                                "OntologyDriftDetector")
                                .addRelated("table", tableId)
                                .addSuggestion("接受当前类型快照", "sync-binding-hash", null));
                    }
                    continue;
                }
                MetaColumn column = metaColumnDao.getMetaColumnById(tableId, columnName);
                if (column == null) {
                    diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                            "ONT-REF-201", propPath,
                            "引用的 列 " + tableId + "." + columnName + " 已删除（broken）",
                            "OntologyDriftDetector")
                            .addRelated("table", tableId));
                    continue;
                }
                // 列类型漂移：本体属性类型与当前列归一类型不一致（提示级）
                String currentType = MetaTableOntologyBindingAdapter.mapToOntologyType(column);
                String boundType = property.getString("type");
                if (StringUtils.isNotBlank(boundType) && !StringUtils.equals(boundType, currentType)) {
                    diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                            "ONT-BIND-110", propPath,
                            "来源 " + tableId + "." + columnName + " 类型已变更（"
                                    + boundType + " → " + currentType + "，stale）",
                            "OntologyDriftDetector")
                            .addRelated("table", tableId)
                            .addSuggestion("接受当前类型快照", "sync-binding-hash", null));
                }
            }
        }
    }

    private Map<String, TableDesignJsonUtils.TableSnapshot> readTableSnapshots(
            String applicationId, String moduleId) {
        Map<String, TableDesignJsonUtils.TableSnapshot> snapshots = new HashMap<>();
        Map<String, JSONObject> designs = documentManager.listDocumentJsons(
                applicationId, moduleId, ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
        for (JSONObject design : designs.values()) {
            snapshots.putAll(TableDesignJsonUtils.extraUnifiedTableSnapshots(design));
        }
        return snapshots;
    }

    /**
     * 关系绑定：MetaRelation 已删除 → broken
     */
    private void detectLinkBindings(JSONObject draft, List<OntologyDiagnostic> diagnostics) {
        JSONArray links = draft.getJSONArray("links");
        if (links == null) {
            return;
        }
        for (int i = 0; i < links.size(); i++) {
            JSONObject link = links.getJSONObject(i);
            JSONObject source = link.getJSONObject("source");
            if (source == null || !"relation".equals(source.getString("kind"))) {
                continue;
            }
            String relationId = source.getString("relationId");
            if (StringUtils.isBlank(relationId)) {
                continue;
            }
            if (metaRelationDao.getObjectById(relationId) == null) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                        "ONT-REF-201", "links." + link.getString("id") + ".source",
                        "引用的 关系 " + relationId + " 已删除（broken）", "OntologyDriftDetector")
                        .addRelated("relation", relationId));
            }
        }
    }

    /**
     * 动作实现版本漂移：绑定的 API 发布后版本变化（publishTime 与绑定 version 不一致）→ stale
     */
    private void detectImplementationStaleness(JSONObject draft, List<OntologyDiagnostic> diagnostics) {
        JSONArray actions = draft.getJSONArray("actions");
        if (actions == null) {
            return;
        }
        for (int i = 0; i < actions.size(); i++) {
            JSONObject action = actions.getJSONObject(i);
            JSONObject implementation = action.getJSONObject("implementation");
            if (implementation == null || !"dde-api".equals(implementation.getString("kind"))) {
                continue;
            }
            String optApiId = implementation.getString("optApiId");
            String boundVersion = implementation.getString("version");
            if (StringUtils.isBlank(optApiId) || StringUtils.isBlank(boundVersion)) {
                continue;
            }
            String currentPublishTime = ddeAdapter.getApiPublishTimeText(optApiId);
            if (currentPublishTime != null && !StringUtils.equals(boundVersion, currentPublishTime)) {
                diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                        "ONT-BIND-111", "actions." + action.getString("id") + ".implementation",
                        "来源 DDE API " + optApiId + " 内容 hash 与绑定不一致（"
                                + boundVersion + " → " + currentPublishTime + "，stale）",
                        "OntologyDriftDetector")
                        .addRelated("dde-api", optApiId)
                        .addSuggestion("接受新依赖版本", "accept-dependency-version", null));
            }
        }
    }

    /**
     * 流程版本漂移：动作绑定或生命周期来源固定的 flowVersion 与当前最新正式版本不一致 → stale
     */
    private void detectWorkflowStaleness(JSONObject draft, List<OntologyDiagnostic> diagnostics) {
        JSONArray actions = draft.getJSONArray("actions");
        if (actions != null) {
            for (int i = 0; i < actions.size(); i++) {
                JSONObject action = actions.getJSONObject(i);
                JSONObject implementation = action.getJSONObject("implementation");
                if (implementation == null
                        || !"workflow".equals(implementation.getString("kind"))) {
                    continue;
                }
                addWorkflowDrift(diagnostics, "actions." + action.getString("id")
                                + ".implementation", implementation);
            }
        }
        JSONArray lifecycles = draft.getJSONArray("lifecycles");
        if (lifecycles != null) {
            for (int i = 0; i < lifecycles.size(); i++) {
                JSONObject lifecycle = lifecycles.getJSONObject(i);
                JSONObject source = lifecycle.getJSONObject("source");
                if (source != null && "workflow".equals(source.getString("kind"))) {
                    addWorkflowDrift(diagnostics, "lifecycles." + lifecycle.getString("id")
                            + ".source", source);
                }
            }
        }
    }

    private void addWorkflowDrift(List<OntologyDiagnostic> diagnostics, String path,
                                  JSONObject source) {
        String flowCode = source.getString("flowCode");
        String boundVersion = source.getString("version");
        if (StringUtils.isAnyBlank(flowCode, boundVersion)) {
            return;
        }
        String currentVersion = workflowAdapter.getLatestVersionText(flowCode);
        if (currentVersion != null && !StringUtils.equals(boundVersion, currentVersion)) {
            diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                    "ONT-BIND-111", path,
                    "来源工作流 " + flowCode + " 版本已变化（"
                            + boundVersion + " → " + currentVersion + "，stale）",
                    "OntologyDriftDetector")
                    .addRelated("workflow", flowCode)
                    .addSuggestion("接受当前流程版本", "accept-dependency-version", null));
        }
    }

    /**
     * 需求章节漂移：requirementRef hash 对比（提示级，ONT-BIND-120/121）
     */
    private void detectRequirementDrift(JSONObject draft, List<OntologyDiagnostic> diagnostics) {
        JSONObject provenance = draft.getJSONObject("provenance");
        if (provenance == null) {
            return;
        }
        for (String category : new String[]{"objects", "properties", "links", "actions", "lifecycles"}) {
            JSONObject categoryMap = provenance.getJSONObject(category);
            if (categoryMap == null) {
                continue;
            }
            for (String elementId : categoryMap.keySet()) {
                JSONObject entry = categoryMap.getJSONObject(elementId);
                if (entry == null) {
                    continue;
                }
                JSONObject requirementRef = entry.getJSONObject("requirementRef");
                if (requirementRef == null || StringUtils.isBlank(requirementRef.getString("docId"))) {
                    continue;
                }
                String docId = requirementRef.getString("docId");
                String sectionId = requirementRef.getString("sectionId");
                String boundHash = requirementRef.getString("hash");
                String path = "provenance." + category + "." + elementId + ".requirementRef";
                String markdown = documentManager.getDocumentContent(docId);
                String currentHash = markdown == null
                        ? null : RequirementSectionHash.hashSection(markdown, sectionId);
                if (currentHash == null) {
                    diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                            "ONT-BIND-121", path,
                            "需求引用 " + sectionId + " 匹配失败（锚点与标题均失效），请重新绑定",
                            "OntologyDriftDetector"));
                } else if (StringUtils.isNotBlank(boundHash)
                        && !StringUtils.equals(boundHash, currentHash)) {
                    diagnostics.add(new OntologyDiagnostic(OntologyDiagnostic.SEVERITY_WARNING,
                            "ONT-BIND-120", path,
                            "需求段落 " + sectionId + " 内容已变化，请复核", "OntologyDriftDetector")
                            .addSuggestion("接受需求段落当前 hash", "sync-requirement-hash", null));
                }
            }
        }
    }
}
