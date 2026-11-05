package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ArtifactModuleResolver;
import net.locode.platform.application.service.ProjectImportApplyManager.Decision;
import net.locode.platform.application.service.ProjectImportReferenceManager.ConvertedDefinition;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.dde.dao.OptDataScopeDao;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptDataScope;
import net.locode.platform.dde.po.RolePower;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.dde.utils.ApiDescription;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.ontology.po.OntologyDefine;
import net.locode.platform.ontology.po.OntologyDependency;
import net.locode.platform.ontology.utils.OntologyIdentity;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.resource.dao.*;
import net.locode.platform.resource.po.*;
import net.locode.platform.resource.service.DictionaryManager;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.utils.TenantBuiltinCatalogs;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.po.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.Date;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/** 已证明typed定义的导入写入器；正式本体按冻结版本直接落库，不访问业务库或调用发布。 */
@Component
public class ProjectImportDraftWriter {
    @Autowired private ModuleInfoDao modules;
    @Autowired private PageDefineManager pages;
    @Autowired private OptApiInfoManager apis;
    @Autowired private FlowInfoDao flows;
    @Autowired private ApplicationDocumentManager documents;
    @Autowired private ArtifactModuleResolver moduleResolver;
    @Autowired private RoleInfoDao roles;
    @Autowired private RolePowerDao powers;
    @Autowired private OptDataScopeDao scopes;
    @Autowired private FlowRoleDefineDao flowRoles;
    @Autowired private FlowOrganizeDefineDao flowOrganizes;
    @Autowired private FlowStageDefineDao flowStages;
    @Autowired private FlowVariableDefineDao flowVariables;
    @Autowired private I18nMessageDao messages;
    @Autowired private TableStructDao tables;
    @Autowired private MetaTableDao formalTables;
    @Autowired private ApplicationResourcesManager resourcePermissions;
    @Autowired private ProjectImportNativeTargetLoader targets;
    @Autowired private ProjectWriteGateManager gate;
    @Autowired private DataCatalogDao catalogs;
    @Autowired private DataDictionaryDao dictionaries;
    @Autowired private DataCheckRuleDao rules;
    @Autowired private RoleFormulaDao formulas;
    @Autowired private DictionaryManager dictionaryManager;
    @Autowired private OntologyDefineDao ontologies;
    @Autowired private OntologyDependencyDao ontologyDependencies;
    @Autowired private ProjectImportOntologyDrafts ontologyDrafts;

    /** A design stage may create only its owned module skeleton; runtime references are finalized by content import. */
    public void prepareModule(ApplicationInfo application, JSONObject sourceBody, net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey target,
                              String targetParentId, UserInfo user) {
        if (application == null || sourceBody == null || target == null || !"module".equals(target.kind()) || user == null) throw invalid();
        gate.requireScope(application.getApplicationId(), ProjectWriteGateManager.WriteMode.CONTENT);
        String id = target.key().getString("moduleId"), type = sourceBody.getString("moduleType");
        if (type == null) throw invalid();
        ModuleInfo actual = modules.getObjectById(id);
        if (actual != null) {
            if (!application.getApplicationId().equals(actual.getApplicationId()) || !type.equals(actual.getModuleType())) throw invalid();
            return;
        }
        if (!List.of("O", "A").contains(type)) throw invalid();
        if (targetParentId != null && !targetParentId.equals(application.getApplicationId())) {
            ModuleInfo parent = modules.getObjectById(targetParentId);
            if (parent == null || !application.getApplicationId().equals(parent.getApplicationId())) throw invalid();
        }
        JSONObject body = JSON.parseObject(sourceBody.toJSONString()); body.put("moduleId", id);
        body.put("applicationId", application.getApplicationId()); body.put("preModuleId", targetParentId);
        body.put("sourceId", sourceBody.getString("sourceId") == null ? sourceBody.getString("moduleId") : sourceBody.getString("sourceId"));
        body.put("pageCode", null); body.put("moduleConfig", null);
        save(modules, ModuleInfo.class, body, id, Decision.CREATE, user, new Date());
    }

