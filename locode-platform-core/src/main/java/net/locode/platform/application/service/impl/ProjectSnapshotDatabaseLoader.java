package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationResourcesDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.application.utils.ProjectExchangeTableDesign;
import net.locode.platform.dde.dao.OptApiDraftDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.dao.OptDataScopeDao;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.ApiPublicationDigest;
import net.locode.platform.framework.common.I18nSupport;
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
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.lang.reflect.Field;
import java.util.*;

/** 仅采集平台库并初始化空来源ID，不连接业务库或创建/修复文档。事务由capture管理。 */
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
        String state = "DRAFT", version = "0", docType = "page".equals(kind) ? null : kind;
        if ("page".equals(kind)) {
            Object draft = single(pageDrafts.listObjectsBySql("select * from F_PAGE_DRAFT where APPLICATION_ID = ? and PAGE_ID = ?", keys));
            if (draft == null) throw objectError("object_unavailable");
            body = entity(draft);
        } else if ("api".equals(kind)) {
            Object draft = single(apiDrafts.listObjectsBySql("select * from F_OPT_API_DRAFT where APPLICATION_ID = ? and OPT_API_ID = ?", keys));
            if (draft == null) throw objectError("object_unavailable");
            body = entity(draft);
            excludeSchedulingReceipts(body, "api", "optApiId", new JSONArray());
        } else if ("document".equals(kind)) {
            ApplicationDocument document = single(documents.listObjectsBySql(
                    "select * from F_APPLICATION_DOCUMENT where APPLICATION_ID = ? and DOC_ID = ?", keys));
            if (document == null || !ApplicationDocument.isFileDocType(document.getDocType())) throw objectError("object_unavailable");
            body = entity(document); state = "CURRENT";
            version = ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(document.getDocType()) ? "0" : null;
            docType = document.getDocType();
        } else {
            FlowInfo selected = single(flows.listObjectsBySql("select * from F_FLOW_DEFINE where APPLICATION_ID = ? and FLOW_CODE = ? and FLOW_VERSION = 0", keys));
            if (selected == null || Boolean.TRUE.equals(selected.isDeleted())) throw objectError("object_unavailable");
            if (!Integer.valueOf(0).equals(selected.getFlowVersion())) throw objectError("object_unavailable");
            FlowInfo full = flows.getFlowDefineWithReferencesById(sourceId, selected.getFlowVersion());
            if (full == null || !Objects.equals(selected.getFlowVersion(), full.getFlowVersion())) throw objectError("object_unavailable");
            body = flowBody(full);
        }
        if (!Objects.equals(sourceId, body.getString(field)) || !Objects.equals(appId, body.getString("applicationId"))
                || !"document".equals(kind) && !Objects.equals(application.getTopUnit(), body.getString("topUnit"))
                || Boolean.TRUE.equals(body.get("deleted")) || "T".equals(body.get("deleted"))) throw objectError("object_unavailable");
        return new SnapshotDefinition(kind, JSONObject.of(field, sourceId), state, version, docType,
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
        // Provenance is initialized once in storage, before capturing either draft or published rows.
        pageDrafts.updateSourceId(id);
        pages.updateSourceId(id);
        apiDrafts.updateSourceId(id);
        apis.updateSourceId(id);
        flows.updateSourceId(id);
        List<SnapshotDefinition> definitions = new ArrayList<>();
        JSONArray diagnostics = new JSONArray();
        JSONObject applicationBody = JSONObject.of("applicationId", id, "topUnit", application.getTopUnit(),
                "appName", application.getAppName(), "appType", application.getAppType(), "applicationDesc", application.getApplicationDesc(), "logoFileId", application.getLogoFileId());
        add(definitions, "application", "CURRENT", null, null, "PROJECT", applicationBody, "applicationId");
        applicationBody.put("appSetUp", applicationSetup(application));
        List<ModuleInfo> projectModules = safe(modules.listObjectsByProperties(Map.of("applicationId", id)));
        addRows(definitions, "module", projectModules, "moduleId");
        List<String> moduleIds = projectModules.stream().map(ModuleInfo::getModuleId).toList();
        diagnoseCommonModules(diagnostics, id, projectModules);
        addRows(definitions, "flow-role", byModules(flowRoles, moduleIds), "moduleId", "roleCode");
        addRows(definitions, "flow-organize", byModules(flowOrganizes, moduleIds), "moduleId", "roleCode");
        addRows(definitions, "flow-stage", byModules(flowStages, moduleIds), "moduleId", "stageCode");
        addRows(definitions, "flow-variable", byModules(flowVariables, moduleIds), "moduleId", "varName");
        addRows(definitions, "data-scope", byModules(scopes, moduleIds), "optScopeCode");
        addRows(definitions, "i18n", messages.listObjectsByProperties(Map.of("applicationId", id)), "applicationId", "msgKey");

        // select *显式包括LOB与删除标识，避免DAO默认列表只带摘要而悄悄丢正文。
        if (snapshotType != ProjectSnapshotRequest.SnapshotType.RELEASE) {
            for (Object value : safe(pageDrafts.listObjectsBySql("select * from F_PAGE_DRAFT where APPLICATION_ID = ?", new Object[]{id})))
                add(definitions, "page", "DRAFT", "0", null, "PROJECT", entity(value), "pageId");
        } else for (PageDefine value : safe(pages.listObjectsBySql("select * from F_PAGE_DEFINE where APPLICATION_ID = ?", new Object[]{id}))) {
            if (!PagePublicationDigest.hasDefinition(value)) {
                unavailable(diagnostics, "page_not_published", "WARN", "page", "pageId", value.getPageId()); continue;
            }
            add(definitions, "page", "PUBLISHED", PagePublicationDigest.digest(value), null, "PROJECT", entity(value), "pageId");
        }
        if (snapshotType != ProjectSnapshotRequest.SnapshotType.RELEASE) {
            for (Object value : safe(apiDrafts.listObjectsBySql("select * from F_OPT_API_DRAFT where APPLICATION_ID = ?", new Object[]{id}))) {
                JSONObject body = entity(value); excludeSchedulingReceipts(body, "api", "optApiId", diagnostics);
                add(definitions, "api", "DRAFT", "0", "api", "PROJECT", body, "optApiId");
            }
        } else for (OptApiInfo value : safe(apis.listObjectsBySql("select * from F_OPT_API_INFO where APPLICATION_ID = ?", new Object[]{id}))) {
            if (!ApiPublicationDigest.hasDefinition(value)) {
                unavailable(diagnostics, "api_not_published", "WARN", "api", "optApiId", value.getOptApiId()); continue;
            }
            JSONObject body = entity(value); excludeSchedulingReceipts(body, "api", "optApiId", diagnostics);
            add(definitions, "api", "PUBLISHED", ApiPublicationDigest.digest(value), "api", "PROJECT", body, "optApiId");
        }
        Map<String, FlowInfo> selectedFlows = new TreeMap<>();
        for (FlowInfo value : safe(flows.listObjectsBySql("select * from F_FLOW_DEFINE where APPLICATION_ID = ?", new Object[]{id}))) {
            if (Boolean.TRUE.equals(value.isDeleted())) {
                unavailable(diagnostics, "definition_deleted", "INFO", "flow", "flowCode", value.getFlowCode()); continue;
            }
            int version = value.getFlowVersion() == null ? -1 : value.getFlowVersion();
            if (version < 0) { diagnostic(diagnostics, "flow_version_invalid", "ERROR", "flow", "flowCode", value.getFlowCode()); continue; }
            if (snapshotType != ProjectSnapshotRequest.SnapshotType.RELEASE && version != 0) continue;
            FlowInfo selected = selectedFlows.get(value.getFlowCode());
            if (selected == null || selected.getFlowVersion() < version) selectedFlows.put(value.getFlowCode(), value);
        }
        for (FlowInfo value : selectedFlows.values()) {
            int version = value.getFlowVersion();
            FlowInfo full = flows.getFlowDefineWithReferencesById(value.getFlowCode(), version);
            if (full == null) { diagnostic(diagnostics, "flow_definition_missing", "ERROR", "flow", "flowCode", value.getFlowCode()); continue; }
            JSONObject body = flowBody(full);
            add(definitions, "flow", version == 0 ? "DRAFT" : "PUBLISHED", Integer.toString(version), "flow", "PROJECT", body, "flowCode");
        }

        JSONObject workspace = JSONObject.of("version", 1, "applicationId", id, "nodes", new JSONArray(), "tombstones", new JSONArray());
        Set<String> draftTableIds = new LinkedHashSet<>();
        Set<String> metadataTableIds = new LinkedHashSet<>();
        Set<String> metadataRelationIds = new LinkedHashSet<>();
        for (ApplicationDocument value : safe(documents.listDocumentsWithContent(id, null))) {
            if (Boolean.TRUE.equals(value.isDeleted())) {
                unavailable(diagnostics, "definition_deleted", "INFO", "document",
                        JSONObject.of("docId", value.getDocId()),
                        JSONObject.of("docType", value.getDocType(), "docId", value.getDocId()));
                continue;
            }
            if (!ApplicationDocument.isFileDocType(value.getDocType())
                    && !ApplicationDocument.DOC_TYPE_WORKSPACE.equals(value.getDocType())) continue;
            JSONObject body = entity(value);
            if (ApplicationDocument.DOC_TYPE_WORKSPACE.equals(value.getDocType())) {
                JSONObject stored = parse(value.getDocContent(), diagnostics, value.getDocType(), value.getDocId());
                JSONObject tree = stored == null ? null : stored.getJSONObject("fileTree");
                if (tree != null) {
                    workspace = JSON.parseObject(JSON.toJSONString(tree, JSONWriter.Feature.WriteMapNullValue));
                    if (workspace.getJSONArray("nodes") == null) workspace.put("nodes", new JSONArray());
                    // 仅读取路径索引；原生docContent（含原outer封套和字符串空白）保持不变。
                } else diagnostic(diagnostics, "workspace_invalid", "ERROR",
                        "document", JSONObject.of("docId", value.getDocId()),
                        "document", JSONObject.of("docType", value.getDocType(), "docId", value.getDocId()));
                add(definitions, "document", "CURRENT", null, null, "PROJECT", body, "docId");
            } else {
                String docType = value.getDocType();
                add(definitions, "document", "CURRENT", ApplicationDocument.DOC_TYPE_ONTOLOGY.equals(docType) ? "0" : null,
                        docType, "PROJECT", body, "docId");
            }
        }
        if (definitions.stream().noneMatch(value -> "document".equals(value.kind())
                && ApplicationDocument.DOC_TYPE_WORKSPACE.equals(value.body().getString("docType")))) {
            diagnostic(diagnostics, "workspace_missing", "WARN",
                    "application", JSONObject.of("applicationId", id),
                    "document", JSONObject.of("docType", ApplicationDocument.DOC_TYPE_WORKSPACE));
        }

        List<RoleInfo> projectRoles = safe(roles.listObjectsBySql("select * from F_ROLE_INFO where APPLICATION_ID=? and (TOP_UNIT=? or TOP_UNIT is null)",
                new Object[]{id, application.getTopUnit()}));
        addRows(definitions, "role", projectRoles, "roleCode");
        String powerSql = "select rp.* from F_ROLE_POWER rp where exists (select 1 from F_ROLE_INFO r where r.ROLE_CODE=rp.ROLE_CODE and r.APPLICATION_ID=? and (r.TOP_UNIT=? or r.TOP_UNIT is null)) or (rp.POWER_TYPE='A' and (exists "
                + "(select 1 from F_OPT_API_DRAFT d where d.OPT_API_ID=rp.OPT_API_ID and d.APPLICATION_ID=?) or exists "
                + "(select 1 from F_OPT_API_INFO p where p.OPT_API_ID=rp.OPT_API_ID and p.APPLICATION_ID=?))) or "
                + "(rp.POWER_TYPE='M' and exists (select 1 from F_MODULE_INFO m where m.MODULE_ID=rp.OPT_API_ID and m.APPLICATION_ID=?))";
        for (Object value : safe(powers.listObjectsBySql(powerSql, new Object[]{id, application.getTopUnit(), id, id, id}))) {
            JSONObject body = entity(value);
            add(definitions, "role", "CURRENT", null, null, "PROJECT", body, "roleCode", "optApiId");
            String roleCode = body.getString("roleCode");
            if (projectRoles.stream().noneMatch(role -> roleCode.equals(role.getRoleCode()))) {
                RoleInfo external = roles.getObjectById(roleCode);
                if (external != null && ("F".equals(external.getRoleType()) && "system".equals(external.getTopUnit()) || "D".equals(external.getRoleType())
                        && Objects.equals(application.getTopUnit(), external.getTopUnit())) && definitions.stream().noneMatch(definition -> "role".equals(definition.kind())
                        && definition.sourceKey().size() == 1 && roleCode.equals(definition.sourceKey().getString("roleCode"))))
                    add(definitions, "role", "CURRENT", null, null, "TENANT", entity(external), "roleCode");
            }
        }

        Set<String> authorizedServices = new LinkedHashSet<>();
        for (ApplicationResources binding : safe(bindings.listObjectsByProperties(Map.of("applicationId", id)))) {
            add(definitions, "resource-binding", "CURRENT", null, null, "PROJECT", entity(binding), "applicationId", "resourceId");
            String resourceId = binding.getResourceId();
            JSONObject bindingKey = JSONObject.of("applicationId", id, "resourceId", resourceId);
            switch (StringUtils.defaultString(binding.getResourceType())) {
                case "1" -> {
                    DataService service = services.getObjectById(resourceId);
                    if (service == null) {
                        diagnostic(diagnostics, "resource_missing", "ERROR", "resource-binding", bindingKey,
                                "service", JSONObject.of("serviceId", resourceId));
                        break;
                    }
                    if (!Objects.equals(application.getTopUnit(), service.getTopUnit())) {
                        diagnostic(diagnostics, "resource_unauthorized", "ERROR", "resource-binding", bindingKey,
                                "service", JSONObject.of("serviceId", resourceId));
                        break;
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
                    if (catalog == null) {
                        diagnostic(diagnostics, "resource_missing", "ERROR", "resource-binding", bindingKey,
                                "catalog", JSONObject.of("catalogCode", resourceId));
                        break;
                    }
                    if (!Objects.equals(application.getTopUnit(), catalog.getTopUnit())
                            && !("system".equals(catalog.getTopUnit()) && Set.of("F", "S").contains(StringUtils.defaultString(catalog.getCatalogStyle())))) {
                        diagnostic(diagnostics, "resource_unauthorized", "ERROR", "resource-binding", bindingKey,
                                "catalog", JSONObject.of("catalogCode", resourceId));
                        break;
                    }
                    JSONObject body = entity(catalog);
                    body.put("dataDictionaries", orderedRows(dictionaries.listObjectsByProperties(Map.of("catalogCode", resourceId)), "dataOrder", "dataCode"));
                    add(definitions, "catalog", "CURRENT", null, null, "TENANT", body, "catalogCode");
                }
                case "3" -> addResource(definitions, diagnostics, "rule", rules.getObjectById(resourceId), "ruleId",
                        resourceId, application.getTopUnit(), "resource-binding", bindingKey);
                case "4" -> addResource(definitions, diagnostics, "formula", formulas.getObjectById(resourceId), "formulaCode",
                        resourceId, application.getTopUnit(), "resource-binding", bindingKey);
                default -> diagnostic(diagnostics, "resource_type_invalid", "ERROR", "resource-binding", bindingKey,
                        "resource-binding", JSONObject.of("resourceId", resourceId));
            }
        }

        if (snapshotType == ProjectSnapshotRequest.SnapshotType.RELEASE)
        for (OntologyDefine value : safe(ontologies.listObjectsByProperties(Map.of("applicationId", id)))) {
            if (!OntologyDefine.PUBLISH_STATE_PUBLISHED.equals(value.getPublishState())) continue;
            JSONObject body = entity(value);
            JSONArray evidence = entityRows(ontologyDependencies.listObjectsByProperties(
                    Map.of("ontologyId", value.getOntologyId(), "version", value.getVersion())));
            evidence.sort(Comparator.comparing(row -> new String(ProjectArchiveSupport.canonicalBytes(row), java.nio.charset.StandardCharsets.UTF_8)));
            body.put("dependencyEvidence", evidence);
            add(definitions, "ontology", "PUBLISHED",
                    value.getVersion().toString(), null, "PROJECT", body, "ontologyId");
        }
        // 表无applicationId；只从本项目ER/接口已声明引用收集，不能遍历共享服务全部表。
        for (SnapshotDefinition definition : discoveryDefinitions(definitions, snapshotType)) {
            for (SnapshotReference reference : ProjectSnapshotReferences.extract(definition)) {
                if ("table".equals(reference.kind())) {
                    if (!reference.path().contains(".sources.draft")) metadataTableIds.add(reference.sourceKey().getString("tableId"));
                    else if (snapshotType == ProjectSnapshotRequest.SnapshotType.DRAFT) draftTableIds.add(reference.sourceKey().getString("tableId"));
                }
                if ("relation".equals(reference.kind())) metadataRelationIds.add(reference.sourceKey().getString("relationId"));
            }
        }
        // 只读取本项目ER显式声明的正式关联；不能从表反向扫描整个共享服务的关联图。
        for (String relationId : metadataRelationIds) {
            MetaRelation relation = relations.getObjectById(relationId);
            if (relation == null) { diagnostic(diagnostics, "relation_missing", "ERROR", "relation", "relationId", relationId); continue; }
            MetaTable parent = tables.getObjectById(relation.getParentTableId());
            MetaTable child = tables.getObjectById(relation.getChildTableId());
            if (parent == null || child == null || !authorizedServices.contains(parent.getServiceId())
                    || !authorizedServices.contains(child.getServiceId())) {
                diagnostic(diagnostics, "relation_unauthorized", "ERROR", "relation", "relationId", relationId); continue;
            }
            add(definitions, "relation", "FORMAL_BASELINE", null, null, "PROJECT", entity(relation), "relationId");
            metadataTableIds.add(parent.getTableId()); metadataTableIds.add(child.getTableId());
        }
        for (String tableId : draftTableIds) {
            TableStruct table = tableDrafts.getObjectById(tableId);
            if (table == null) { diagnostic(diagnostics, "table_missing", "ERROR", "table", "tableId", tableId); continue; }
            if (!authorizedServices.contains(table.getServiceId())) { diagnostic(diagnostics, "table_unauthorized", "ERROR", "table", "tableId", tableId); continue; }
            add(definitions, "table", "DRAFT", "0", null, "PROJECT", entity(table), "tableId");
        }
        Set<String> visitedTables = new HashSet<>();
        Deque<String> pendingTables = new ArrayDeque<>(metadataTableIds);
        while (!pendingTables.isEmpty()) {
            String tableId = pendingTables.removeFirst();
            if (!visitedTables.add(tableId)) continue;
            MetaTable table = tables.getObjectById(tableId);
            if (table == null) { diagnostic(diagnostics, "table_missing", "ERROR", "table", "tableId", tableId); continue; }
            if (!authorizedServices.contains(table.getServiceId())) { diagnostic(diagnostics, "table_unauthorized", "ERROR", "table", "tableId", tableId); continue; }
            JSONObject body = entity(table);
            body.put("columns", orderedRows(columns.listObjectsByProperties(Map.of("tableId", tableId)), "columnOrder", "columnName"));
            add(definitions, "table", "FORMAL_BASELINE", null, null, "PROJECT", body, "tableId");
        }
        // 规则/字典/表达式可以直接被当前设计引用；只按明确ID读取并验证归属，不枚举整个租户。
        Set<String> knownResources = new HashSet<>();
        for (SnapshotDefinition definition : definitions) knownResources.add(definition.token());
        for (SnapshotDefinition definition : discoveryDefinitions(definitions, snapshotType)) {
            for (SnapshotReference reference : ProjectSnapshotReferences.extract(definition)) {
                if (!Set.of("catalog", "rule", "formula").contains(reference.kind()) || !knownResources.add(reference.token())) continue;
                String resourceId = reference.sourceKey().values().iterator().next().toString();
                if ("catalog".equals(reference.kind())) {
                    DataCatalog catalog = catalogs.getObjectById(resourceId);
                    if (catalog == null) {
                        diagnostic(diagnostics, "resource_missing", "ERROR", definition.kind(), definition.sourceKey(),
                                "catalog", JSONObject.of("catalogCode", resourceId));
                        continue;
                    }
                    if (!Objects.equals(application.getTopUnit(), catalog.getTopUnit())
                            && !("system".equals(catalog.getTopUnit()) && Set.of("F", "S").contains(StringUtils.defaultString(catalog.getCatalogStyle())))) {
                        diagnostic(diagnostics, "resource_unauthorized", "ERROR", definition.kind(), definition.sourceKey(),
                                "catalog", JSONObject.of("catalogCode", resourceId));
                        continue;
                    }
                    JSONObject body = entity(catalog);
                    body.put("dataDictionaries", orderedRows(dictionaries.listObjectsByProperties(Map.of("catalogCode", resourceId)), "dataOrder", "dataCode"));
                    add(definitions, "catalog", "CURRENT", null, null, "TENANT", body, "catalogCode");
                } else if ("rule".equals(reference.kind()))
                    addResource(definitions, diagnostics, "rule", rules.getObjectById(resourceId), "ruleId", resourceId,
                            application.getTopUnit(), definition.kind(), definition.sourceKey());
                else addResource(definitions, diagnostics, "formula", formulas.getObjectById(resourceId), "formulaCode", resourceId,
                        application.getTopUnit(), definition.kind(), definition.sourceKey());
            }
        }
        // 流程RO办理角色可能没有RolePower；仅按已声明ID载入可授权角色描述，不扫租户角色/成员。
        Set<String> knownRoleIds = new HashSet<>();
        for (SnapshotDefinition definition : definitions) if ("role".equals(definition.kind()) && definition.sourceKey().size() == 1)
            knownRoleIds.add(definition.sourceKey().getString("roleCode"));
        for (SnapshotDefinition definition : discoveryDefinitions(definitions, snapshotType)) {
            for (SnapshotReference reference : ProjectSnapshotReferences.extract(definition)) {
                if (!"role".equals(reference.kind())) continue;
                String roleId = reference.sourceKey().getString("roleCode");
                if (!knownRoleIds.add(roleId)) continue;
                RoleInfo role = roles.getObjectById(roleId);
                boolean projectRole = role != null && "S".equals(role.getRoleType())
                        && Objects.equals(id, role.getApplicationId()) && Objects.equals(application.getTopUnit(), role.getTopUnit());
                boolean externalRole = role != null && ("D".equals(role.getRoleType()) && Objects.equals(application.getTopUnit(), role.getTopUnit())
                        || "F".equals(role.getRoleType()) && "system".equals(role.getTopUnit()));
                if (projectRole || externalRole)
                    add(definitions, "role", "CURRENT", null, null, projectRole ? "PROJECT" : "TENANT", entity(role), "roleCode");
            }
        }
        if (snapshotType != ProjectSnapshotRequest.SnapshotType.DRAFT) {
            Map<String, JSONObject> metadata = new LinkedHashMap<>();
            List<JSONObject> capturedRelations = new ArrayList<>(), capturedServices = new ArrayList<>();
            for (SnapshotDefinition definition : definitions) {
                if ("table".equals(definition.kind()) && "FORMAL_BASELINE".equals(definition.state()))
                    metadata.put(definition.sourceKey().getString("tableId"), definition.body());
                if ("relation".equals(definition.kind())) capturedRelations.add(definition.body());
                if ("service".equals(definition.kind())) capturedServices.add(definition.body());
            }
            for (SnapshotDefinition definition : definitions) {
                if (!"document".equals(definition.kind()) || !ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(definition.body().getString("docType"))) continue;
                String content = definition.body().getString("docContent");
                if (content == null || !JSON.isValid(content)) continue; // The native JSON boundary reports malformed storage.
                Object parsed = JSON.parse(content);
                JSONObject projected = ProjectExchangeTableDesign.project(parsed instanceof JSONObject value ? value : null,
                        metadata, capturedRelations, capturedServices);
                definition.body().put("docContent", JSON.toJSONString(projected, JSONWriter.Feature.WriteMapNullValue));
                diagnostic(diagnostics, "table_design_metadata_projection", "INFO",
                        "document", definition.sourceKey(), "document",
                        JSONObject.of("docType", ApplicationDocument.DOC_TYPE_TABLE_DESIGN,
                                "docId", definition.sourceKey().getString("docId")));
            }
            diagnostic(diagnostics, "metadata_reference_scope", "INFO", "application", "applicationId", id);
        }
        initializeCatalogSourceIds(application, definitions);
        return new LoadedProject(application, workspace, definitions, diagnostics);
    }

    /** Shared catalogs use the same database ordering as import, regardless of discovery order. */
    private void initializeCatalogSourceIds(ApplicationInfo application, List<SnapshotDefinition> definitions) {
        Map<String, SnapshotDefinition> missing = new TreeMap<>();
        for (SnapshotDefinition definition : definitions) if ("catalog".equals(definition.kind()) && definition.body().get("sourceId") == null)
            missing.put(definition.sourceKey().getString("catalogCode"), definition);
        if (missing.isEmpty()) return;
        List<DataCatalog> locked = catalogs.lockCatalogs(new ArrayList<>(missing.keySet()));
        if (locked.size() != missing.size()) throw objectError("object_unavailable");
        for (DataCatalog catalog : locked) {
            if (!Objects.equals(application.getTopUnit(), catalog.getTopUnit())
                    && !("system".equals(catalog.getTopUnit()) && Set.of("F", "S").contains(StringUtils.defaultString(catalog.getCatalogStyle()))))
                throw objectError("object_unavailable");
            if (catalog.getSourceId() == null) {
                catalogs.initializeSourceId(catalog.getCatalogCode());
                catalog.setSourceId(catalog.getCatalogCode());
            }
            missing.get(catalog.getCatalogCode()).body().put("sourceId", catalog.getSourceId());
        }
    }

    private static List<SnapshotDefinition> discoveryDefinitions(List<SnapshotDefinition> values, ProjectSnapshotRequest.SnapshotType type) {
        Map<String, List<SnapshotDefinition>> candidates = new LinkedHashMap<>();
        for (SnapshotDefinition value : values) candidates.computeIfAbsent(value.token(), ignored -> new ArrayList<>()).add(value);
        List<SnapshotDefinition> result = new ArrayList<>();
        for (List<SnapshotDefinition> definitions : candidates.values()) result.addAll(ProjectSnapshotManagerImpl.defaultDefinitions(definitions, type));
        return result;
    }

    private static void addResource(List<SnapshotDefinition> target, JSONArray diagnostics, String kind, Object value,
                                    String key, String id, String topUnit, String ownerKind, JSONObject ownerKey) {
        if (value == null)
            diagnostic(diagnostics, "resource_missing", "ERROR", ownerKind, ownerKey, kind, JSONObject.of(key, id));
        else {
            JSONObject body = entity(value);
            // 既有DataCheckRuleManager.listRulesByIdsForExecution明确允许system公共规则；表达式仍限真实租户。
            if (!Objects.equals(topUnit, body.getString("topUnit")) && !("rule".equals(kind) && "system".equals(body.getString("topUnit"))))
                diagnostic(diagnostics, "resource_unauthorized", "ERROR", ownerKind, ownerKey, kind, JSONObject.of(key, id));
            else add(target, kind, "CURRENT", null, null, "TENANT", body, key);
        }
    }
    static JSONObject applicationSetup(ApplicationInfo application) {
        JSONObject original = application.getAppSetUp();
        return original == null ? null : entity(original);
    }
    private static List<?> byModules(BaseDaoImpl<?, ?> dao, List<String> ids) {
        if (ids.isEmpty()) return List.of();
        return dao.listObjectsBySql("select * from " + dao.getPoClass().getAnnotation(jakarta.persistence.Table.class).name()
                + " where MODULE_ID in (" + String.join(",", Collections.nCopies(ids.size(), "?")) + ")", ids.toArray());
    }
    private static void addRows(List<SnapshotDefinition> target, String kind, List<?> rows, String... keys) {
        for (Object value : safe(rows)) add(target, kind, "CURRENT", null, null, "PROJECT", entity(value), keys);
    }
    private static void add(List<SnapshotDefinition> target, String kind, String state, String version, String docType,
                            String scope, JSONObject body, String... keys) {
        JSONObject source = new JSONObject();
        for (String key : keys) {
            String value = body.getString(key);
            if (value == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.project_snapshot.source_key_missing", kind, key));
            source.put(key, value);
        }
        target.add(new SnapshotDefinition(kind, source, state, version, docType, scope, body));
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
                JSONObject sourceKey = JSONObject.of(keyField, body.getString(keyField));
                JSONObject diagnostic = JSONObject.of("code", "snapshot.scheduling_runtime_receipt_excluded", "severity", "INFO",
                        "message", I18nSupport.getMessage("snapshot.diagnostic.scheduling_runtime_receipt_excluded"),
                        "objectKey", ProjectArchiveSupport.objectKey(kind, sourceKey), "sourceKey", sourceKey,
                        "subject", subject(kind, sourceKey), "referencePath", "$." + field);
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
    private static JSONObject parse(String text, JSONArray diagnostics, String docType, String id) {
        try { return JSON.parseObject(text); }
        catch (RuntimeException error) {
            diagnostic(diagnostics, "document_invalid", "ERROR",
                    "document", JSONObject.of("docId", id),
                    "document", JSONObject.of("docType", docType, "docId", id));
            return null;
        }
    }

    static void diagnoseCommonModules(JSONArray diagnostics, String applicationId, List<ModuleInfo> modules) {
        List<ModuleInfo> commonModules = safe(modules).stream().filter(module -> "C".equals(module.getModuleType())
                        && applicationId.equals(module.getApplicationId()))
                .toList();
        if (commonModules.isEmpty()) {
            diagnostic(diagnostics, "common_module_missing", "ERROR",
                    "application", JSONObject.of("applicationId", applicationId),
                    "module", JSONObject.of("moduleId", ModuleInfo.commonModuleId(applicationId)));
        } else if (commonModules.size() > 1) {
            diagnostic(diagnostics, "common_module_ambiguous", "ERROR",
                    "application", JSONObject.of("applicationId", applicationId),
                    "module", JSONObject.of("moduleIds", commonModules.stream()
                            .map(ModuleInfo::getModuleId).sorted().toList()));
        }
    }

    static void diagnostic(JSONArray target, String code, String severity, String kind, String field, String id) {
        JSONObject sourceKey = JSONObject.of(field, id);
        diagnostic(target, code, severity, kind, sourceKey, kind, sourceKey);
    }

    private static void diagnostic(JSONArray target, String code, String severity,
                                   String ownerKind, JSONObject ownerKey, String subjectKind, JSONObject subjectKey) {
        JSONObject diagnostic = JSONObject.of("code", "snapshot." + code, "severity", severity,
                "message", I18nSupport.getMessage("snapshot.diagnostic." + code),
                "objectKey", ProjectArchiveSupport.objectKey(ownerKind, ownerKey), "sourceKey", ownerKey,
                "subject", subject(subjectKind, subjectKey));
        if (!target.contains(diagnostic)) target.add(diagnostic);
    }

    private static JSONObject subject(String kind, JSONObject key) {
        return JSONObject.of("kind", kind, "key", key);
    }

    private static void unavailable(JSONArray target, String code, String severity, String kind, String field, String id) {
        JSONObject sourceKey = JSONObject.of(field, id);
        unavailable(target, code, severity, kind, sourceKey, sourceKey);
    }

    private static void unavailable(JSONArray target, String code, String severity, String kind,
                                    JSONObject sourceKey, JSONObject subjectKey) {
        JSONObject value = JSONObject.of("code", "snapshot." + code, "severity", severity,
                "message", I18nSupport.getMessage("snapshot.diagnostic." + code),
                "objectKey", ProjectArchiveSupport.objectKey(kind, sourceKey), "sourceKey", sourceKey,
                "subject", subject(kind, subjectKey), "unavailableDefinition", true);
        if (!target.contains(value)) target.add(value);
    }
    private static <T> List<T> safe(List<T> values) { return values == null ? List.of() : values; }
}

record LoadedProject(ApplicationInfo application, JSONObject workspace, List<SnapshotDefinition> definitions, JSONArray diagnostics) { }

record SnapshotDefinition(String kind, JSONObject sourceKey, String state, String version, String docType, String scope, JSONObject body) {
    JSONObject objectKey() { return ProjectArchiveSupport.objectKey(kind, sourceKey); }
    String token() { return kind + ":" + objectKey().getString("portableKey"); }
}

record SnapshotReference(String kind, JSONObject sourceKey, String path, String dependencyType, boolean required) {
    JSONObject objectKey() { return ProjectArchiveSupport.objectKey(kind, sourceKey); }
    String token() { return kind + ":" + objectKey().getString("portableKey"); }
}
