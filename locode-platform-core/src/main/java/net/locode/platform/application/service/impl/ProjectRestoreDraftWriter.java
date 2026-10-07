package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.common.ObjectException;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.jsonmaptable.JsonObjectDao;
import com.centit.support.database.orm.JpaMetadata;
import com.centit.support.database.orm.OrmUtils;
import com.centit.support.database.orm.TableMapInfo;
import net.locode.platform.application.dao.*;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.*;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ProjectRestoreApplyManager.Change;
import net.locode.platform.application.service.ProjectRestoreApplyManager.Decision;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.utils.ApplicationConfigurationFields;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.dde.dao.*;
import net.locode.platform.dde.po.*;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.page.dao.*;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.resource.dao.*;
import net.locode.platform.resource.po.*;
import net.locode.platform.system.dao.RoleInfoDao;
import net.locode.platform.system.dao.UserRoleDao;
import net.locode.platform.system.po.RoleInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.po.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.util.*;

/** 原键平台研发写入；不调用跨项目转换、级联运行删除、结构发布或业务库服务。 */
@Component
public class ProjectRestoreDraftWriter {
    @Autowired private ApplicationInfoDao applications;
    @Autowired private ApplicationResourcesDao resources;
    @Autowired private ModuleInfoDao modules;
    @Autowired private PageDraftDao pages;
    @Autowired private PageDefineDao publishedPages;
    @Autowired private OptApiDraftDao apis;
    @Autowired private OptApiInfoDao publishedApis;
    @Autowired private FlowInfoDao flows;
    @Autowired private ApplicationDocumentDao documents;
    @Autowired private OntologyDefineDao ontologies;
    @Autowired private RoleInfoDao roles;
    @Autowired private UserRoleDao userRoles;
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
    @Autowired private ProjectWriteGateManager gate;
    @Autowired private ApplicationRuntimePageValidator runtimePageValidator;

    static final Set<String> SETUP_FIELDS = ApplicationConfigurationFields.RUNTIME_FIELDS;

    /** Full native columns for Restore protection comparison, including nested JSON nulls. */
    Map<TypedKey, JSONObject> loadBusinessBodies(Collection<TypedKey> keys, boolean currentRead) {
        Map<Class<?>, List<TypedKey>> grouped = new LinkedHashMap<>();
        for (TypedKey key : keys) grouped.computeIfAbsent(domain(key).type(), ignored -> new ArrayList<>()).add(key);
        Map<TypedKey, JSONObject> result = new LinkedHashMap<>();
        for (List<TypedKey> group : grouped.values()) {
            Domain domain = domain(group.get(0));
            ProjectImportNativeKeys.load(domain.dao(), group, domain.fields(), currentRead).rows().forEach((key, rows) -> {
                List<JSONObject> current = "flow".equals(key.kind()) ? rows.stream().filter(row -> "0".equals(row.getString("flowVersion"))).toList() : rows;
                if (current.size() != 1) throw blocked("PROTECTION_CONTENT_CHANGED", key);
                JSONObject body = current.get(0);
                if ("flow".equals(key.kind())) {
                    FlowInfo full = flows.getFlowDefineWithReferencesById(key.key().getString("flowCode"), 0);
                    if (full == null) throw blocked("PROTECTION_CONTENT_CHANGED", key);
                    body.put("nodeList", full.getNodeList().stream().map(ProjectImportNativeKeys::entity).toList());
                    body.put("transList", full.getTransList().stream().map(ProjectImportNativeKeys::entity).toList());
                }
                result.put(key, body);
            });
        }
        return Map.copyOf(result);
    }

    /** 项目行锁之后锁原键和待移除保护引用；共享资源锁由统一verifier更早执行。 */
    public void lockRows(ApplicationInfo application, Collection<TypedKey> keys) {
        gate.requireScope(application.getApplicationId(), ProjectWriteGateManager.WriteMode.VERSION);
        for (String kind : List.of("module", "page", "api", "flow", "document", "role", "data-scope", "flow-role", "flow-organize", "flow-stage", "flow-variable", "i18n", "resource-binding", "table")) {
            for (boolean power : List.of(false, true)) {
                List<TypedKey> selected = keys.stream().filter(value -> kind.equals(value.kind()) && ("role".equals(kind) && value.key().containsKey("optApiId")) == power).toList();
                if (!selected.isEmpty()) { Domain domain = domain(selected.get(0)); ProjectImportNativeKeys.load(domain.dao(), selected, domain.fields(), true); }
            }
        }
    }