    public void prepareDocument(ApplicationInfo application, JSONObject newBody, UserInfo user) {
        if (application == null || newBody == null || user == null || !ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(newBody.getString("docType"))) throw invalid();
        gate.requireScope(application.getApplicationId(), ProjectWriteGateManager.WriteMode.CONTENT);
        ApplicationDocument document = newBody.toJavaObject(ApplicationDocument.class);
        if (!application.getApplicationId().equals(document.getApplicationId())) throw invalid();
        ApplicationDocument actual = documents.getDocumentById(document.getDocId());
        if (actual != null && (!application.getApplicationId().equals(actual.getApplicationId()) || !document.getDocType().equals(actual.getDocType()))) throw invalid();
        if (actual != null && Boolean.TRUE.equals(actual.isDeleted())) documents.restoreDocument(document.getDocId());
        documents.savePreparedDesignDocument(document, user.getUserCode());
    }

    /** 在首个普通读取之前锁住本次实际写入的全局表草稿，随后proof与写入读取同一稳定目标。 */
    public void lockTableTargets(String applicationId, List<String> tableIds) {
        gate.requireScope(applicationId, ProjectWriteGateManager.WriteMode.VERSION);
        if (tableIds == null || tableIds.stream().anyMatch(value -> value == null || value.isBlank())) throw invalid();
        if (tableIds.isEmpty()) return;
        tableIds.stream().distinct().sorted().forEach(tables::lockById);
    }

