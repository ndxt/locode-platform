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

    private static final Set<String> APPLICATION_MAP_V1_NODE_KINDS = Set.of(
            "application", "entry", "menu", "page", "module", "interaction", "api");
    private static final Set<String> APPLICATION_MAP_V2_NODE_KINDS = Set.of(
            "application", "entry", "menu", "surface");
    private static final Set<String> APPLICATION_MAP_INTERACTION_KINDS = Set.of(
            "modal", "drawer", "confirm");
    private static final Set<String> APPLICATION_MAP_V1_RELATIONS = Set.of(
            "contains", "routes", "opens", "embeds", "navigates", "calls", "custom");
    private static final Set<String> APPLICATION_MAP_V2_RELATIONS = Set.of(
            "contains", "routes", "opens", "navigates", "custom");
    private static final Set<String> APPLICATION_MAP_SURFACE_KINDS = Set.of(
            "page", "modal", "drawer");
    private static final Set<String> APPLICATION_MAP_COMPONENT_KINDS = Set.of(
            "form", "table", "details", "list", "tabs", "chart", "statistic", "embedded-page", "other");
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
                        "WORKSPACE_SYNC_V2_REQUIRED: " + I18nSupport.getMessage("error.702.workspace_sync_v2_required"));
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
                    "APPLICATION_MAP_EXPECTED_REVISION_REQUIRED: " + I18nSupport.getMessage("error.611.application_map_expected_revision_required"));
        }
        int requestedSchemaVersion = requireApplicationMapSchemaVersion(request);
        JSONObject draft = parseObject(request.get("draft"));
        validateApplicationMapDraft(fileModule.getApplicationId(), draft, requestedSchemaVersion);
        JSONObject lockedTableDesign = moduleInfoDao.getModuleTableDesignJsonForUpdate(fileModule.getModuleId());
        JSONObject lockedLocodeIde = parseObject(lockedTableDesign.get("locodeIde"));
        JSONObject current = parseObject(lockedLocodeIde.get("applicationMap"));
        if (current.isEmpty()) {
            current = createEmptyApplicationMap(fileModule.getApplicationId());
        }
        assertApplicationMapRevision(requireApplicationMapRevision(request), current.getIntValue("revision"));
        int currentSchemaVersion = current.getIntValue("schemaVersion");
        boolean replaceLegacy = request.getBooleanValue("replaceLegacy");
        if (currentSchemaVersion != requestedSchemaVersion &&
                !(currentSchemaVersion == 1 && requestedSchemaVersion == 2 && replaceLegacy)) {
            throw new ObjectException(409,
                    "APPLICATION_MAP_SCHEMA_CONFLICT: " + I18nSupport.getMessage("error.702.application_map_schema_conflict"));
        }

        JSONObject next = parseObject(current);
        next.put("schemaVersion", requestedSchemaVersion);
        next.put("revision", current.getIntValue("revision") + 1);
        next.put("draft", JSON.parseObject(draft.toJSONString()));
        next.put("updatedAt", Instant.now().toString());
        next.put("updatedBy", currentUser.getUserCode());
        if (currentSchemaVersion == 1 && requestedSchemaVersion == 2) {
            next.remove("baseline");
        }
        persistApplicationMap(fileModule, lockedTableDesign, lockedLocodeIde, next, currentUser);
        return next;
    }

    @Override
    public JSONObject confirmApplicationMapBaseline(ModuleInfo fileModule, JSONObject requestJson, UserInfo currentUser) {
        JSONObject request = parseObject(requestJson);
        if (!request.containsKey("expectedRevision")) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_EXPECTED_REVISION_REQUIRED: " + I18nSupport.getMessage("error.611.application_map_expected_revision_required"));
        }
        JSONObject lockedTableDesign = moduleInfoDao.getModuleTableDesignJsonForUpdate(fileModule.getModuleId());
        JSONObject lockedLocodeIde = parseObject(lockedTableDesign.get("locodeIde"));
        JSONObject current = parseObject(lockedLocodeIde.get("applicationMap"));
        if (current.isEmpty()) {
            current = createEmptyApplicationMap(fileModule.getApplicationId());
        }
        assertApplicationMapRevision(requireApplicationMapRevision(request), current.getIntValue("revision"));
        JSONObject draft = parseObject(current.get("draft"));
        int schemaVersion = current.getIntValue("schemaVersion");
        validateApplicationMapDraft(fileModule.getApplicationId(), draft, schemaVersion);
        JSONObject previousBaseline = parseObject(current.get("baseline"));
        JSONObject baseline = new JSONObject();
        baseline.put("version", previousBaseline.getIntValue("version") + 1);
        baseline.put("confirmedAt", Instant.now().toString());
        baseline.put("confirmedBy", currentUser.getUserCode());
        baseline.put("graph", JSON.parseObject(draft.toJSONString()));

        JSONObject next = parseObject(current);
        next.put("schemaVersion", schemaVersion);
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
                    "APPLICATION_MAP_REVISION_CONFLICT: " + I18nSupport.getMessage(
                            "error.702.application_map_revision_conflict", expectedRevision, currentRevision));
        }
    }

    private int requireApplicationMapRevision(JSONObject request) {
        Object value = request.get("expectedRevision");
        if (!(value instanceof Number number) || number.longValue() < 0 ||
                number.longValue() > Integer.MAX_VALUE || number.doubleValue() != number.longValue()) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_EXPECTED_REVISION_INVALID: " + I18nSupport.getMessage("error.611.application_map_expected_revision_invalid"));
        }
        return number.intValue();
    }

    private int requireApplicationMapSchemaVersion(JSONObject request) {
        Object value = request.get("schemaVersion");
        if (!(value instanceof Number number) ||
                (number.intValue() != 1 && number.intValue() != 2) ||
                number.doubleValue() != number.intValue()) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_SCHEMA_VERSION_INVALID: " + I18nSupport.getMessage("error.611.application_map_schema_version_invalid"));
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
        draft.put("implementationResources", new JSONArray());
        draft.put("nodes", new JSONArray());
        draft.put("edges", new JSONArray());
        draft.put("ignoredSourceKeys", new JSONArray());
        draft.put("diagnostics", new JSONArray());
        draft.put("unlinkedResources", new JSONArray());
        JSONObject state = new JSONObject();
        state.put("schemaVersion", 2);
        state.put("revision", 0);
        state.put("draft", draft);
        return state;
    }

    private void validateApplicationMapDraft(String applicationId, JSONObject draft, int schemaVersion) {
        if (schemaVersion == 1) {
            validateApplicationMapDraftV1(applicationId, draft);
        } else if (schemaVersion == 2) {
            validateApplicationMapDraftV2(applicationId, draft);
        } else {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_SCHEMA_VERSION_INVALID: " + I18nSupport.getMessage("error.611.application_map_schema_version_unsupported"));
        }
    }

    private void validateApplicationMapDraftV1(String applicationId, JSONObject draft) {
        if (draft.isEmpty() || !applicationId.equals(draft.getString("applicationId"))) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_APPLICATION_MISMATCH: " + I18nSupport.getMessage("error.611.application_map_application_mismatch"));
        }
        if (StringUtils.isBlank(draft.getString("id")) || StringUtils.isBlank(draft.getString("name")) ||
                !("horizontal".equals(draft.getString("layoutDirection")) ||
                        "vertical".equals(draft.getString("layoutDirection")))) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_GRAPH_INVALID: " + I18nSupport.getMessage("error.611.application_map_graph_invalid"));
        }
        JSONObject viewport = draft.getJSONObject("viewport");
        if (viewport == null || !isFiniteNumber(viewport.get("x")) ||
                !isFiniteNumber(viewport.get("y")) || !isFiniteNumber(viewport.get("zoom")) ||
                ((Number) viewport.get("zoom")).doubleValue() <= 0 ||
                !(draft.get("showApiNodes") instanceof Boolean)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_VIEWPORT_INVALID: " + I18nSupport.getMessage("error.611.application_map_viewport_showapinodes_invalid"));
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
                    "APPLICATION_MAP_GRAPH_INVALID: " + I18nSupport.getMessage("error.611.application_map_collections_invalid"));
        }
        Set<String> nodeIds = new HashSet<>();
        for (int index = 0; index < nodes.size(); index++) {
            JSONObject node = nodes.getJSONObject(index);
            String nodeId = node == null ? null : node.getString("id");
            String kind = node == null ? null : node.getString("kind");
            JSONObject position = node == null ? null : node.getJSONObject("position");
            JSONObject spec = node == null ? null : node.getJSONObject("spec");
            if (StringUtils.isBlank(nodeId) || !APPLICATION_MAP_V1_NODE_KINDS.contains(kind) ||
                    !nodeIds.add(nodeId) || StringUtils.isBlank(node.getString("title")) ||
                    !isFiniteNumber(position == null ? null : position.get("x")) ||
                    !isFiniteNumber(position == null ? null : position.get("y")) ||
                    !APPLICATION_MAP_SYNC_STATUSES.contains(node.getString("syncStatus")) ||
                    !isValidApplicationMapSpec(spec) ||
                    !isValidApplicationMapBinding(node.get("binding")) ||
                    !isValidApplicationMapObserved(node.get("observed")) ||
                    !isOptionalBoolean(node, "collapsed")) {
                throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        "APPLICATION_MAP_NODE_INVALID: " + I18nSupport.getMessage("error.611.application_map_node_invalid"));
            }
            if ("interaction".equals(kind) &&
                    !APPLICATION_MAP_INTERACTION_KINDS.contains(node.getString("interactionKind"))) {
                throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        "APPLICATION_MAP_INTERACTION_INVALID: " + I18nSupport.getMessage("error.611.application_map_interaction_invalid"));
            }
        }
        Set<String> edgeIds = new HashSet<>();
        for (int index = 0; index < edges.size(); index++) {
            JSONObject edge = edges.getJSONObject(index);
            if (edge == null || StringUtils.isBlank(edge.getString("id")) ||
                    !edgeIds.add(edge.getString("id")) ||
                    !nodeIds.contains(edge.getString("source")) ||
                    !nodeIds.contains(edge.getString("target")) ||
                    !APPLICATION_MAP_V1_RELATIONS.contains(edge.getString("relation")) ||
                    !APPLICATION_MAP_EDGE_ORIGINS.contains(edge.getString("origin")) ||
                    !isOptionalEnum(edge, "syncStatus", APPLICATION_MAP_SYNC_STATUSES) ||
                    !isOptionalString(edge, "label") || !isOptionalString(edge, "sourceKey")) {
                throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        "APPLICATION_MAP_EDGE_INVALID: " + I18nSupport.getMessage("error.611.application_map_edge_invalid"));
            }
        }
    }

    private void validateApplicationMapDraftV2(String applicationId, JSONObject draft) {
        if (draft.isEmpty() || !applicationId.equals(draft.getString("applicationId"))) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_APPLICATION_MISMATCH: " + I18nSupport.getMessage("error.611.application_map_application_mismatch"));
        }
        if (StringUtils.isBlank(draft.getString("id")) || StringUtils.isBlank(draft.getString("name")) ||
                !("horizontal".equals(draft.getString("layoutDirection")) ||
                        "vertical".equals(draft.getString("layoutDirection")))) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_GRAPH_INVALID: " + I18nSupport.getMessage("error.611.application_map_graph_invalid"));
        }
        JSONObject viewport = draft.getJSONObject("viewport");
        if (viewport == null || !isFiniteNumber(viewport.get("x")) ||
                !isFiniteNumber(viewport.get("y")) || !isFiniteNumber(viewport.get("zoom")) ||
                ((Number) viewport.get("zoom")).doubleValue() <= 0) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_VIEWPORT_INVALID: " + I18nSupport.getMessage("error.611.application_map_viewport_invalid"));
        }
        JSONArray nodes = draft.getJSONArray("nodes");
        JSONArray edges = draft.getJSONArray("edges");
        JSONArray resources = draft.getJSONArray("implementationResources");
        JSONArray ignoredSourceKeys = draft.getJSONArray("ignoredSourceKeys");
        JSONArray diagnostics = draft.getJSONArray("diagnostics");
        JSONArray unlinkedResources = draft.getJSONArray("unlinkedResources");
        if (nodes == null || edges == null || resources == null || ignoredSourceKeys == null ||
                diagnostics == null || unlinkedResources == null ||
                !isNonBlankStringArray(ignoredSourceKeys) ||
                !isValidApplicationMapDiagnosticsV2(diagnostics) ||
                !isValidApplicationMapUnlinkedResources(unlinkedResources)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "APPLICATION_MAP_GRAPH_INVALID: " + I18nSupport.getMessage("error.611.application_map_v2_collections_invalid"));
        }
        Set<String> nodeIds = new HashSet<>();
        Set<String> featureIds = new HashSet<>();
        java.util.Map<String, Set<String>> featureIdsBySurface = new java.util.HashMap<>();
        Set<String> menuItemIds = new HashSet<>();
        java.util.Map<String, Set<String>> menuItemIdsByMenu = new java.util.HashMap<>();
        java.util.Map<String, String> nodeKindsById = new java.util.HashMap<>();
        for (int index = 0; index < nodes.size(); index++) {
            JSONObject node = nodes.getJSONObject(index);
            String nodeId = node == null ? null : node.getString("id");
            String kind = node == null ? null : node.getString("kind");
            JSONObject position = node == null ? null : node.getJSONObject("position");
            if (StringUtils.isBlank(nodeId) || !APPLICATION_MAP_V2_NODE_KINDS.contains(kind) ||
                    !nodeIds.add(nodeId) || StringUtils.isBlank(node.getString("title")) ||
                    !(node.get("descriptionMarkdown") instanceof String) ||
                    !isFiniteNumber(position == null ? null : position.get("x")) ||
                    !isFiniteNumber(position == null ? null : position.get("y")) ||
                    !APPLICATION_MAP_SYNC_STATUSES.contains(node.getString("syncStatus")) ||
                    !isValidApplicationMapBinding(node.get("binding")) ||
                    !isValidApplicationMapObservedV2(node.get("observed")) ||
                    !isOptionalBoolean(node, "collapsed")) {
                throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        "APPLICATION_MAP_NODE_INVALID: " + I18nSupport.getMessage("error.611.application_map_v2_node_invalid"));
            }
            nodeKindsById.put(nodeId, kind);
            if ("surface".equals(kind)) {
                JSONArray features = node.getJSONArray("features");
                if (!APPLICATION_MAP_SURFACE_KINDS.contains(node.getString("surfaceKind")) ||
                        features == null || !isOptionalNonBlankString(node, "pageType")) {
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            "APPLICATION_MAP_SURFACE_INVALID: " + I18nSupport.getMessage("error.611.application_map_surface_invalid"));
                }
                Set<String> surfaceFeatureIds = new HashSet<>();
                for (int featureIndex = 0; featureIndex < features.size(); featureIndex++) {
                    JSONObject feature = features.getJSONObject(featureIndex);
                    if (!isValidApplicationMapFeature(feature) ||
                            !featureIds.add(feature.getString("id")) ||
                            !surfaceFeatureIds.add(feature.getString("id"))) {
                        throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                                "APPLICATION_MAP_FEATURE_INVALID: " + I18nSupport.getMessage("error.611.application_map_feature_invalid"));
                    }
                }
                featureIdsBySurface.put(nodeId, surfaceFeatureIds);
            } else if ("menu".equals(kind)) {
                JSONArray items = node.getJSONArray("items");
                if (items == null) {
                    throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            "APPLICATION_MAP_MENU_INVALID: " + I18nSupport.getMessage("error.611.application_map_menu_invalid"));
                }
                Set<String> currentMenuItemIds = new HashSet<>();
                java.util.Map<String, String> parentByItemId = new java.util.HashMap<>();
                for (int itemIndex = 0; itemIndex < items.size(); itemIndex++) {
                    JSONObject item = items.getJSONObject(itemIndex);
                    String itemId = item == null ? null : item.getString("id");
                    if (item == null || StringUtils.isBlank(itemId) ||
                            !menuItemIds.add(itemId) || !currentMenuItemIds.add(itemId) ||
                            StringUtils.isBlank(item.getString("title")) ||
                            !(item.get("descriptionMarkdown") instanceof String) ||
                            !APPLICATION_MAP_EDGE_ORIGINS.contains(item.getString("origin")) ||
                            !APPLICATION_MAP_SYNC_STATUSES.contains(item.getString("syncStatus")) ||
                            !isOptionalString(item, "parentItemId") ||
                            !isValidApplicationMapBinding(item.get("binding")) ||
                            !isValidApplicationMapObservedV2(item.get("observed"))) {
                        throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                                "APPLICATION_MAP_MENU_ITEM_INVALID: " + I18nSupport.getMessage("error.611.application_map_menu_item_invalid"));
                    }
                    parentByItemId.put(itemId, item.getString("parentItemId"));
                }
                for (java.util.Map.Entry<String, String> entry : parentByItemId.entrySet()) {
                    String cursor = entry.getValue();
                    Set<String> visited = new HashSet<>();
                    visited.add(entry.getKey());
                    while (StringUtils.isNotBlank(cursor)) {
                        if (!currentMenuItemIds.contains(cursor) || !visited.add(cursor)) {
                            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                                    "APPLICATION_MAP_MENU_ITEM_PARENT_INVALID: " + I18nSupport.getMessage("error.611.application_map_menu_item_parent_invalid"));
                        }
                        cursor = parentByItemId.get(cursor);
                    }
                }
                menuItemIdsByMenu.put(nodeId, currentMenuItemIds);
            } else if (node.containsKey("surfaceKind") || node.containsKey("pageType") ||
                    node.containsKey("features") || node.containsKey("items")) {
                throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        "APPLICATION_MAP_NODE_INVALID: " + I18nSupport.getMessage("error.611.application_map_node_unexpected_fields"));
            }
        }
        Set<String> resourceIds = new HashSet<>();
        for (int index = 0; index < resources.size(); index++) {
            JSONObject resource = resources.getJSONObject(index);
            if (!isValidApplicationMapImplementationResource(resource) ||
                    !resourceIds.add(resource.getString("id"))) {
                throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        "APPLICATION_MAP_RESOURCE_INVALID: " + I18nSupport.getMessage("error.611.application_map_resource_invalid"));
            }
        }
        Set<String> edgeIds = new HashSet<>();
        for (int index = 0; index < edges.size(); index++) {
            JSONObject edge = edges.getJSONObject(index);
            String source = edge == null ? null : edge.getString("source");
            String sourceFeatureId = edge == null ? null : edge.getString("sourceFeatureId");
            String sourceMenuItemId = edge == null ? null : edge.getString("sourceMenuItemId");
            if (edge == null || StringUtils.isBlank(edge.getString("id")) ||
                    !edgeIds.add(edge.getString("id")) || !nodeIds.contains(source) ||
                    !nodeIds.contains(edge.getString("target")) ||
                    !APPLICATION_MAP_V2_RELATIONS.contains(edge.getString("relation")) ||
                    !APPLICATION_MAP_EDGE_ORIGINS.contains(edge.getString("origin")) ||
                    !isOptionalEnum(edge, "syncStatus", APPLICATION_MAP_SYNC_STATUSES) ||
                    !isOptionalString(edge, "label") || !isOptionalString(edge, "sourceKey") ||
                    !isOptionalString(edge, "sourceFeatureId") ||
                    !isOptionalString(edge, "sourceMenuItemId") ||
                    !isOptionalEnum(edge, "presentation", APPLICATION_MAP_SURFACE_KINDS) ||
                    (StringUtils.isNotBlank(sourceFeatureId) && StringUtils.isNotBlank(sourceMenuItemId)) ||
                    (StringUtils.isNotBlank(sourceFeatureId) &&
                            !featureIdsBySurface.getOrDefault(source, Set.of()).contains(sourceFeatureId)) ||
                    (StringUtils.isNotBlank(sourceMenuItemId) &&
                            !menuItemIdsByMenu.getOrDefault(source, Set.of()).contains(sourceMenuItemId)) ||
                    ("routes".equals(edge.getString("relation")) && "menu".equals(nodeKindsById.get(source)) &&
                            StringUtils.isBlank(sourceMenuItemId))) {
                throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        "APPLICATION_MAP_EDGE_INVALID: " + I18nSupport.getMessage("error.611.application_map_v2_edge_invalid"));
            }
        }
        for (String featureId : collectEvidenceReferences(nodes, "api")) {
            if (!resourceIds.contains(featureId)) {
                throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        "APPLICATION_MAP_RESOURCE_REFERENCE_INVALID: " + I18nSupport.getMessage("error.611.application_map_resource_reference_invalid"));
            }
        }
        for (String resourceId : collectPlannedResourceReferences(nodes)) {
            if (!resourceIds.contains(resourceId)) {
                throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        "APPLICATION_MAP_RESOURCE_REFERENCE_INVALID: " + I18nSupport.getMessage("error.611.application_map_planned_resource_missing"));
            }
        }
    }

    private boolean isValidApplicationMapFeature(JSONObject feature) {
        return feature != null && StringUtils.isNotBlank(feature.getString("id")) &&
                StringUtils.isNotBlank(feature.getString("title")) &&
                feature.get("descriptionMarkdown") instanceof String &&
                APPLICATION_MAP_EDGE_ORIGINS.contains(feature.getString("origin")) &&
                APPLICATION_MAP_SYNC_STATUSES.contains(feature.getString("syncStatus")) &&
                isValidApplicationMapBinding(feature.get("binding")) &&
                isValidApplicationMapObservedV2(feature.get("observed")) &&
                isOptionalUniqueNonBlankStringArray(feature, "implementationResourceIds");
    }

    private boolean isValidApplicationMapImplementationResource(JSONObject resource) {
        return resource != null && StringUtils.isNotBlank(resource.getString("id")) &&
                "api".equals(resource.getString("kind")) &&
                StringUtils.isNotBlank(resource.getString("title")) &&
                isValidApplicationMapBinding(resource.get("binding")) &&
                (resource.get("binding") != null ||
                        "planned".equals(resource.getString("syncStatus"))) &&
                isOptionalString(resource, "descriptionMarkdown") &&
                isOptionalEnum(resource, "origin", APPLICATION_MAP_EDGE_ORIGINS) &&
                APPLICATION_MAP_SYNC_STATUSES.contains(resource.getString("syncStatus")) &&
                (resource.get("contract") == null || isValidApplicationMapApi(resource.get("contract"))) &&
                isValidApplicationMapObservedV2(resource.get("observed"));
    }

    private boolean isValidApplicationMapObservedV2(Object value) {
        if (value == null) return true;
        if (!(value instanceof JSONObject observed) ||
                StringUtils.isBlank(observed.getString("fingerprint")) ||
                StringUtils.isBlank(observed.getString("scannedAt")) ||
                !isOptionalString(observed, "title") ||
                !isOptionalString(observed, "descriptionMarkdown") ||
                !isOptionalString(observed, "summary")) return false;
        Object metadata = observed.get("metadata");
        if (metadata != null && !(metadata instanceof JSONObject)) return false;
        JSONArray evidence = observed.getJSONArray("evidence");
        if (observed.containsKey("evidence") && evidence == null) return false;
        if (evidence != null) {
            for (int index = 0; index < evidence.size(); index++) {
                JSONObject item = evidence.getJSONObject(index);
                if (item == null || StringUtils.isBlank(item.getString("id")) ||
                        !Set.of("trigger", "api", "data", "component", "surface").contains(item.getString("role")) ||
                        StringUtils.isBlank(item.getString("sourceKey")) ||
                        !isOptionalString(item, "type") || !isOptionalString(item, "refId") ||
                        !isOptionalString(item, "fileId") || !isOptionalString(item, "path") ||
                        !isOptionalString(item, "schemaPath") ||
                        !isOptionalString(item, "label")) return false;
            }
        }
        JSONArray components = observed.getJSONArray("components");
        if (observed.containsKey("components") && components == null) return false;
        if (components != null) {
            for (int index = 0; index < components.size(); index++) {
                JSONObject component = components.getJSONObject(index);
                if (component == null || StringUtils.isBlank(component.getString("id")) ||
                        !APPLICATION_MAP_COMPONENT_KINDS.contains(component.getString("kind")) ||
                        StringUtils.isBlank(component.getString("label")) ||
                        StringUtils.isBlank(component.getString("sourceKey")) ||
                        !isOptionalString(component, "fileId") ||
                        !isOptionalString(component, "schemaPath")) return false;
            }
        }
        return true;
    }

    private Set<String> collectEvidenceReferences(JSONArray nodes, String role) {
        Set<String> references = new HashSet<>();
        for (int nodeIndex = 0; nodeIndex < nodes.size(); nodeIndex++) {
            JSONObject node = nodes.getJSONObject(nodeIndex);
            JSONArray features = node == null ? null : node.getJSONArray("features");
            if (features == null) continue;
            for (int featureIndex = 0; featureIndex < features.size(); featureIndex++) {
                JSONObject feature = features.getJSONObject(featureIndex);
                JSONObject observed = feature == null ? null : feature.getJSONObject("observed");
                JSONArray evidence = observed == null ? null : observed.getJSONArray("evidence");
                if (evidence == null) continue;
                for (int evidenceIndex = 0; evidenceIndex < evidence.size(); evidenceIndex++) {
                    JSONObject item = evidence.getJSONObject(evidenceIndex);
                    if (item != null && role.equals(item.getString("role")) &&
                            StringUtils.isNotBlank(item.getString("refId"))) {
                        references.add(item.getString("refId"));
                    }
                }
            }
        }
        return references;
    }

    private Set<String> collectPlannedResourceReferences(JSONArray nodes) {
        Set<String> references = new HashSet<>();
        for (int nodeIndex = 0; nodeIndex < nodes.size(); nodeIndex++) {
            JSONObject node = nodes.getJSONObject(nodeIndex);
            JSONArray features = node == null ? null : node.getJSONArray("features");
            if (features == null) continue;
            for (int featureIndex = 0; featureIndex < features.size(); featureIndex++) {
                JSONObject feature = features.getJSONObject(featureIndex);
                JSONArray resourceIds = feature == null ? null :
                        feature.getJSONArray("implementationResourceIds");
                if (resourceIds == null) continue;
                for (int resourceIndex = 0; resourceIndex < resourceIds.size(); resourceIndex++) {
                    String resourceId = resourceIds.getString(resourceIndex);
                    if (StringUtils.isNotBlank(resourceId)) {
                        references.add(resourceId);
                    }
                }
            }
        }
        return references;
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

    private boolean isValidApplicationMapDiagnosticsV2(JSONArray diagnostics) {
        if (!isValidApplicationMapDiagnostics(diagnostics)) return false;
        for (int index = 0; index < diagnostics.size(); index++) {
            JSONObject diagnostic = diagnostics.getJSONObject(index);
            if (!isOptionalString(diagnostic, "featureId") ||
                    !isOptionalString(diagnostic, "resourceId")) return false;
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

    private boolean isOptionalNonBlankString(JSONObject value, String key) {
        return !value.containsKey(key) ||
                value.get(key) instanceof String text && StringUtils.isNotBlank(text);
    }

    private boolean isOptionalUniqueNonBlankStringArray(JSONObject value, String key) {
        if (!value.containsKey(key)) return true;
        JSONArray items = value.getJSONArray(key);
        if (items == null) return false;
        Set<String> seen = new HashSet<>();
        for (int index = 0; index < items.size(); index++) {
            String item = items.getString(index);
            if (StringUtils.isBlank(item) || !seen.add(item)) return false;
        }
        return true;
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