    public void assertSafeChanges(ApplicationInfo application, List<Change> changes, Map<TypedKey, ProjectImportDefinition> desired, UserInfo user, boolean lock) {
        if (lock) gate.requireScope(application.getApplicationId(), ProjectWriteGateManager.WriteMode.VERSION);
        Set<TypedKey> removed = new HashSet<>(); changes.stream().filter(value -> value.decision() == Decision.REMOVE).forEach(value -> removed.add(value.objectKey()));
        JSONObject effectiveSetup = application.getAppSetUp();
        for (Change change : changes) if ("application".equals(change.objectKey().kind()) && change.decision() != Decision.REUSE) {
            ProjectImportDefinition source = desired.get(change.objectKey());
            if (source != null) effectiveSetup = source.body().getJSONObject("appSetUp");
        }
        ApplicationConfigurationFields.validateRuntimePatch(effectiveSetup);
        for (Map.Entry<String, String> binding : ApplicationConfigurationFields.platformPageBindings(effectiveSetup).entrySet()) {
            TypedKey key = TypedKey.of("page", JSONObject.of("pageId", binding.getValue()));
            if (removed.contains(key)) throw blocked("APPLICATION_PAGE_BINDING_REMOVED", key);
            ProjectImportDefinition planned = desired.get(key);
            if (planned != null) {
                JSONObject plannedBody = planned.body();
                if (!application.getApplicationId().equals(plannedBody.getString("applicationId")) || Boolean.TRUE.equals(plannedBody.get("deleted"))
                        || "T".equals(plannedBody.get("deleted"))) throw blocked("APPLICATION_PAGE_BINDING_INVALID", key);
            } else {
                PageDraft existing = pages.getObjectById(binding.getValue());
                net.locode.platform.page.po.PageDefine formal = existing == null ? publishedPages.getObjectById(binding.getValue()) : null;
                if (existing != null ? !application.getApplicationId().equals(existing.getApplicationId()) || Boolean.TRUE.equals(existing.isDeleted())
                        : formal == null || !application.getApplicationId().equals(formal.getApplicationId()) || Boolean.TRUE.equals(formal.isDeleted())) throw blocked("APPLICATION_PAGE_BINDING_INVALID", key);
            }
        }
        for (Change change : changes) {
            if (change.decision() == Decision.REUSE) continue;
            TypedKey key = change.objectKey(); String suffix = lock ? " for update" : "";
            if ("role".equals(key.kind()) && key.key().size() == 1 && change.decision() == Decision.REMOVE) {
                String role = key.key().getString("roleCode");
                if (!safe(userRoles.listObjectsBySql("select * from F_USER_ROLE where ROLE_CODE=? order by USER_CODE" + suffix, new Object[]{role})).isEmpty()) throw blocked("ROLE_HAS_USER_ASSIGNMENT", key);
                for (RolePower power : safe(powers.listObjectsBySql("select * from F_ROLE_POWER where ROLE_CODE=? order by OPT_API_ID" + suffix, new Object[]{role}))) {
                    if (!removed.contains(TypedKey.of("role", JSONObject.of("roleCode", role, "optApiId", power.getOptApiId())))) throw blocked("ROLE_HAS_PRESERVED_PERMISSION", key);
                }
            }
            if ("module".equals(key.kind()) && change.decision() == Decision.REMOVE) {
                String module = key.key().getString("moduleId");
                ModuleInfo common = modules.getCommonModule(application.getApplicationId());
                if (common != null && common.getModuleId().equals(module)) throw blocked("COMMON_MODULE_REMOVAL", key);
                if (!safe(publishedPages.listObjectsBySql("select * from F_PAGE_DEFINE where MODULE_ID=?" + suffix, new Object[]{module})).isEmpty()
                        || !safe(publishedApis.listObjectsBySql("select * from F_OPT_API_INFO where MODULE_ID=?" + suffix, new Object[]{module})).isEmpty()
                        || !safe(flows.listObjectsBySql("select * from F_FLOW_DEFINE where MODULE_ID=? and FLOW_VERSION>0" + suffix, new Object[]{module})).isEmpty()
                        || !safe(ontologies.listObjectsBySql("select * from F_ONTOLOGY_DEFINE where MODULE_ID=?" + suffix, new Object[]{module})).isEmpty()) throw blocked("MODULE_HAS_FORMAL_DEFINITION", key);
            }
            if ("table".equals(key.kind())) {
                TableStruct existing = lock ? tables.lockById(key.key().getString("tableId")) : tables.getObjectById(key.key().getString("tableId"));
                ProjectImportDefinition source = desired.get(key); String service = source == null ? existing == null ? null : existing.getServiceId() : source.body().getString("serviceId");
                if (service == null) throw blocked("TABLE_SERVICE_UNPROVEN", key);
                resourcePermissions.assertDataServicePower(service, user.getUserCode());
                // 表草稿没有applicationId。其他项目同服务时不能证明本次全量替换不会影响共享staging。
                for (ApplicationResources binding : safe(resources.listObjectsBySql("select * from F_APPLICATION_RESOURCES where RESOURCE_ID=? order by APPLICATION_ID" + suffix, new Object[]{service})))
                    if (!application.getApplicationId().equals(binding.getApplicationId())) throw blocked("TABLE_EXCLUSIVE_SCOPE_UNPROVEN", key);
                if (existing != null && source != null && !Objects.equals(existing.getServiceId(), service)) throw blocked("TABLE_SERVICE_CHANGE", key);
                if (source != null && existing != null && !Objects.equals(existing.getTableName(), source.body().getString("tableName"))
                        && formalTables.getMetaTableByName(existing.getServiceId(), existing.getTableName()) != null) throw blocked("TABLE_FORMAL_RENAME", key);
                if (source != null) {
                    TableStruct named = tables.getTableByName(service, source.body().getString("tableName"));
                    if (named != null && !key.key().getString("tableId").equals(named.getTableId())) throw blocked("TABLE_NAME_OCCUPIED", key);
                }
            }
            if ("resource-binding".equals(key.kind()) && change.decision() != Decision.REMOVE) SecurityMetadata.assertResourceAdmin(application.getTopUnit(), user.getUserCode());
        }
    }