    /** 领域正文已由严格路径转换；正式本体保留原版本，其余工件沿既有草稿规则写入。 */
    public void write(ApplicationInfo application, ConvertedDefinition definition, Decision decision, String expectedTargetDigest, UserInfo user) {
        if (application == null || definition == null || user == null || !List.of(Decision.CREATE, Decision.UPDATE).contains(decision)) throw invalid();
        gate.requireScope(application.getApplicationId(), ProjectWriteGateManager.WriteMode.VERSION);
        JSONObject body = definition.body(); String kind = definition.sourceKey().kind(); Date now = new Date();
        body.put("lastUpdator", user.getUserCode()); body.put("lastUpdateTime", now);
        switch (kind) {
            case "module" -> {
                if ("C".equals(body.getString("moduleType"))) throw invalid();
                body.put("applicationId", application.getApplicationId());
                save(modules, ModuleInfo.class, body, body.getString("moduleId"), decision, user, now);
            }
            case "page" -> {
                PageDraft draft = body.toJavaObject(PageDraft.class), existing = pages.getPageDraft(draft.getPageId());
                requireDraftState(existing, decision);
                draft.setApplicationId(application.getApplicationId()); draft.setTopUnit(application.getTopUnit());
                draft.setDeleted(false); draft.setPublishTime(null);
                if (existing == null) pages.createPageDraft(draft); else pages.updatePageDraft(draft);
            }
            case "api" -> {
                OptApiDraft draft = body.toJavaObject(OptApiDraft.class), existing = apis.getOptApiDraft(draft.getOptApiId());
                requireDraftState(existing, decision);
                draft.setApplicationId(application.getApplicationId()); draft.setTopUnit(application.getTopUnit());
                draft.setDeleted(false); draft.setPublishTime(null); draft.setLastRunTime(null); draft.setNextRunTime(null);
                draft.setOptStatus("N");
                if (existing == null) { draft.setCreator(user.getUserCode()); draft.setCreateTime(now); apis.createOptApiDraft(draft); }
                else { draft.setCreator(existing.getCreator()); draft.setCreateTime(existing.getCreateTime()); apis.updateOptApiDraft(draft); }
            }
            case "flow" -> {
                FlowInfo draft = body.toJavaObject(FlowInfo.class);
                JSONObject key = JSONObject.of("flowCode", draft.getFlowCode(), "flowVersion", 0); FlowInfo existing = flows.getObjectById(key);
                requireDraftState(existing, decision);
                draft.setApplicationId(application.getApplicationId()); draft.setTopUnit(application.getTopUnit());
                draft.setModuleId(moduleResolver.requireFlowModule(application.getApplicationId(), draft.getModuleId(), existing == null ? null : existing.getModuleId()));
                draft.setFlowVersion(0); draft.setFlowState(FlowInfo.FLOW_STATE_DRAFT); draft.setFlowPublishTime(null);
                draft.setDeleted(false); draft.setFirstNodeId(null); draft.setNodeList(null); draft.setTransList(null);
                // 草稿图保留本地拓扑；正式NodeInfo/FlowTransition主键由正常发布构建器另行生成。
                if (existing == null) flows.saveNewObject(draft); else flows.updateObject(draft);
            }
            case "document" -> {
                ApplicationDocument document = body.toJavaObject(ApplicationDocument.class);
                if (ApplicationDocument.isSingletonDocType(document.getDocType())) throw invalid();
                document.setApplicationId(application.getApplicationId()); document.setDeleted(false);
                ApplicationDocument existing = documents.getDocumentById(document.getDocId());
                if (existing != null && Boolean.TRUE.equals(existing.isDeleted())) documents.restoreDocument(document.getDocId());
                documents.saveImportedDocument(document, user.getUserCode());
            }
            case "ontology" -> writeOntology(application, definition, body, decision, user);
            case "table" -> {
                // 已存在正式元数据/BOUND共享表只作引用，不在导入中制造全局staging。
                if (!"DRAFT".equals(definition.sourceState())) throw invalid();
                TableStruct draft = body.toJavaObject(TableStruct.class);
                if (draft.getServiceId() == null || draft.getServiceId().isBlank() || draft.getTableName() == null || draft.getTableName().isBlank()) throw invalid();
                resourcePermissions.assertDataServicePower(draft.getServiceId(), user.getUserCode());
                TableStruct existing = tables.lockById(draft.getTableId()); requireDraftState(existing, decision);
                if (existing != null) {
                    resourcePermissions.assertDataServicePower(existing.getServiceId(), user.getUserCode());
                    var proof = targets.loadNativeTargets(application, List.of(definition.targetKey())).get(definition.targetKey());
                    if (expectedTargetDigest == null || proof == null || !expectedTargetDigest.equals(proof.contentDigest())) throw invalid();
                    boolean renamed = !existing.getServiceId().equals(draft.getServiceId()) || !existing.getTableName().equalsIgnoreCase(draft.getTableName());
                    if (renamed && (!"N".equals(existing.getPublishStatus()) || formalTables.getMetaTableByName(existing.getServiceId(), existing.getTableName()) != null
                            || formalTables.getMetaTableByName(draft.getServiceId(), draft.getTableName()) != null)) throw invalid();
                }
                TableStruct named = tables.getTableByName(draft.getServiceId(), draft.getTableName());
                if (named != null && !named.getTableId().equals(draft.getTableId()) || existing == null && formalTables.getMetaTableByName(draft.getServiceId(), draft.getTableName()) != null) throw invalid();
                draft.setLastUpdator(user.getUserCode()); draft.setLastUpdateTime(now);
                draft.setPublishStatus(existing == null || "N".equals(existing.getPublishStatus()) ? "N" : "W"); draft.normalizeIdentifiersToUppercase(); draft.normalizeFieldTypes();
                // 仅平台表结构草稿，绝不调用会访问业务库或DDL的TableStructManager。
                if (existing == null) tables.saveNewObject(draft); else tables.updateObject(draft);
            }
            case "role" -> {
                if (body.containsKey("optApiId")) save(powers, RolePower.class, body, definition.targetKey().key(), decision, user, now);
                else {
                    if (!"S".equals(body.getString("roleType"))) throw invalid();
                    body.put("applicationId", application.getApplicationId()); body.put("topUnit", application.getTopUnit());
                    save(roles, RoleInfo.class, body, body.getString("roleCode"), decision, user, now);
                }
            }
            case "data-scope" -> save(scopes, OptDataScope.class, body, body.getString("optScopeCode"), decision, user, now);
            case "flow-role" -> save(flowRoles, FlowRoleDefine.class, body, definition.targetKey().key(), decision, user, now);
            case "flow-organize" -> save(flowOrganizes, FlowOrganizeDefine.class, body, definition.targetKey().key(), decision, user, now);
            case "flow-stage" -> save(flowStages, FlowStageDefine.class, body, definition.targetKey().key(), decision, user, now);
            case "flow-variable" -> save(flowVariables, FlowVariableDefine.class, body, definition.targetKey().key(), decision, user, now);
            case "i18n" -> { body.put("applicationId", application.getApplicationId()); save(messages, I18nMessage.class, body, definition.targetKey().key(), decision, user, now); }
            case "catalog" -> {
                DataCatalog actual = catalogs.lockCatalog(definition.targetKey().key().getString("catalogCode"));
                JSONObject sourceCatalog = JSON.parseObject(body.toJSONString());
                sourceCatalog.put("catalogCode", definition.sourceKey().key().getString("catalogCode"));
                String contextTarget = ProjectImportCatalogs.tenantContextTarget(sourceCatalog, application.getTopUnit());
                String targetCode = definition.targetKey().key().getString("catalogCode");
                var builtin = TenantBuiltinCatalogs.find(application.getTopUnit(), targetCode);
                if (!targetCode.equals(body.getString("catalogCode")) || contextTarget != null && !contextTarget.equals(targetCode)
                        || builtin != null && contextTarget == null) throw invalid();
                if (decision == Decision.CREATE) {
                    if (actual != null || expectedTargetDigest != null || !ProjectImportCatalogs.canCreate(sourceCatalog)) throw invalid();
                    SecurityMetadata.assertResourceAdmin(application.getTopUnit(), user.getUserCode());
                    DataCatalog created = builtin == null ? body.toJavaObject(DataCatalog.class) : builtin.create(application.getTopUnit(), user.getUserCode());
                    created.setTopUnit(application.getTopUnit());
                    created.setSourceId(sourceCatalog.getString("sourceId") == null ? definition.sourceKey().key().getString("catalogCode") : sourceCatalog.getString("sourceId"));
                    created.setCreator(user.getUserCode()); created.setCreateTime(now);
                    created.setLastUpdator(user.getUserCode()); created.setLastUpdateTime(now);
                    dictionaryManager.saveNewDataCatalog(created);
                    if (builtin != null) {
                        created.setDataDictionaries(mergeCatalogEntries(targetCode, dictionaries.listDataDictionaryForUpdate(targetCode),
                                body.toJavaObject(DataCatalog.class).getDataDictionaries()));
                        dictionaryManager.updateDataCatalog(created);
                    }
                    break;
                }
                if (actual == null || !actual.getCatalogCode().equals(body.getString("catalogCode")) || expectedTargetDigest == null) throw invalid();
                if (!application.getTopUnit().equals(actual.getTopUnit())) throw invalid();
                SecurityMetadata.assertResourceAdmin(actual.getTopUnit(), user.getUserCode());
                if (builtin != null && (!"F".equals(actual.getCatalogStyle()) || !"L".equals(actual.getCatalogType()))) throw invalid();
                DataCatalog replacement = builtin == null ? body.toJavaObject(DataCatalog.class) : actual;
                if (builtin != null) replacement.setDataDictionaries(mergeCatalogEntries(targetCode, dictionaries.listDataDictionaryForUpdate(targetCode),
                        body.toJavaObject(DataCatalog.class).getDataDictionaries()));
                replacement.setSourceId(builtin == null ? sourceCatalog.getString("sourceId") == null ? definition.sourceKey().key().getString("catalogCode") : sourceCatalog.getString("sourceId") : actual.getSourceId());
                replacement.setTopUnit(actual.getTopUnit());
                replacement.setCatalogStyle(actual.getCatalogStyle());
                replacement.setCreator(actual.getCreator()); replacement.setCreateTime(actual.getCreateTime());
                replacement.setLastUpdator(user.getUserCode()); replacement.setLastUpdateTime(now);
                if (replacement.getDataDictionaries() == null) replacement.setDataDictionaries(List.of());
                dictionaryManager.updateDataCatalog(replacement);
            }
            case "rule" -> {
                DataCheckRule actual = rules.getObjectById(definition.targetKey().key().getString("ruleId"));
                if (actual == null || !actual.getRuleId().equals(body.getString("ruleId")) || expectedTargetDigest == null) throw invalid();
                SecurityMetadata.assertResourceAdmin(actual.getTopUnit(), user.getUserCode());
                DataCheckRule replacement = body.toJavaObject(DataCheckRule.class); replacement.setTopUnit(actual.getTopUnit());
                replacement.setLastUpdator(user.getUserCode()); replacement.setLastUpdateTime(now); rules.updateObject(replacement);
            }
            case "formula" -> {
                RoleFormula actual = formulas.getObjectById(definition.targetKey().key().getString("formulaCode"));
                if (actual == null || !actual.getFormulaCode().equals(body.getString("formulaCode")) || expectedTargetDigest == null) throw invalid();
                SecurityMetadata.assertResourceAdmin(actual.getTopUnit(), user.getUserCode());
                RoleFormula replacement = body.toJavaObject(RoleFormula.class); replacement.setTopUnit(actual.getTopUnit());
                replacement.setLastUpdator(user.getUserCode()); replacement.setLastUpdateTime(now); formulas.updateObject(replacement);
            }
            default -> throw invalid();
        }
    }

