package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import net.locode.platform.application.dao.*;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ApplicationConfigurationFields;
import net.locode.platform.application.utils.TableDesignJsonUtils;
import net.locode.platform.dde.dao.*;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.ApiPublicationDigest;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.ontology.po.OntologyDefine;
import net.locode.platform.page.dao.PageDefineDao;
import net.locode.platform.page.dao.PageDraftDao;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.service.PagePublicationDigest;
import net.locode.platform.resource.dao.*;
import net.locode.platform.resource.po.*;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.service.FlowPublicationDigest;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.lang.reflect.Field;
import java.util.*;

/** 仅平台库读取，不连接业务库，不调用getSnapshot等可能创建/修复文档的接口。事务由capture管理。 */
@Component
public class ProjectSnapshotDatabaseLoader {
    @Autowired private ApplicationDocumentDao documents;
    @Autowired private ModuleInfoDao modules;
    @Autowired private PageDraftDao pageDrafts;
    @Autowired private PageDefineDao pages;
    @Autowired private OptApiDraftDao apiDrafts;
    @Autowired private OptApiInfoDao apis;
    @Autowired private FlowInfoDao flows;
    @Autowired private FlowRoleDefineDao flowRoles;
    @Autowired private FlowOrganizeDefineDao flowOrganizes;
    @Autowired private FlowStageDefineDao flowStages;
    @Autowired private FlowVariableDefineDao flowVariables;
    @Autowired private RoleInfoDao roles;
    @Autowired private RolePowerDao powers;
    @Autowired private OptDataScopeDao scopes;
    @Autowired private I18nMessageDao messages;
    @Autowired private ApplicationResourcesDao bindings;
    @Autowired private DataServiceDao services;
    @Autowired private DataCatalogDao catalogs;
    @Autowired private DataDictionaryDao dictionaries;
    @Autowired private DataCheckRuleDao rules;
    @Autowired private RoleFormulaDao formulas;
    @Autowired private TableStructDao tableDrafts;
    @Autowired private MetaTableDao tables;
    @Autowired private MetaColumnDao columns;
    @Autowired private MetaRelationDao relations;
    @Autowired private OntologyDefineDao ontologies;
    @Autowired private OntologyDependencyDao ontologyDependencies;

    SnapshotDefinition loadObject(ApplicationInfo application, String kind, String sourceId) {
        Map<String, String> fields = Map.of("page", "pageId", "api", "optApiId", "flow", "flowCode", "document", "docId");
        if (kind == null || !fields.containsKey(kind) || sourceId == null || sourceId.isBlank() || sourceId.length() > 160
                || GitConfigValidator.containsControl(sourceId)) throw objectError("object_identity_invalid");
        String appId = application.getApplicationId(), field = fields.get(kind);
        Object[] keys = new Object[]{appId, sourceId};
        JSONObject body;
        String state = "DRAFT", version = "0", fileType = "page".equals(kind) ? null : kind;
        if ("page".equals(kind)) {
            Object draft = single(pageDrafts.listObjectsBySql("select * from F_PAGE_DRAFT where APPLICATION_ID = ? and PAGE_ID = ?", keys));
            if (draft != null) body = entity(draft);
            else {
                PageDefine formal = single(pages.listObjectsBySql("select * from F_PAGE_DEFINE where APPLICATION_ID = ? and PAGE_ID = ?", keys));
                if (!PagePublicationDigest.hasDefinition(formal)) throw objectError("object_unavailable");
                body = entity(formal); state = "PUBLISHED"; version = PagePublicationDigest.digest(formal);
            }
        } else if ("api".equals(kind)) {
            Object draft = single(apiDrafts.listObjectsBySql("select * from F_OPT_API_DRAFT where APPLICATION_ID = ? and OPT_API_ID = ?", keys));
            if (draft != null) body = entity(draft);
            else {
                OptApiInfo formal = single(apis.listObjectsBySql("select * from F_OPT_API_INFO where APPLICATION_ID = ? and OPT_API_ID = ?", keys));
                if (!ApiPublicationDigest.hasDefinition(formal)) throw objectError("object_unavailable");
                body = entity(formal); state = "PUBLISHED"; version = ApiPublicationDigest.digest(formal);
            }
            excludeSchedulingReceipts(body, "api", "optApiId", new JSONArray());
        } else if ("document".equals(kind)) {
            ApplicationDocument document = single(documents.listObjectsBySql(
                    "select * from F_APPLICATION_DOCUMENT where APPLICATION_ID = ? and DOC_ID = ?", keys));
            if (document == null || StringUtils.isBlank(document.getDocType())
                    || ApplicationDocument.isSingletonDocType(document.getDocType())) throw objectError("object_unavailable");
            body = entity(document); state = "CURRENT"; version = null;
            fileType = documentFileType(document.getDocType(), document.getDocContent());
        } else {
            FlowInfo selected = null;
            for (FlowInfo value : safe(flows.listObjectsBySql("select * from F_FLOW_DEFINE where APPLICATION_ID = ? and FLOW_CODE = ? order by FLOW_VERSION desc", keys))) {
                if (value.getFlowVersion() == null || value.getFlowVersion() < 0) throw objectError("object_unavailable");
                if (value.getFlowVersion() == 0) { selected = value; break; }
                if (selected == null || value.getFlowVersion() > selected.getFlowVersion()) selected = value;
            }
            if (selected == null || Boolean.TRUE.equals(selected.isDeleted())) throw objectError("object_unavailable");
            FlowInfo full = flows.getFlowDefineWithReferencesById(sourceId, selected.getFlowVersion());
            if (full == null || !Objects.equals(selected.getFlowVersion(), full.getFlowVersion())) throw objectError("object_unavailable");
            if (full.getFlowVersion() > 0) {
                if (!FlowPublicationDigest.hasRunnableDefinition(full)) throw objectError("object_unavailable");
                state = "PUBLISHED"; version = full.getFlowVersion().toString();
            }
            body = flowBody(full);
        }
        if (!Objects.equals(sourceId, body.getString(field)) || !Objects.equals(appId, body.getString("applicationId"))
                || !"document".equals(kind) && !Objects.equals(application.getTopUnit(), body.getString("topUnit"))
                || Boolean.TRUE.equals(body.get("deleted")) || "T".equals(body.get("deleted"))) throw objectError("object_unavailable");
        return new SnapshotDefinition(kind, JSONObject.of(field, sourceId), state, version, fileType,
                "PROJECT", body);
    }