    /** 应用行可能先写入；在同一事务所有页面写入完成之后再检查实际绑定。 */
    public void validateRuntimePages(ApplicationInfo application) {
        ApplicationInfo actual = applications.getApplicationForUpdate(application.getApplicationId());
        runtimePageValidator.validate(application.getApplicationId(), actual.getAppSetUp());
    }

    public void write(ApplicationInfo application, ProjectImportDefinition source, UserInfo user) {
        gate.requireScope(application.getApplicationId(), ProjectWriteGateManager.WriteMode.VERSION);
        JSONObject body = source.body(); TypedKey key = source.sourceKey();
        if ("application".equals(key.kind())) { writeApplication(application, body, user); return; }
        if (Set.of("directory", "file-node").contains(key.kind())) return; // 一次workspace原生树替换。
        if ("document".equals(key.kind()) && ApplicationDocument.DOC_TYPE_WORKSPACE.equals(body.getString("docType"))) throw blocked("WORKSPACE_REQUIRES_CONTROL_REBUILD", key);
        if ("table".equals(key.kind())) {
            if (!"DRAFT".equals(source.state())) throw blocked("FORMAL_TABLE_WRITE", key);
            // 当前metadata仅决定N/W；不连接物理库、不标S、不执行DDL或回写正式metadata。
            body.put("publishStatus", formalTables.getMetaTableByName(body.getString("serviceId"), body.getString("tableName")) == null ? "N" : "W");
        }
        if ("flow".equals(key.kind())) {
            if (!"DRAFT".equals(source.state())) throw blocked("FORMAL_FLOW_WRITE", key);
            body.put("flowVersion", 0); body.put("flowState", FlowInfo.FLOW_STATE_DRAFT);
        }
        if ("api".equals(key.kind())) { body.remove("lastRunTime"); body.remove("nextRunTime"); }
        if ("resource-binding".equals(key.kind())) {
            if (!Set.of("1", "2", "3", "4").contains(String.valueOf(body.get("resourceType"))) || !Set.of("R", "W").contains(String.valueOf(body.get("associationType")))
                    || !application.getApplicationId().equals(body.getString("applicationId")) || !application.getTopUnit().equals(body.getString("topUnit"))) throw blocked("RESOURCE_BINDING_INVALID", key);
            body.put("allotUser", user.getUserCode()); body.put("allotTime", new Date());
        }
        body.put("lastUpdator", user.getUserCode()); body.put("lastUpdateTime", new Date());
        Domain domain = domain(key); upsert(domain, body, nativeId(key));
    }