    /** Source wins only for equal local entry codes; target-only entries and their parent links remain intact. */
    private List<DataDictionary> mergeCatalogEntries(String catalogCode, List<DataDictionary> target, List<DataDictionary> source) {
        Map<String, DataDictionary> merged = new LinkedHashMap<>();
        if (target != null) for (DataDictionary entry : target) merged.put(entry.getDataCode(), entry);
        if (source == null) throw invalid();
        Map<String, String> renamed = new LinkedHashMap<>();
        java.util.Set<String> incoming = new java.util.HashSet<>();
        for (DataDictionary entry : source) {
            if (entry == null || entry.getDataCode() == null || entry.getDataCode().isBlank() || !incoming.add(entry.getDataCode())) throw invalid();
            // Resolve equality using the target DATA_CODE column's collation, including case-sensitive databases.
            DataDictionary existing = dictionaries.getDataDictionaryForUpdate(catalogCode, entry.getDataCode());
            if (existing != null && !existing.getDataCode().equals(entry.getDataCode())) {
                merged.remove(existing.getDataCode());
                renamed.put(existing.getDataCode(), entry.getDataCode());
            }
            merged.put(entry.getDataCode(), entry);
        }
        for (DataDictionary entry : merged.values()) if (renamed.containsKey(entry.getParentCode())) entry.setParentCode(renamed.get(entry.getParentCode()));
        return List.copyOf(merged.values());
    }

