package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

@Slf4j
@Service
@Transactional
public class ModuleManagerImpl implements ModuleManager {

    private static final Set<String> APPLICATION_MAP_NODE_KINDS = Set.of(
            "application", "entry", "menu", "page", "module", "interaction", "api");
    private static final Set<String> APPLICATION_MAP_INTERACTION_KINDS = Set.of(
            "modal", "drawer", "confirm");
    private static final Set<String> APPLICATION_MAP_RELATIONS = Set.of(
            "contains", "routes", "opens", "embeds", "navigates", "calls", "custom");
    private static final Set<String> APPLICATION_MAP_SYNC_STATUSES = Set.of(
            "planned", "in-sync", "unreviewed", "drift", "missing");
    private static final Set<String> APPLICATION_MAP_BINDING_TYPES = Set.of(
            "application", "menu", "file", "schema-node", "action");
    private static final Set<String> APPLICATION_MAP_EDGE_ORIGINS = Set.of(
            "manual", "scan", "ai");

    @Autowired
    private ModuleInfoDao moduleInfoDao;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Override
    public ModuleInfo createModule(ModuleInfo moduleInfo, UserInfo currentUser) {
        if (StringUtils.isBlank(moduleInfo.getApplicationId())) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.611.application_id_blank"));
        }
        Date now = DatetimeOpt.currentUtilDate();
        moduleInfo.setCreator(currentUser.getUserCode());
        moduleInfo.setCreateTime(now);
        moduleInfo.setLastUpdator(currentUser.getUserCode());
        moduleInfo.setLastUpdateTime(now);
        moduleInfoDao.saveModuleInfo(moduleInfo);
        return moduleInfo;
    }

    @Override
    public void deleteModule(ModuleInfo moduleInfo) {
        moduleInfoDao.deleteModule(moduleInfo.getModuleId());
    }

    @Override
    public ModuleInfo getModuleById(String moduleId) {
        return moduleInfoDao.getModuleById(moduleId);
    }

    @Override
    public void updateModuleInfo(ModuleInfo dbModuleInfo, ModuleInfo moduleInfo, UserInfo currentUser) {
        dbModuleInfo.setPreModuleId(moduleInfo.getPreModuleId());
        dbModuleInfo.setModuleName(moduleInfo.getModuleName());
        dbModuleInfo.setModuleType(moduleInfo.getModuleType());
        dbModuleInfo.setPageCode(moduleInfo.getPageCode());
        dbModuleInfo.setIsInToolbar(moduleInfo.getIsInToolbar());
        dbModuleInfo.setOrderInd(moduleInfo.getOrderInd());
        dbModuleInfo.setIconUri(moduleInfo.getIconUri());
        if (moduleInfo.getModuleConfig() != null) {
            dbModuleInfo.setModuleConfig(moduleInfo.getModuleConfig());
        }
        dbModuleInfo.setLastUpdator(currentUser.getUserCode());
        dbModuleInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        moduleInfoDao.updateModuleInfo(dbModuleInfo);
    }

    @Override
    public String getModuleRequirementDesc(String moduleId) {
        return moduleInfoDao.getModuleRequirementDesc(moduleId);
    }

    @Override
    public void updateModuleRequirementDesc(ModuleInfo moduleInfo, String requirementDesc, UserInfo currentUser) {
        moduleInfo.setRequirementDesc(requirementDesc);
        moduleInfo.setLastUpdator(currentUser.getUserCode());
        moduleInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        moduleInfoDao.updateModuleRequirementDesc(moduleInfo);
    }

    @Override
    public JSONObject getModuleTableDesignJson(String moduleId) {
        return moduleInfoDao.getModuleTableDesignJson(moduleId);
    }

    @Override
    public void updateModuleTableDesignJson(ModuleInfo moduleInfo, JSONObject tableDesignJson, UserInfo currentUser) {
        JSONObject lockedTableDesign = moduleInfoDao.getModuleTableDesignJsonForUpdate(moduleInfo.getModuleId());
        JSONObject nextTableDesign = tableDesignJson == null
                ? new JSONObject()
                : JSON.parseObject(tableDesignJson.toJSONString());
        JSONObject lockedLocodeIde = parseObject(lockedTableDesign.get("locodeIde"));
        JSONObject workspaceSync = parseObject(lockedLocodeIde.get("workspaceSync"));
        boolean fileModule = moduleInfo.getModuleId() != null && moduleInfo.getModuleId().endsWith("_files");
        if (fileModule || "v2".equalsIgnoreCase(workspaceSync.getString("mode"))) {
            JSONObject incomingLocodeIde = parseObject(nextTableDesign.get("locodeIde"));
            JSONObject nextLocodeIde = parseObject(lockedLocodeIde);
            nextLocodeIde.putAll(incomingLocodeIde);
            if ("v2".equalsIgnoreCase(workspaceSync.getString("mode")) &&
                    incomingLocodeIde.containsKey("fileTree") &&
                    !Objects.equals(incomingLocodeIde.get("fileTree"),
                            lockedLocodeIde.get("fileTree"))) {
                throw new ObjectException(409,
                        "WORKSPACE_SYNC_V2_REQUIRED: V2 项目必须通过工作区提交接口修改文件清单");
            }
            if ("v2".equalsIgnoreCase(workspaceSync.getString("mode"))) {
                nextLocodeIde.put("fileTree", lockedLocodeIde.get("fileTree"));
                nextLocodeIde.put("workspaceSync", workspaceSync);
            }
            nextTableDesign.put("locodeIde", nextLocodeIde);
        }
        moduleInfo.setTableDesignJson(nextTableDesign);
        moduleInfo.setLastUpdator(currentUser.getUserCode());
        moduleInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        moduleInfoDao.updateModuleTableDesignJson(moduleInfo);
    }

    @Override
    public JSONObject getApplicationMap(String applicationId) {
        JSONObject tableDesign = parseObject(moduleInfoDao.getModuleTableDesignJson(fileModuleId(applicationId)));
        JSONObject locodeIde = parseObject(tableDesign.get("locodeIde"));
        JSONObject stored = parseObject(locodeIde.get("applicationMap"));
        return stored.isEmpty() ? createEmptyApplicationMap(applicationId) : stored;
    }

    @Override
    public JSONObject updateApplicationMap(ModuleInfo fileModule, JSONObject requestJson, UserInfo currentUser) {
        JSONObject request = parseObject(requestJson);
        if (!request.containsKey("expectedRevision")) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_EXPECTED_REVISION_REQUIRED: 缺少 expectedRevision");
        }
        JSONObject draft = parseObject(request.get("draft"));
        validateApplicationMapDraft(fileModule.getApplicationId(), draft);
        JSONObject lockedTableDesign = moduleInfoDao.getModuleTableDesignJsonForUpdate(fileModule.getModuleId());
        JSONObject lockedLocodeIde = parseObject(lockedTableDesign.get("locodeIde"));
        JSONObject current = parseObject(lockedLocodeIde.get("applicationMap"));
        if (current.isEmpty()) {
            current = createEmptyApplicationMap(fileModule.getApplicationId());
        }
        assertApplicationMapRevision(requireApplicationMapRevision(request), current.getIntValue("revision"));

        JSONObject next = parseObject(current);
        next.put("schemaVersion", 1);
        next.put("revision", current.getIntValue("revision") + 1);
        next.put("draft", JSON.parseObject(draft.toJSONString()));
        next.put("updatedAt", Instant.now().toString());
        next.put("updatedBy", currentUser.getUserCode());
        persistApplicationMap(fileModule, lockedTableDesign, lockedLocodeIde, next, currentUser);
        return next;
    }

    @Override
    public JSONObject confirmApplicationMapBaseline(ModuleInfo fileModule, JSONObject requestJson, UserInfo currentUser) {
        JSONObject request = parseObject(requestJson);
        if (!request.containsKey("expectedRevision")) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_EXPECTED_REVISION_REQUIRED: 缺少 expectedRevision");
        }
        JSONObject lockedTableDesign = moduleInfoDao.getModuleTableDesignJsonForUpdate(fileModule.getModuleId());
        JSONObject lockedLocodeIde = parseObject(lockedTableDesign.get("locodeIde"));
        JSONObject current = parseObject(lockedLocodeIde.get("applicationMap"));
        if (current.isEmpty()) {
            current = createEmptyApplicationMap(fileModule.getApplicationId());
        }
        assertApplicationMapRevision(requireApplicationMapRevision(request), current.getIntValue("revision"));
        JSONObject draft = parseObject(current.get("draft"));
        validateApplicationMapDraft(fileModule.getApplicationId(), draft);
        JSONObject previousBaseline = parseObject(current.get("baseline"));
        JSONObject baseline = new JSONObject();
        baseline.put("version", previousBaseline.getIntValue("version") + 1);
        baseline.put("confirmedAt", Instant.now().toString());
        baseline.put("confirmedBy", currentUser.getUserCode());
        baseline.put("graph", JSON.parseObject(draft.toJSONString()));

        JSONObject next = parseObject(current);
        next.put("schemaVersion", 1);
        next.put("revision", current.getIntValue("revision") + 1);
        next.put("baseline", baseline);
        next.put("updatedAt", Instant.now().toString());
        next.put("updatedBy", currentUser.getUserCode());
        persistApplicationMap(fileModule, lockedTableDesign, lockedLocodeIde, next, currentUser);
        return next;
    }

    private void assertApplicationMapRevision(int expectedRevision, int currentRevision) {
        if (expectedRevision != currentRevision) {
            throw new ObjectException(409,
                    "APPLICATION_MAP_REVISION_CONFLICT: expected=" + expectedRevision + ", actual=" + currentRevision);
        }
    }

    private int requireApplicationMapRevision(JSONObject request) {
        Object value = request.get("expectedRevision");
        if (!(value instanceof Number number) || number.longValue() < 0 ||
                number.longValue() > Integer.MAX_VALUE || number.doubleValue() != number.longValue()) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_EXPECTED_REVISION_INVALID: expectedRevision 必须是非负整数");
        }
        return number.intValue();
    }

    private void persistApplicationMap(ModuleInfo fileModule, JSONObject tableDesign,
                                       JSONObject locodeIde, JSONObject applicationMap,
                                       UserInfo currentUser) {
        locodeIde.put("applicationMap", applicationMap);
        tableDesign.put("locodeIde", locodeIde);
        fileModule.setTableDesignJson(tableDesign);
        fileModule.setLastUpdator(currentUser.getUserCode());
        fileModule.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        moduleInfoDao.updateModuleTableDesignJson(fileModule);
    }

    private JSONObject createEmptyApplicationMap(String applicationId) {
        JSONObject viewport = new JSONObject();
        viewport.put("x", 0);
        viewport.put("y", 0);
        viewport.put("zoom", 1);
        JSONObject draft = new JSONObject();
        draft.put("id", applicationId + "_application_map");
        draft.put("applicationId", applicationId);
        draft.put("name", "应用地图");
        draft.put("layoutDirection", "horizontal");
        draft.put("viewport", viewport);
        draft.put("showApiNodes", false);
        draft.put("nodes", new JSONArray());
        draft.put("edges", new JSONArray());
        draft.put("ignoredSourceKeys", new JSONArray());
        draft.put("diagnostics", new JSONArray());
        draft.put("unlinkedResources", new JSONArray());
        JSONObject state = new JSONObject();
        state.put("schemaVersion", 1);
        state.put("revision", 0);
        state.put("draft", draft);
        return state;
    }

    private void validateApplicationMapDraft(String applicationId, JSONObject draft) {
        if (draft.isEmpty() || !applicationId.equals(draft.getString("applicationId"))) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_APPLICATION_MISMATCH: 地图 applicationId 与当前应用不一致");
        }
        if (StringUtils.isBlank(draft.getString("id")) || StringUtils.isBlank(draft.getString("name")) ||
                !("horizontal".equals(draft.getString("layoutDirection")) ||
                        "vertical".equals(draft.getString("layoutDirection")))) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_GRAPH_INVALID: id、name 或 layoutDirection 无效");
        }
        JSONObject viewport = draft.getJSONObject("viewport");
        if (viewport == null || !isFiniteNumber(viewport.get("x")) ||
                !isFiniteNumber(viewport.get("y")) || !isFiniteNumber(viewport.get("zoom")) ||
                ((Number) viewport.get("zoom")).doubleValue() <= 0 ||
                !(draft.get("showApiNodes") instanceof Boolean)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_VIEWPORT_INVALID: viewport 或 showApiNodes 无效");
        }
        JSONArray nodes = draft.getJSONArray("nodes");
        JSONArray edges = draft.getJSONArray("edges");
        JSONArray ignoredSourceKeys = draft.getJSONArray("ignoredSourceKeys");
        JSONArray diagnostics = draft.getJSONArray("diagnostics");
        JSONArray unlinkedResources = draft.getJSONArray("unlinkedResources");
        if (nodes == null || edges == null || ignoredSourceKeys == null ||
                diagnostics == null || unlinkedResources == null ||
                !isNonBlankStringArray(ignoredSourceKeys) ||
                !isValidApplicationMapDiagnostics(diagnostics) ||
                !isValidApplicationMapUnlinkedResources(unlinkedResources)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_GRAPH_INVALID: 地图集合字段结构无效");
        }
        Set<String> nodeIds = new HashSet<>();
        for (int index = 0; index < nodes.size(); index++) {
            JSONObject node = nodes.getJSONObject(index);
            String nodeId = node == null ? null : node.getString("id");
            String kind = node == null ? null : node.getString("kind");
            JSONObject position = node == null ? null : node.getJSONObject("position");
            JSONObject spec = node == null ? null : node.getJSONObject("spec");
            if (StringUtils.isBlank(nodeId) || !APPLICATION_MAP_NODE_KINDS.contains(kind) ||
                    !nodeIds.add(nodeId) || StringUtils.isBlank(node.getString("title")) ||
                    !isFiniteNumber(position == null ? null : position.get("x")) ||
                    !isFiniteNumber(position == null ? null : position.get("y")) ||
                    !APPLICATION_MAP_SYNC_STATUSES.contains(node.getString("syncStatus")) ||
                    !isValidApplicationMapSpec(spec) ||
                    !isValidApplicationMapBinding(node.get("binding")) ||
                    !isValidApplicationMapObserved(node.get("observed")) ||
                    !isOptionalBoolean(node, "collapsed")) {
                throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        "APPLICATION_MAP_NODE_INVALID: 节点结构无效、类型未知或 id 重复");
            }
            if ("interaction".equals(kind) &&
                    !APPLICATION_MAP_INTERACTION_KINDS.contains(node.getString("interactionKind"))) {
                throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        "APPLICATION_MAP_INTERACTION_INVALID: 交互节点必须指定 modal、drawer 或 confirm");
            }
        }
        Set<String> edgeIds = new HashSet<>();
        for (int index = 0; index < edges.size(); index++) {
            JSONObject edge = edges.getJSONObject(index);
            if (edge == null || StringUtils.isBlank(edge.getString("id")) ||
                    !edgeIds.add(edge.getString("id")) ||
                    !nodeIds.contains(edge.getString("source")) ||
                    !nodeIds.contains(edge.getString("target")) ||
                    !APPLICATION_MAP_RELATIONS.contains(edge.getString("relation")) ||
                    !APPLICATION_MAP_EDGE_ORIGINS.contains(edge.getString("origin")) ||
                    !isOptionalEnum(edge, "syncStatus", APPLICATION_MAP_SYNC_STATUSES) ||
                    !isOptionalString(edge, "label") || !isOptionalString(edge, "sourceKey")) {
                throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        "APPLICATION_MAP_EDGE_INVALID: 关系类型/id 无效、id 重复或引用了不存在的节点");
            }
        }
    }

    private boolean isValidApplicationMapSpec(JSONObject spec) {
        if (spec == null || !(spec.get("summaryMarkdown") instanceof String) ||
                !(spec.get("implementationMarkdown") instanceof String) ||
                !isValidApplicationMapFields(spec.getJSONArray("fields")) ||
                !isValidApplicationMapAcceptance(spec.getJSONArray("acceptanceCriteria"))) {
            return false;
        }
        Object apiValue = spec.get("api");
        return apiValue == null || isValidApplicationMapApi(apiValue);
    }

    private boolean isValidApplicationMapFields(JSONArray fields) {
        if (fields == null) {
            return false;
        }
        for (int index = 0; index < fields.size(); index++) {
            JSONObject field = fields.getJSONObject(index);
            if (field == null || StringUtils.isBlank(field.getString("id")) ||
                    StringUtils.isBlank(field.getString("name")) ||
                    !isOptionalString(field, "label") || !isOptionalString(field, "type") ||
                    !isOptionalBoolean(field, "required") ||
                    !isOptionalString(field, "description")) {
                return false;
            }
        }
        return true;
    }

    private boolean isValidApplicationMapAcceptance(JSONArray criteria) {
        if (criteria == null) {
            return false;
        }
        for (int index = 0; index < criteria.size(); index++) {
            JSONObject criterion = criteria.getJSONObject(index);
            if (criterion == null || StringUtils.isBlank(criterion.getString("id")) ||
                    !(criterion.get("text") instanceof String)) {
                return false;
            }
        }
        return true;
    }

    private boolean isValidApplicationMapApi(Object value) {
        if (!(value instanceof JSONObject api)) {
            return false;
        }
        return isOptionalString(api, "method") && isOptionalString(api, "path") &&
                isOptionalString(api, "requestSummary") && isOptionalString(api, "responseSummary");
    }

    private boolean isValidApplicationMapBinding(Object value) {
        if (value == null) {
            return true;
        }
        if (!(value instanceof JSONObject binding)) {
            return false;
        }
        return APPLICATION_MAP_BINDING_TYPES.contains(binding.getString("type")) &&
                StringUtils.isNotBlank(binding.getString("refId")) &&
                StringUtils.isNotBlank(binding.getString("sourceKey")) &&
                isOptionalString(binding, "fileId") && isOptionalString(binding, "path") &&
                isOptionalString(binding, "schemaPath");
    }

    private boolean isValidApplicationMapObserved(Object value) {
        if (value == null) {
            return true;
        }
        if (!(value instanceof JSONObject observed)) {
            return false;
        }
        Object fields = observed.get("fields");
        Object api = observed.get("api");
        Object metadata = observed.get("metadata");
        return StringUtils.isNotBlank(observed.getString("fingerprint")) &&
                StringUtils.isNotBlank(observed.getString("scannedAt")) &&
                isOptionalString(observed, "title") && isOptionalString(observed, "summary") &&
                (fields == null || fields instanceof JSONArray &&
                        isValidApplicationMapFields((JSONArray) fields)) &&
                (api == null || isValidApplicationMapApi(api)) &&
                (metadata == null || metadata instanceof JSONObject);
    }

    private boolean isValidApplicationMapDiagnostics(JSONArray diagnostics) {
        for (int index = 0; index < diagnostics.size(); index++) {
            JSONObject diagnostic = diagnostics.getJSONObject(index);
            if (diagnostic == null || StringUtils.isBlank(diagnostic.getString("id")) ||
                    !Set.of("info", "warning", "error").contains(diagnostic.getString("severity")) ||
                    StringUtils.isBlank(diagnostic.getString("code")) ||
                    !(diagnostic.get("message") instanceof String) ||
                    !isOptionalString(diagnostic, "nodeId") ||
                    !isOptionalString(diagnostic, "sourceKey")) {
                return false;
            }
        }
        return true;
    }

    private boolean isValidApplicationMapUnlinkedResources(JSONArray resources) {
        for (int index = 0; index < resources.size(); index++) {
            JSONObject resource = resources.getJSONObject(index);
            if (resource == null || StringUtils.isBlank(resource.getString("id")) ||
                    StringUtils.isBlank(resource.getString("name")) ||
                    StringUtils.isBlank(resource.getString("type")) ||
                    !isOptionalString(resource, "path")) {
                return false;
            }
        }
        return true;
    }

    private boolean isNonBlankStringArray(JSONArray values) {
        for (Object value : values) {
            if (!(value instanceof String text) || StringUtils.isBlank(text)) {
                return false;
            }
        }
        return true;
    }

    private boolean isOptionalString(JSONObject value, String key) {
        return !value.containsKey(key) || value.get(key) instanceof String;
    }

    private boolean isOptionalBoolean(JSONObject value, String key) {
        return !value.containsKey(key) || value.get(key) instanceof Boolean;
    }

    private boolean isOptionalEnum(JSONObject value, String key, Set<String> values) {
        return !value.containsKey(key) || values.contains(value.getString(key));
    }

    private boolean isFiniteNumber(Object value) {
        return value instanceof Number number && Double.isFinite(number.doubleValue());
    }

    private String fileModuleId(String applicationId) {
        return applicationId + "_files";
    }

    private JSONObject parseObject(Object value) {
        if (value instanceof JSONObject jsonObject) {
            return JSON.parseObject(jsonObject.toJSONString());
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

    @Override
    public List<ModuleInfo> listModulesByApp(String applicationId, boolean onlyInToolbar) {
        List<ModuleInfo> modules = moduleInfoDao.listModulesByApp(applicationId, onlyInToolbar);
        CollectionsOpt.sortAsTree(modules, CollectionsOpt.mapParentAndChild(
                ModuleInfo::getModuleId , ModuleInfo::getPreModuleId));
        return modules;
    }

    @Override
    public List<ModuleInfo> listSubModules(String moduleId, boolean onlyInToolbar) {
        List<ModuleInfo> result = new ArrayList<>();
        List<String> currentLevelIds = new ArrayList<>();
        currentLevelIds.add(moduleId);
        while (!currentLevelIds.isEmpty()) {
            List<ModuleInfo> children = moduleInfoDao.listSubModulesByParentIds(currentLevelIds, false);
            if (children == null || children.isEmpty()) {
                break;
            }
            currentLevelIds = new ArrayList<>();
            for (ModuleInfo child : children) {
                if (!onlyInToolbar || "T".equals(child.getIsInToolbar())) {
                    result.add(child);
                }
                currentLevelIds.add(child.getModuleId());
            }
        }
        CollectionsOpt.sortAsTree(result, CollectionsOpt.mapParentAndChild(
                ModuleInfo::getModuleId, ModuleInfo::getPreModuleId));
        return result;
    }

    @Override
    public void checkModuleDeveloper(String moduleId, String userCode) {
        ModuleInfo moduleInfo = moduleInfoDao.getObjectExcludeLazyById(moduleId);
        if(moduleInfo==null){
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.604.module_not_found"));
        }

        ApplicationInfo applicationInfo = applicationInfoDao.getObjectExcludeLazyById(moduleInfo.getApplicationId());
        if (null == applicationInfo) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), moduleInfo.getApplicationId(), userCode);
    }
}