    public void remove(ApplicationInfo application, TypedKey key) {
        gate.requireScope(application.getApplicationId(), ProjectWriteGateManager.WriteMode.VERSION);
        if (Set.of("directory", "file-node").contains(key.kind())) return;
        if ("application".equals(key.kind())) throw blocked("APPLICATION_REMOVAL", key);
        domain(key).dao().deleteObjectById(nativeId(key)); // 只本领域研发行，不调用级联服务。
    }

    public void writeWorkspace(ApplicationInfo application, ProjectImportDefinition source, String content, UserInfo user) {
        gate.requireScope(application.getApplicationId(), ProjectWriteGateManager.WriteMode.VERSION);
        JSONObject body = source.body(); body.put("docContent", content); body.put("lastUpdator", user.getUserCode()); body.put("lastUpdateTime", new Date());
        if (!ApplicationDocument.buildSingletonDocId(application.getApplicationId(), ApplicationDocument.DOC_TYPE_WORKSPACE).equals(body.getString("docId"))) throw blocked("WORKSPACE_KEY_INVALID", source.sourceKey());
        upsert(domain(source.sourceKey()), body, body.getString("docId"));
    }

    static JSONObject applicationBody(ApplicationInfo application) {
        JSONObject result = JSONObject.of("applicationId", application.getApplicationId(), "topUnit", application.getTopUnit(), "appName", application.getAppName(),
                "appType", application.getAppType(), "applicationDesc", application.getApplicationDesc(), "logoFileId", application.getLogoFileId());
        JSONObject setup = new JSONObject(); if (application.getAppSetUp() != null) for (String field : SETUP_FIELDS) if (application.getAppSetUp().containsKey(field)) setup.put(field, application.getAppSetUp().get(field));
        if (!setup.isEmpty()) result.put("appSetUp", setup); return result;
    }
    private void writeApplication(ApplicationInfo application, JSONObject body, UserInfo user) {
        ApplicationInfo target = applications.getApplicationForUpdate(application.getApplicationId());
        JSONObject setup = body.getJSONObject("appSetUp");
        if (setup != null && !SETUP_FIELDS.containsAll(setup.keySet())) throw blocked("APPLICATION_SETTING_UNCLASSIFIED", TypedKey.of("application", JSONObject.of("applicationId", application.getApplicationId())));
        ApplicationConfigurationFields.validateRuntimePatch(setup);
        JSONObject merged = target.getAppSetUp() == null ? new JSONObject()
                : JSON.parseObject(JSON.toJSONString(target.getAppSetUp(), JSONWriter.Feature.WriteMapNullValue));
        SETUP_FIELDS.forEach(merged::remove); if (setup != null) merged.putAll(setup);
        target.setAppName(body.getString("appName")); target.setAppType(body.getString("appType")); target.setApplicationDesc(body.getString("applicationDesc")); target.setLogoFileId(body.getString("logoFileId"));
        target.setAppSetUp(merged); target.setLastUpdator(user.getUserCode()); target.setLastUpdateTime(new Date());
        persistNative(applications, JpaMetadata.fetchTableMapInfo(ApplicationInfo.class),
                List.of("appName", "appType", "applicationDesc", "logoFileId", "appSetUp", "lastUpdator", "lastUpdateTime"),
                ProjectImportNativeKeys.entity(target), target, false);
    }