    /** 缺少草稿的正式目标可首次生成草稿；现有草稿只能由明确UPDATE覆盖。 */
    private static void requireDraftState(Object existing, Decision decision) {
        if (decision == Decision.CREATE && existing != null) throw invalid();
    }

    private void writeOntology(ApplicationInfo application, ConvertedDefinition definition, JSONObject body, Decision decision, UserInfo user) {
        if (!"FORMAL_ONLY".equals(definition.disposition()) || !"PUBLISHED".equals(definition.sourceState())
                || !"ontology".equals(definition.targetKey().kind())
                || !(body.get("version") instanceof Integer version) || version <= 0 || !version.toString().equals(definition.sourceVersion())
                || !Objects.equals(definition.targetKey().key().get("ontologyId"), body.get("ontologyId"))
                || !application.getApplicationId().equals(body.get("applicationId")) || !application.getTopUnit().equals(body.get("topUnit"))
                || !(body.get("definitionJson") instanceof JSONObject model) || !(model.get("scope") instanceof JSONObject scope)
                || !(model.get("ontologyId") instanceof String slug) || slug.isBlank()
                || !application.getApplicationId().equals(scope.get("applicationId")) || !application.getTopUnit().equals(scope.get("topUnit"))
                || !Objects.equals(body.get("moduleId"), scope.get("moduleId"))
                || !OntologyDefine.PUBLISH_STATE_PUBLISHED.equals(body.get("publishState"))) throw invalid();
        String id = body.getString("ontologyId"), moduleId = body.getString("moduleId");
        ModuleInfo module = moduleId == null ? null : modules.getObjectById(moduleId);
        if (module == null || !application.getApplicationId().equals(module.getApplicationId())
                || !OntologyIdentity.storageId(application.getTopUnit(), application.getApplicationId(), moduleId, slug).equals(id)) throw invalid();
        List<OntologyDefine> existing = ontologies.listVersions(id);
        if (decision == Decision.CREATE && !existing.isEmpty() || decision == Decision.UPDATE && existing.isEmpty()) throw invalid();
        for (OntologyDefine value : existing)
            if (!application.getApplicationId().equals(value.getApplicationId()) || !application.getTopUnit().equals(value.getTopUnit())
                    || !moduleId.equals(value.getModuleId())) throw invalid();
        List<OntologyDependency> dependencies = ontologyDependencies(body);
        body.put("sourceDraftId", ontologyDrafts.apply(application, moduleId, model, user));
        ontologies.deleteVersionsFrom(id, version);
        ontologies.saveDefine(body.toJavaObject(OntologyDefine.class));
        ontologyDependencies.deleteByOntology(id);
        ontologyDependencies.saveIndexBatch(dependencies);
    }