    private static <T> T single(List<T> values) {
        if (values == null || values.isEmpty()) return null;
        if (values.size() != 1) throw objectError("object_unavailable");
        return values.get(0);
    }

    private static JSONObject flowBody(FlowInfo full) {
        JSONObject body = entity(full);
        body.put("nodeList", entityRows(full.getNodeList())); body.put("transList", entityRows(full.getTransList()));
        return body;
    }

    private static ObjectException objectError(String key) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_git." + key));
    }

    LoadedProject load(ApplicationInfo application, ProjectSnapshotRequest.SnapshotType snapshotType) {
        String id = application.getApplicationId();
        List<SnapshotDefinition> definitions = new ArrayList<>();
        JSONArray diagnostics = new JSONArray();
        JSONObject applicationBody = JSONObject.of("applicationId", id, "topUnit", application.getTopUnit(),
                "appName", application.getAppName(), "appType", application.getAppType(), "applicationDesc", application.getApplicationDesc(), "logoFileId", application.getLogoFileId());
        add(definitions, "application", "CURRENT", null, null, "PROJECT", applicationBody, "applicationId");
        JSONObject setup = versionableApplicationSetup(application, diagnostics);
        if (!setup.isEmpty()) applicationBody.put("appSetUp", setup);
        List<ModuleInfo> projectModules = safe(modules.listObjectsByProperties(Map.of("applicationId", id)));
        addRows(definitions, "module", projectModules, "moduleId");
        List<String> moduleIds = projectModules.stream().map(ModuleInfo::getModuleId).toList();
        if (projectModules.stream().filter(module -> "C".equals(module.getModuleType())
                && id.equals(module.getApplicationId())).count() != 1)
            diagnostic(diagnostics, "common_module_missing", "ERROR", id);
        addRows(definitions, "flow-role", byModules(flowRoles, moduleIds), "moduleId", "roleCode");
        addRows(definitions, "flow-organize", byModules(flowOrganizes, moduleIds), "moduleId", "roleCode");
        addRows(definitions, "flow-stage", byModules(flowStages, moduleIds), "moduleId", "stageCode");
        addRows(definitions, "flow-variable", byModules(flowVariables, moduleIds), "moduleId", "varName");
        addRows(definitions, "data-scope", byModules(scopes, moduleIds), "optScopeCode");
        addRows(definitions, "i18n", messages.listObjectsByProperties(Map.of("applicationId", id)), "applicationId", "msgKey");

        // select *显式包括LOB与删除标识，避免DAO默认列表只带摘要而悄悄丢正文。
        for (Object value : safe(pageDrafts.listObjectsBySql("select * from F_PAGE_DRAFT where APPLICATION_ID = ?", new Object[]{id})))
            add(definitions, "page", "DRAFT", "0", null, "PROJECT", entity(value), "pageId");
        for (PageDefine value : safe(pages.listObjectsBySql("select * from F_PAGE_DEFINE where APPLICATION_ID = ?", new Object[]{id}))) {
            if (!PagePublicationDigest.hasDefinition(value)) {
                unavailable(diagnostics, "page_not_published", "WARN", "page", "pageId", value.getPageId()); continue;
            }
            add(definitions, "page", "PUBLISHED", PagePublicationDigest.digest(value), null, "PROJECT", entity(value), "pageId");
        }
        for (Object value : safe(apiDrafts.listObjectsBySql("select * from F_OPT_API_DRAFT where APPLICATION_ID = ?", new Object[]{id}))) {
            JSONObject body = entity(value); excludeSchedulingReceipts(body, "api", "optApiId", diagnostics);
            add(definitions, "api", "DRAFT", "0", "api", "PROJECT", body, "optApiId");
        }
        for (OptApiInfo value : safe(apis.listObjectsBySql("select * from F_OPT_API_INFO where APPLICATION_ID = ?", new Object[]{id}))) {
            if (!ApiPublicationDigest.hasDefinition(value)) {
                unavailable(diagnostics, "api_not_published", "WARN", "api", "optApiId", value.getOptApiId()); continue;
            }
            JSONObject body = entity(value); excludeSchedulingReceipts(body, "api", "optApiId", diagnostics);
            add(definitions, "api", "PUBLISHED", ApiPublicationDigest.digest(value), "api", "PROJECT", body, "optApiId");
        }
        for (FlowInfo value : safe(flows.listObjectsBySql("select * from F_FLOW_DEFINE where APPLICATION_ID = ?", new Object[]{id}))) {
            if (Boolean.TRUE.equals(value.isDeleted())) {
                unavailable(diagnostics, "definition_deleted", "INFO", "flow", "flowCode", value.getFlowCode()); continue;
            }
            int version = value.getFlowVersion() == null ? -1 : value.getFlowVersion();
            if (version < 0) { diagnostic(diagnostics, "flow_version_invalid", "ERROR", value.getFlowCode()); continue; }
            FlowInfo full = flows.getFlowDefineWithReferencesById(value.getFlowCode(), version);
            if (full == null) { diagnostic(diagnostics, "flow_definition_missing", "ERROR", value.getFlowCode()); continue; }
            if (version > 0 && !FlowPublicationDigest.hasRunnableDefinition(full)) {
                unavailable(diagnostics, "flow_not_runnable", "WARN", "flow", "flowCode", value.getFlowCode()); continue;
            }
            JSONObject body = flowBody(full);
            add(definitions, "flow", version == 0 ? "DRAFT" : "PUBLISHED", Integer.toString(version), "flow", "PROJECT", body, "flowCode");
        }

        JSONObject workspace = JSONObject.of("version", 1, "applicationId", id, "nodes", new JSONArray(), "tombstones", new JSONArray());
        Set<String> draftTableIds = new LinkedHashSet<>();
        Set<String> metadataTableIds = new LinkedHashSet<>();
        Set<String> metadataRelationIds = new LinkedHashSet<>();
        for (ApplicationDocument value : safe(documents.listDocumentsWithContent(id, null))) {
            if (Boolean.TRUE.equals(value.isDeleted())) {
                unavailable(diagnostics, "definition_deleted", "INFO", "document", "docId", value.getDocId()); continue;
            }
            if (ApplicationDocument.DOC_TYPE_TEST_STATS.equals(value.getDocType())) {
                unavailable(diagnostics, "test_stats_cache_excluded", "INFO", "document", "docId", value.getDocId());
                diagnostics.getJSONObject(diagnostics.size() - 1).put("exclusionReason", "DERIVED_TEST_STATISTICS_CACHE");
                continue; // 测试设计保留在页面/接口正文；仅排除派生的运行计数缓存。
            }
            JSONObject body = entity(value);
            if (ApplicationDocument.DOC_TYPE_WORKSPACE.equals(value.getDocType())) {
                JSONObject stored = parse(value.getDocContent(), diagnostics, value.getDocId());
                JSONObject tree = stored == null ? null : stored.getJSONObject("fileTree");
                if (tree != null) {
                    workspace = JSON.parseObject(JSON.toJSONString(tree, JSONWriter.Feature.WriteMapNullValue));
                    if (workspace.getJSONArray("nodes") == null) workspace.put("nodes", new JSONArray());
                    // 仅读取路径索引；原生docContent（含原outer封套和字符串空白）保持不变。
                } else diagnostic(diagnostics, "workspace_invalid", "ERROR", value.getDocId());
                add(definitions, "document", "CURRENT", null, null, "PROJECT", body, "docId");
            } else {
                String fileType = documentFileType(value.getDocType(), value.getDocContent());
                add(definitions, "document", "CURRENT", null, fileType, "PROJECT", body, "docId");
                if (ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(value.getDocType())) {
                    JSONObject design = parse(value.getDocContent(), diagnostics, value.getDocId());
                    if (design != null) {
                        if (TableDesignJsonUtils.isUnifiedTableDesign(design))
                            addIds(draftTableIds, TableDesignJsonUtils.extraReferenceTables(design, "TV", "draft"));
                        else diagnostic(diagnostics, "legacy_table_source_unverified", "WARN", value.getDocId());
                        addIds(metadataTableIds, TableDesignJsonUtils.extraReferenceTables(design, "TV", "metadata"));
                        for (MetaRelation relation : safe(TableDesignJsonUtils.extraReferenceRelations(design)))
                            if (StringUtils.isNotBlank(relation.getRelationId())) metadataRelationIds.add(relation.getRelationId());
                    }
                }
            }
        }
        if (definitions.stream().noneMatch(value -> "document".equals(value.kind())
                && ApplicationDocument.DOC_TYPE_WORKSPACE.equals(value.body().getString("docType")))) {
            diagnostic(diagnostics, "workspace_missing", "WARN", id);
        }

        List<RoleInfo> projectRoles = safe(roles.listAllRoleByApplication(id));
        addRows(definitions, "role", projectRoles, "roleCode");
        String powerSql = "select rp.* from F_ROLE_POWER rp where (rp.POWER_TYPE='A' and (exists "
                + "(select 1 from F_OPT_API_DRAFT d where d.OPT_API_ID=rp.OPT_API_ID and d.APPLICATION_ID=?) or exists "
                + "(select 1 from F_OPT_API_INFO p where p.OPT_API_ID=rp.OPT_API_ID and p.APPLICATION_ID=?))) or "
                + "(rp.POWER_TYPE='M' and exists (select 1 from F_MODULE_INFO m where m.MODULE_ID=rp.OPT_API_ID and m.APPLICATION_ID=?))";
        for (Object value : safe(powers.listObjectsBySql(powerSql, new Object[]{id, id, id}))) {
            JSONObject body = entity(value);
            add(definitions, "role", "CURRENT", null, null, "PROJECT", body, "roleCode", "optApiId");
            String roleCode = body.getString("roleCode");
            if (projectRoles.stream().noneMatch(role -> roleCode.equals(role.getRoleCode()))) {
                RoleInfo external = roles.getObjectById(roleCode);
                if (external == null || !("F".equals(external.getRoleType()) && "system".equals(external.getTopUnit()) || "D".equals(external.getRoleType())
                        && Objects.equals(application.getTopUnit(), external.getTopUnit())))
                    diagnostic(diagnostics, "external_role_invalid", "ERROR", roleCode);
                else if (definitions.stream().noneMatch(definition -> "role".equals(definition.kind())
                        && definition.sourceKey().size() == 1 && roleCode.equals(definition.sourceKey().getString("roleCode"))))
                    add(definitions, "role", "CURRENT", null, null, "TENANT", entity(external), "roleCode");
            }
        }

        Set<String> authorizedServices = new LinkedHashSet<>();
        for (ApplicationResources binding : safe(bindings.listObjectsByProperties(Map.of("applicationId", id)))) {
            add(definitions, "resource-binding", "CURRENT", null, null, "PROJECT", entity(binding), "applicationId", "resourceId");
            String resourceId = binding.getResourceId();
            switch (StringUtils.defaultString(binding.getResourceType())) {
                case "1" -> {
                    DataService service = services.getObjectById(resourceId);
                    if (service == null) { diagnostic(diagnostics, "resource_missing", "ERROR", resourceId); break; }
                    if (!Objects.equals(application.getTopUnit(), service.getTopUnit())) {
                        diagnostic(diagnostics, "resource_unauthorized", "ERROR", resourceId); break;
                    }
                    authorizedServices.add(resourceId);
                    // URL/用户名/extProps也可能含凭据，只允许明确的非敏感描述字段。
                    JSONObject body = JSONObject.of("serviceId", service.getServiceId(), "topUnit", service.getTopUnit(),
                            "serviceName", service.getServiceName(), "serviceType", service.getServiceType(), "serviceDesc", service.getServiceDesc());
                    if (DataService.TYPE_DATABASE.equals(service.getServiceType()) && service.getDBType() != null)
                        body.put("dbtype", service.getDBType().name());
                    add(definitions, "service", "CURRENT", null, null, "TENANT", body, "serviceId");
                }
                case "2" -> {
                    DataCatalog catalog = catalogs.getObjectById(resourceId);
                    if (catalog == null) { diagnostic(diagnostics, "resource_missing", "ERROR", resourceId); break; }
                    if (!Objects.equals(application.getTopUnit(), catalog.getTopUnit())
                            && !("system".equals(catalog.getTopUnit()) && Set.of("F", "S").contains(StringUtils.defaultString(catalog.getCatalogStyle())))) {
                        diagnostic(diagnostics, "resource_unauthorized", "ERROR", resourceId); break;
                    }
                    JSONObject body = entity(catalog);
                    body.put("dataDictionaries", orderedRows(dictionaries.listObjectsByProperties(Map.of("catalogCode", resourceId)), "dataOrder", "dataCode"));
                    add(definitions, "catalog", "CURRENT", null, null, "TENANT", body, "catalogCode");
                }
                case "3" -> addResource(definitions, diagnostics, "rule", rules.getObjectById(resourceId), "ruleId", resourceId, application.getTopUnit());
                case "4" -> addResource(definitions, diagnostics, "formula", formulas.getObjectById(resourceId), "formulaCode", resourceId, application.getTopUnit());
                default -> diagnostic(diagnostics, "resource_type_invalid", "ERROR", resourceId);
            }
        }

        for (OntologyDefine value : safe(ontologies.listObjectsByProperties(Map.of("applicationId", id)))) {
            JSONObject body = entity(value);
            body.put("dependencyEvidence", entityRows(ontologyDependencies.listObjectsByProperties(
                    Map.of("ontologyId", value.getOntologyId(), "version", value.getVersion()))));
            add(definitions, "ontology", OntologyDefine.PUBLISH_STATE_PUBLISHED.equals(value.getPublishState()) ? "PUBLISHED" : "FORMAL_BASELINE",
                    value.getVersion().toString(), null, "PROJECT", body, "ontologyId");
        }
        // 表无applicationId；只从本项目ER/接口/本体已声明引用收集，不能遍历共享服务全部表。
        for (SnapshotDefinition definition : discoveryDefinitions(definitions, snapshotType)) {
            for (SnapshotReference reference : ProjectSnapshotReferences.extract(definition, new JSONArray())) {
                if ("table".equals(reference.kind()) && !reference.path().contains(".sources.draft"))
                    metadataTableIds.add(reference.sourceKey().getString("tableId"));
                if ("relation".equals(reference.kind())) metadataRelationIds.add(reference.sourceKey().getString("relationId"));
            }
        }
        // 只读取本项目ER/本体显式声明的正式关联；不能从表反向扫描整个共享服务的关联图。
        for (String relationId : metadataRelationIds) {
            MetaRelation relation = relations.getObjectById(relationId);
            if (relation == null) { diagnostic(diagnostics, "relation_missing", "ERROR", relationId); continue; }
            MetaTable parent = tables.getObjectById(relation.getParentTableId());
            MetaTable child = tables.getObjectById(relation.getChildTableId());
            if (parent == null || child == null || !authorizedServices.contains(parent.getServiceId())
                    || !authorizedServices.contains(child.getServiceId())) {
                diagnostic(diagnostics, "relation_unauthorized", "ERROR", relationId); continue;
            }
            add(definitions, "relation", "FORMAL_BASELINE", null, null, "PROJECT", entity(relation), "relationId");
            metadataTableIds.add(parent.getTableId()); metadataTableIds.add(child.getTableId());
        }
        for (String tableId : draftTableIds) {
            TableStruct table = tableDrafts.getObjectById(tableId);
            if (table == null) { diagnostic(diagnostics, "table_missing", "ERROR", tableId); continue; }
            if (!authorizedServices.contains(table.getServiceId())) { diagnostic(diagnostics, "table_unauthorized", "ERROR", tableId); continue; }
            add(definitions, "table", "DRAFT", "0", null, "PROJECT", entity(table), "tableId");
        }
        Set<String> visitedTables = new HashSet<>();
        Deque<String> pendingTables = new ArrayDeque<>(metadataTableIds);
        while (!pendingTables.isEmpty()) {
            String tableId = pendingTables.removeFirst();
            if (!visitedTables.add(tableId)) continue;
            MetaTable table = tables.getObjectById(tableId);
            if (table == null) { diagnostic(diagnostics, "table_missing", "ERROR", tableId); continue; }
            if (!authorizedServices.contains(table.getServiceId())) { diagnostic(diagnostics, "table_unauthorized", "ERROR", tableId); continue; }
            JSONObject body = entity(table);
            body.put("columns", orderedRows(columns.listObjectsByProperties(Map.of("tableId", tableId)), "columnOrder", "columnName"));
            add(definitions, "table", "FORMAL_BASELINE", null, null, "PROJECT", body, "tableId");
        }
        // 规则/字典/表达式可以直接被当前设计引用；只按明确ID读取并验证归属，不枚举整个租户。
        Set<String> knownResources = new HashSet<>();
        for (SnapshotDefinition definition : definitions) knownResources.add(definition.token());
        for (SnapshotDefinition definition : discoveryDefinitions(definitions, snapshotType)) {
            for (SnapshotReference reference : ProjectSnapshotReferences.extract(definition, new JSONArray())) {
                if (!Set.of("catalog", "rule", "formula").contains(reference.kind()) || !knownResources.add(reference.token())) continue;
                String resourceId = reference.sourceKey().values().iterator().next().toString();
                if ("catalog".equals(reference.kind())) {
                    DataCatalog catalog = catalogs.getObjectById(resourceId);
                    if (catalog == null) { diagnostic(diagnostics, "resource_missing", "ERROR", resourceId); continue; }
                    if (!Objects.equals(application.getTopUnit(), catalog.getTopUnit())
                            && !("system".equals(catalog.getTopUnit()) && Set.of("F", "S").contains(StringUtils.defaultString(catalog.getCatalogStyle())))) {
                        diagnostic(diagnostics, "resource_unauthorized", "ERROR", resourceId); continue;
                    }
                    JSONObject body = entity(catalog);
                    body.put("dataDictionaries", orderedRows(dictionaries.listObjectsByProperties(Map.of("catalogCode", resourceId)), "dataOrder", "dataCode"));
                    add(definitions, "catalog", "CURRENT", null, null, "TENANT", body, "catalogCode");
                } else if ("rule".equals(reference.kind()))
                    addResource(definitions, diagnostics, "rule", rules.getObjectById(resourceId), "ruleId", resourceId, application.getTopUnit());
                else addResource(definitions, diagnostics, "formula", formulas.getObjectById(resourceId), "formulaCode", resourceId, application.getTopUnit());
            }
        }
        // 流程RO办理角色可能没有RolePower；仅按已声明ID载入可授权角色描述，不扫租户角色/成员。
        Set<String> knownRoleIds = new HashSet<>();
        for (SnapshotDefinition definition : definitions) if ("role".equals(definition.kind()) && definition.sourceKey().size() == 1)
            knownRoleIds.add(definition.sourceKey().getString("roleCode"));
        for (SnapshotDefinition definition : discoveryDefinitions(definitions, snapshotType)) {
            for (SnapshotReference reference : ProjectSnapshotReferences.extract(definition, new JSONArray())) {
                if (!"role".equals(reference.kind())) continue;
                String roleId = reference.sourceKey().getString("roleCode");
                if (!knownRoleIds.add(roleId)) continue;
                RoleInfo role = roles.getObjectById(roleId);
                boolean projectRole = role != null && "S".equals(role.getRoleType())
                        && Objects.equals(id, role.getApplicationId()) && Objects.equals(application.getTopUnit(), role.getTopUnit());
                boolean externalRole = role != null && ("D".equals(role.getRoleType()) && Objects.equals(application.getTopUnit(), role.getTopUnit())
                        || "F".equals(role.getRoleType()) && "system".equals(role.getTopUnit()));
                if (!projectRole && !externalRole) diagnostic(diagnostics, "external_role_invalid", "ERROR", roleId);
                else add(definitions, "role", "CURRENT", null, null, projectRole ? "PROJECT" : "TENANT", entity(role), "roleCode");
            }
        }
        return new LoadedProject(application, workspace, definitions, diagnostics);
    }

    private static List<SnapshotDefinition> discoveryDefinitions(List<SnapshotDefinition> values, ProjectSnapshotRequest.SnapshotType type) {
        Map<String, List<SnapshotDefinition>> candidates = new LinkedHashMap<>();
        for (SnapshotDefinition value : values) candidates.computeIfAbsent(value.token(), ignored -> new ArrayList<>()).add(value);
        List<SnapshotDefinition> result = new ArrayList<>();
        for (List<SnapshotDefinition> definitions : candidates.values()) result.addAll(ProjectSnapshotManagerImpl.defaultDefinitions(definitions, type));
        // 当前定义明示旧精确版本时仍读取其资源/表依赖；未被引用的历史定义不能扩大项目范围。
        for (int index = 0; index < result.size(); index++) for (SnapshotReference reference : ProjectSnapshotReferences.extract(result.get(index), new JSONArray())) {
            if (!"flow".equals(reference.kind()) || reference.version() == null) continue;
            for (SnapshotDefinition candidate : candidates.getOrDefault(reference.token(), List.of()))
                if (reference.version().equals(candidate.version()) && !Boolean.TRUE.equals(candidate.body().get("deleted")) && !result.contains(candidate)) result.add(candidate);
        }
        return result;
    }

    private static void addResource(List<SnapshotDefinition> target, JSONArray diagnostics, String kind, Object value, String key, String id, String topUnit) {
        if (value == null) diagnostic(diagnostics, "resource_missing", "ERROR", id);
        else {
            JSONObject body = entity(value);
            // 既有DataCheckRuleManager.listRulesByIdsForExecution明确允许system公共规则；表达式仍限真实租户。
            if (!Objects.equals(topUnit, body.getString("topUnit")) && !("rule".equals(kind) && "system".equals(body.getString("topUnit"))))
                diagnostic(diagnostics, "resource_unauthorized", "ERROR", id);
            else add(target, kind, "CURRENT", null, null, "TENANT", body, key);
        }
    }
    static JSONObject versionableApplicationSetup(ApplicationInfo application, JSONArray diagnostics) {
        JSONObject result = new JSONObject();
        JSONObject original = application.getAppSetUp();
        if (original == null) return result;
        for (String field : original.keySet()) {
            if (ApplicationConfigurationFields.RUNTIME_FIELDS.contains(field) || "pageCode".equals(field)) {
                result.put(field, original.get(field));
            } else if ("im".equals(field)) {
                diagnostic(diagnostics, "application_im_excluded", "INFO", application.getApplicationId());
            } else {
                // 只报告字段名，不复制未知配置值；不能把未分类FULL误称完整。
                diagnostic(diagnostics, "application_config_unclassified", "ERROR", application.getApplicationId());
                diagnostics.getJSONObject(diagnostics.size() - 1).put("referencePath", "$.appSetUp." + field);
            }
        }
        try { ApplicationConfigurationFields.validateRuntimePatch(result); }
        catch (ObjectException error) { diagnostic(diagnostics, "application_config_invalid", "ERROR", application.getApplicationId()); }
        if (result.get("pageCode") != null && !(result.get("pageCode") instanceof String))
            diagnostic(diagnostics, "application_config_invalid", "ERROR", application.getApplicationId());
        return result;
    }
    private static List<?> byModules(BaseDaoImpl<?, ?> dao, List<String> ids) {
        if (ids.isEmpty()) return List.of();
        return dao.listObjectsBySql("select * from " + dao.getPoClass().getAnnotation(jakarta.persistence.Table.class).name()
                + " where MODULE_ID in (" + String.join(",", Collections.nCopies(ids.size(), "?")) + ")", ids.toArray());
    }
    private static void addRows(List<SnapshotDefinition> target, String kind, List<?> rows, String... keys) {
        for (Object value : safe(rows)) add(target, kind, "CURRENT", null, null, "PROJECT", entity(value), keys);
    }
    private static void add(List<SnapshotDefinition> target, String kind, String state, String version, String fileType,
                            String scope, JSONObject body, String... keys) {
        JSONObject source = new JSONObject();
        for (String key : keys) {
            String value = body.getString(key);
            if (value == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.project_snapshot.source_key_missing", kind, key));
            source.put(key, value);
        }
        target.add(new SnapshotDefinition(kind, source, state, version, fileType, scope, body));
    }
    static JSONObject entity(Object value) {
        if (value instanceof JSONObject object) return JSON.parseObject(JSON.toJSONString(object, JSONWriter.Feature.WriteMapNullValue));
        JSONObject result = new JSONObject();
        for (Field field : value.getClass().getDeclaredFields()) {
            if (field.getAnnotation(Column.class) == null) continue;
            try { field.setAccessible(true); result.put(field.getName(), JSON.toJSON(field.get(value))); }
            catch (IllegalAccessException error) { throw new IllegalStateException(error); }
        }
        return result;
    }
    private static void excludeSchedulingReceipts(JSONObject body, String kind, String keyField, JSONArray diagnostics) {
        for (String field : List.of("lastRunTime", "nextRunTime")) {
            if (body.get(field) != null) {
                JSONObject diagnostic = JSONObject.of("code", "snapshot.scheduling_runtime_receipt_excluded", "severity", "INFO",
                        "message", I18nSupport.getMessage("snapshot.diagnostic.scheduling_runtime_receipt_excluded"),
                        "objectKey", ProjectArchiveSupport.objectKey(kind, JSONObject.of(keyField, body.getString(keyField))), "referencePath", "$." + field);
                if (!diagnostics.contains(diagnostic)) diagnostics.add(diagnostic);
            }
            body.remove(field);
        }
    }
    private static JSONArray entityRows(List<?> values) {
        JSONArray result = new JSONArray();
        for (Object value : safe(values)) result.add(entity(value));
        return result;
    }
    private static JSONArray orderedRows(List<?> values, String order, String key) {
        JSONArray rows = entityRows(values);
        rows.sort(Comparator.<Object, Integer>comparing(value -> ((JSONObject) value).getInteger(order), Comparator.nullsLast(Integer::compareTo))
                .thenComparing(value -> ((JSONObject) value).getString(key), Comparator.nullsLast(String::compareTo)));
        return rows;
    }
    private static void addIds(Set<String> target, List<String> values) {
        if (values != null) for (String value : values) if (StringUtils.isNotBlank(value)) target.add(value);
    }
    private static String documentFileType(String type, String content) {
        if (ApplicationDocument.DOC_TYPE_DEVELOP_PLAN.equals(type) || ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(type)) return "md";
        if (ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(type)) return "db";
        if (ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(type)) return "ontology";
        return JSON.isValid(content) ? "document" : "md";
    }
    private static JSONObject parse(String text, JSONArray diagnostics, String id) {
        try { return JSON.parseObject(text); }
        catch (RuntimeException error) { diagnostic(diagnostics, "document_invalid", "ERROR", id); return null; }
    }
    static void diagnostic(JSONArray target, String code, String severity, String id) {
        JSONObject diagnostic = JSONObject.of("code", "snapshot." + code, "severity", severity,
                "message", I18nSupport.getMessage("snapshot.diagnostic." + code), "sourceId", id);
        if (!target.contains(diagnostic)) target.add(diagnostic);
    }
    private static void unavailable(JSONArray target, String code, String severity, String kind, String field, String id) {
        JSONObject value = JSONObject.of("code", "snapshot." + code, "severity", severity,
                "message", I18nSupport.getMessage("snapshot.diagnostic." + code), "sourceId", id,
                "objectKey", ProjectArchiveSupport.objectKey(kind, JSONObject.of(field, id)), "unavailableDefinition", true);
        if (!target.contains(value)) target.add(value);
    }
    private static <T> List<T> safe(List<T> values) { return values == null ? List.of() : values; }
}

record LoadedProject(ApplicationInfo application, JSONObject workspace, List<SnapshotDefinition> definitions, JSONArray diagnostics) { }

record SnapshotDefinition(String kind, JSONObject sourceKey, String state, String version, String fileType, String scope, JSONObject body) {
    JSONObject objectKey() { return ProjectArchiveSupport.objectKey(kind, sourceKey); }
    String token() { return kind + ":" + objectKey().getString("portableKey"); }
}

record SnapshotReference(String kind, JSONObject sourceKey, String path, String dependencyType, boolean required, String version) {
    JSONObject objectKey() { return ProjectArchiveSupport.objectKey(kind, sourceKey); }
    String token() { return kind + ":" + objectKey().getString("portableKey"); }
}