    Domain domain(TypedKey key) {
        return switch (key.kind()) {
            case "module" -> new Domain(modules, ModuleInfo.class, List.of("moduleId")); case "page" -> new Domain(pages, PageDraft.class, List.of("pageId"));
            case "api" -> new Domain(apis, OptApiDraft.class, List.of("optApiId")); case "flow" -> new Domain(flows, FlowInfo.class, List.of("flowCode"));
            case "document" -> new Domain(documents, ApplicationDocument.class, List.of("docId"));
            case "role" -> key.key().containsKey("optApiId") ? new Domain(powers, RolePower.class, List.of("roleCode", "optApiId")) : new Domain(roles, RoleInfo.class, List.of("roleCode"));
            case "data-scope" -> new Domain(scopes, OptDataScope.class, List.of("optScopeCode"));
            case "flow-role" -> new Domain(flowRoles, FlowRoleDefine.class, List.of("moduleId", "roleCode"));
            case "flow-organize" -> new Domain(flowOrganizes, FlowOrganizeDefine.class, List.of("moduleId", "roleCode"));
            case "flow-stage" -> new Domain(flowStages, FlowStageDefine.class, List.of("moduleId", "stageCode"));
            case "flow-variable" -> new Domain(flowVariables, FlowVariableDefine.class, List.of("moduleId", "varName"));
            case "i18n" -> new Domain(messages, I18nMessage.class, List.of("applicationId", "msgKey"));
            case "resource-binding" -> new Domain(resources, ApplicationResources.class, List.of("applicationId", "resourceId"));
            case "table" -> new Domain(tables, TableStruct.class, List.of("tableId")); default -> throw blocked("DOMAIN_WRITE_UNSUPPORTED", key);
        };
    }
    @SuppressWarnings({"rawtypes", "unchecked"}) private static void upsert(Domain domain, JSONObject body, Object key) {
        BaseDaoImpl dao = domain.dao(); Object value = body.toJavaObject(domain.type()); Object existing = dao.getObjectById(key);
        if (value instanceof OptApiDraft draft && existing instanceof OptApiDraft current) {
            draft.setLastRunTime(current.getLastRunTime()); draft.setNextRunTime(current.getNextRunTime());
        }
        TableMapInfo metadata = JpaMetadata.fetchTableMapInfo(domain.type());
        // Restore applies declared native values, including null and lazy JSON/LOB columns.
        // Omitted fields are not a request to apply a DTO constructor default or clear a column.
        List<String> fields = metadata.getAllFieldsName().stream().filter(body::containsKey).toList();
        persistNative(dao, metadata, fields, body, value, existing == null);
    }
    private static void persistNative(BaseDaoImpl<?, ?> dao, TableMapInfo metadata, List<String> fields,
                                      JSONObject body, Object value, boolean create) {
        dao.getJdbcTemplate().execute((ConnectionCallback<Integer>) connection -> {
            JsonObjectDao nativeDao = GeneralJsonObjectDao.createJsonObjectDao(connection, metadata);
            try {
                Object prepared = create ? OrmUtils.prepareObjectForInsert(value, metadata, nativeDao)
                        : OrmUtils.prepareObjectForUpdate(value, metadata, nativeDao);
                Map<String, Object> parameters = OrmUtils.fetchObjectDatabaseField(prepared, metadata);
                // Fastjson/DTO constructors may retain defaults for an explicit null. The
                // declared native null takes precedence over those defaults during Restore.
                for (String field : fields) if (body.get(field) == null) parameters.put(field, null);
                // The generic JDBC binder serializes JSON without null members. Preserve the
                // native JSON value here, before passing ordinary scalar parameters to that binder.
                parameters.replaceAll((field, parameter) -> parameter instanceof Map<?, ?> || parameter instanceof Collection<?>
                        ? JSON.toJSONString(parameter, JSONWriter.Feature.WriteMapNullValue) : parameter);
                return create ? nativeDao.saveNewObject(parameters) : nativeDao.updateObject(fields, parameters);
            } catch (IOException error) { throw new ObjectException(error); }
        });
    }
    static Object nativeId(TypedKey key) { if ("flow".equals(key.kind())) return JSONObject.of("flowCode", key.key().getString("flowCode"), "flowVersion", 0); return key.key().size() == 1 ? key.key().values().iterator().next() : key.key(); }
    @SuppressWarnings("rawtypes") record Domain(BaseDaoImpl dao, Class<?> type, List<String> fields) { }
    private static <T> List<T> safe(List<T> values) { return values == null ? List.of() : values; }
    static ObjectException blocked(String code, TypedKey key) {
        String message = I18nSupport.getMessage("error.project_restore.blocked", code);
        return new ObjectException(JSONObject.of("canExecute", false, "diagnostics", JSONArray.of(JSONObject.of("severity", "ERROR", "code", code,
                "sourceKey", key == null ? null : JSONObject.of("kind", key.kind(), "key", key.key()), "message", message))), ObjectException.DATA_VALIDATE_ERROR, message);
    }
}