    private static List<OntologyDependency> ontologyDependencies(JSONObject body) {
        if (!(body.get("dependencyEvidence") instanceof JSONArray rows)) throw invalid();
        List<OntologyDependency> result = new ArrayList<>(); Set<String> identities = new HashSet<>();
        for (Object value : rows) {
            if (!(value instanceof JSONObject row) || !Objects.equals(body.get("ontologyId"), row.get("ontologyId"))
                    || !Objects.equals(body.get("version"), row.get("version"))) throw invalid();
            List<String> key = new ArrayList<>();
            for (String field : List.of("fromType", "fromId", "toType", "toId", "dependencyKind")) {
                if (!(row.get(field) instanceof String text) || text.isBlank()) throw invalid();
                key.add(text);
            }
            if (!identities.add(JSON.toJSONString(key))) throw invalid();
            result.add(row.toJavaObject(OntologyDependency.class));
        }
        return result;
    }

    /** Same native write projection as write(), for first identity matches and converted content in existing mappings. */
    static String expectedDraftDigest(ConvertedDefinition definition) {
        String kind = definition.sourceKey().kind(); JSONObject body = definition.body(); Object nativeDraft;
        switch (kind) {
            case "module" -> nativeDraft = body.toJavaObject(ModuleInfo.class);
            case "page" -> { PageDraft value = body.toJavaObject(PageDraft.class); value.setDeleted(false); value.setPublishTime(null); nativeDraft = value; }
            case "api" -> { OptApiDraft value = body.toJavaObject(OptApiDraft.class); ApiDescription.normalize(value); value.setDeleted(false); value.setOptStatus("N"); value.setPublishTime(null); value.setLastRunTime(null); value.setNextRunTime(null); nativeDraft = value; }
            case "flow" -> { FlowInfo value = body.toJavaObject(FlowInfo.class); value.setFlowVersion(0); value.setFlowState(FlowInfo.FLOW_STATE_DRAFT); value.setFlowPublishTime(null); value.setDeleted(false); value.setFirstNodeId(null); nativeDraft = value; }
            case "ontology" -> { OntologyDefine value = body.toJavaObject(OntologyDefine.class); value.setSourceDraftId(null); nativeDraft = value; }
            default -> throw invalid();
        }
        JSONObject projected = ProjectImportNativeKeys.entity(nativeDraft);
        if ("ontology".equals(kind)) projected.put("dependencyEvidence", ontologyDependencies(body).stream().map(ProjectImportNativeKeys::entity).toList());
        if ("flow".equals(kind)) { projected.put("nodeList", new com.alibaba.fastjson2.JSONArray()); projected.put("transList", new com.alibaba.fastjson2.JSONArray()); }
        return ProjectImportNativeTargetLoader.portableDigest(kind, List.of(new net.locode.platform.application.dto.ProjectImportDefinition(
                definition.targetKey(), "ontology".equals(kind) ? "PUBLISHED" : "module".equals(kind) ? "CURRENT" : "DRAFT",
                "ontology".equals(kind) ? definition.sourceVersion() : "module".equals(kind) ? null : "0", "PROJECT", definition.targetKey().kind(), JSON.toJSONString(projected, JSONWriter.Feature.WriteMapNullValue))));
    }

    private static <T, K> void save(BaseDaoImpl<T, K> dao, Class<T> type, JSONObject body, K key, Decision decision, UserInfo user, Date now) {
        T existing = dao.getObjectById(key); requireDraftState(existing, decision);
        if (existing == null) { body.put("creator", user.getUserCode()); body.put("createTime", now); }
        else {
            JSONObject old = (JSONObject) JSON.toJSON(existing);
            if (old.containsKey("creator")) body.put("creator", old.get("creator"));
            if (old.containsKey("createTime")) body.put("createTime", old.get("createTime"));
        }
        T value = body.toJavaObject(type); if (existing == null) dao.saveNewObject(value); else dao.updateObject(value);
    }

    private static ObjectException invalid() { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_apply.domain_invalid")); }
}
