package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.framework.common.ArtifactIdentity;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.po.DataCatalog;
import net.locode.platform.resource.po.DataDictionary;
import net.locode.platform.resource.service.DictionaryManager;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.OrganizeManager;
import net.locode.platform.workflow.po.FlowOrganizeDefine;
import net.locode.platform.workflow.po.FlowRoleDefine;
import net.locode.platform.workflow.po.FlowStageDefine;
import net.locode.platform.workflow.po.FlowVariableDefine;
import net.locode.platform.workflow.service.FlowDefinitionMetadataService;
import net.locode.platform.workflow.service.FlowModuleContextManager;
import net.locode.platform.workflow.service.FlowModuleManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

@Service
@Transactional
public class FlowModuleContextManagerImpl implements FlowModuleContextManager {
    @Autowired private ModuleInfoDao moduleInfoDao;
    @Autowired private ApplicationManager applicationManager;
    @Autowired private FlowModuleManager flowModuleManager;
    @Autowired private FlowDefinitionMetadataService metadataService;
    @Autowired private OrganizeManager organizeManager;
    @Autowired private DictionaryManager dictionaryManager;
    @Autowired private DataCatalogDao dataCatalogDao;
    @Autowired private DataDictionaryDao dataDictionaryDao;
    @Autowired private ProjectWriteGateManager projectWriteGateManager;

    private static final Map<String, List<String>> FIELDS = Map.of(
        "variable", List.of("varName", "varDesc", "varType", "defaultValue"),
        "stage", List.of("stageCode", "stageName", "timeLimit", "expireOpt", "stageOrder", "expireCallApi", "warningParam"),
        "role", List.of("roleCode", "roleName", "formulaCode", "roleOrder"),
        "organize", List.of("roleCode", "roleName", "roleOrder"));
    private static final List<String> DICTIONARY_FIELDS = List.of(
        "dataCode", "dataValue", "parentCode", "extraCode", "dataStatus", "dataDesc", "dataOrder", "dataStyle");

    @Override
    @Transactional(readOnly = true)
    public JSONObject readModuleContext(String moduleId) {
        ModuleInfo module = requireModule(moduleId);
        moduleId = module.getModuleId();
        ModuleInfo common = moduleInfoDao.getCommonModule(module.getApplicationId());
        JSONObject result = JSONObject.of("applicationId", module.getApplicationId(), "moduleId", moduleId,
            "moduleName", module.getModuleName(), "commonModuleId", common == null ? null : common.getModuleId(),
            "variables", rows(flowModuleManager.listFlowVariableDefinesForMap(moduleId), "variable"),
            "stages", rows(flowModuleManager.listFlowStageDefinesForMap(moduleId), "stage"),
            "roles", rows(flowModuleManager.listFlowRoleDefinesForMap(moduleId), "role"),
            "organizes", rows(flowModuleManager.listFlowOrganizeDefinesForMap(moduleId), "organize"));
        result.put("fingerprint", fingerprint(result));
        return result;
    }

    @Override
    public JSONObject updateModuleContext(String moduleId, JSONObject input, String userCode) {
        assertFields(input, List.of("kind", "entries", "expectedFingerprint", "confirmWrite"));
        ModuleInfo module = requireModule(moduleId);
        moduleId = module.getModuleId();
        String kind = input.getString("kind");
        if (kind == null || !FIELDS.containsKey(kind)) throw invalid("kind");
        JSONObject before = readModuleContext(moduleId);
        assertFingerprint(input, before);
        JSONArray changes = entries(input);
        String collection = switch (kind) { case "variable" -> "variables"; case "stage" -> "stages";
            case "role" -> "roles"; default -> "organizes"; };
        String key = FIELDS.get(kind).get(0);
        JSONArray proposedRows = JSON.parseArray(before.getJSONArray(collection).toJSONString());
        JSONArray diff = new JSONArray();
        Set<String> identities = new HashSet<>();
        for (Object value : changes) {
            JSONObject patch = object(value);
            assertFields(patch, FIELDS.get(kind));
            if ("stage".equals(kind) || "organize".equals(kind)) identity(patch, key);
            String code = required(patch, key);
            if ("stage".equals(kind) && patch.containsKey("expireCallApi")) {
                identity(patch, "expireCallApi");
            }
            if (!identities.add(code)) throw invalid(key);
            JSONObject existing = find(proposedRows, key, code, moduleId);
            JSONObject merged = existing == null ? JSONObject.of("moduleId", moduleId) : JSON.parseObject(existing.toJSONString());
            merged.putAll(patch);
            required(merged, kind.equals("variable") ? "varDesc" : kind.equals("stage") ? "stageName" : "roleName");
            if (kind.equals("variable") && !"E".equals(merged.getString("varType")) && !"S".equals(merged.getString("varType"))) throw invalid("varType");
            if (!JSON.toJSONString(canonical(merged)).equals(JSON.toJSONString(canonical(existing)))) {
                diff.add(JSONObject.of("before", existing, "after", merged));
                if (existing != null) proposedRows.remove(existing);
                proposedRows.add(merged);
            }
        }
        sortRows(proposedRows);
        JSONObject proposed = JSON.parseObject(before.toJSONString());
        proposed.remove("fingerprint");
        proposed.put(collection, proposedRows);
        String proposedFingerprint = fingerprint(proposed);
        boolean confirmed = Boolean.TRUE.equals(input.getBoolean("confirmWrite"));
        if (confirmed && !diff.isEmpty()) {
            projectWriteGateManager.requireScope(module.getApplicationId(), ProjectWriteGateManager.WriteMode.CONTENT);
            for (Object value : diff) {
                JSONObject change = (JSONObject) value;
                JSONObject row = change.getJSONObject("after");
                row.put("lastUpdator", userCode);
                row.put("lastUpdateTime", new Date());
                save(kind, row, change.get("before") != null);
            }
            projectWriteGateManager.markChanged(module.getApplicationId());
        }
        JSONObject result = mutationResult(before, proposedFingerprint, diff, confirmed);
        if (confirmed) result.put("after", readModuleContext(moduleId));
        return result;
    }

    @Override
    @Transactional(readOnly = true)
    public JSONObject readAssignmentContext(String moduleId, String unitCode, String roleType, String roleCode) {
        ModuleInfo module = requireModule(moduleId);
        moduleId = module.getModuleId();
        String topUnit = application(module).getTopUnit();
        if (StringUtils.isNotBlank(roleType) && !Set.of("XZ", "GW").contains(roleType)) throw invalid("roleType");
        if (StringUtils.isNotBlank(roleCode) && StringUtils.isBlank(roleType)) throw invalid("roleType");
        List<JSONObject> units = new ArrayList<>();
        for (UnitInfo unit : organizeManager.listUnitInfosByParams(topUnit, new HashMap<>())) {
            if (topUnit.equals(unit.getTopUnit())) units.add(JSONObject.of("unitCode", unit.getUnitCode(),
                "unitName", unit.getUnitName(), "parentUnit", unit.getParentUnit(), "unitStatus", unit.getUnitStatus()));
        }
        units.sort(java.util.Comparator.comparing(row -> row.getString("unitCode")));
        JSONArray candidates = new JSONArray();
        if (StringUtils.isNotBlank(unitCode)) {
            UnitInfo unit = organizeManager.getUnitByCode(unitCode);
            if (unit == null || !topUnit.equals(unit.getTopUnit())) throw invalid("unitCode");
            for (UserUnit appointment : organizeManager.listUnitUsers(unitCode)) {
                if (!topUnit.equals(appointment.getTopUnit()) || !unitCode.equals(appointment.getUnitCode())) continue;
                String actualCode = "XZ".equals(roleType) ? appointment.getUserRank() : appointment.getUserStation();
                if (StringUtils.isNotBlank(roleCode) && !roleCode.equals(actualCode)) continue;
                candidates.add(JSONObject.of("userUnitId", appointment.getUserUnitId(), "userCode", appointment.getUserCode(),
                    "unitCode", appointment.getUnitCode(), "userRank", appointment.getUserRank(),
                    "userStation", appointment.getUserStation(), "relType", appointment.getRelType()));
            }
            sortRows(candidates);
        }
        return JSONObject.of("applicationId", module.getApplicationId(), "moduleId", moduleId, "topUnit", topUnit,
            "roleTypes", metadataService.listRoleType(), "insideUnitExpressions", metadataService.listInsideUnitExp(),
            "ranks", dictionarySnapshot(topUnit, "rank"), "stations", dictionarySnapshot(topUnit, "station"),
            "units", units, "unitCode", unitCode, "roleType", roleType, "roleCode", roleCode,
            "candidates", candidates, "requiresUnitSelection", StringUtils.isBlank(unitCode),
            "candidateEvidence", "Native appointments in the selected unit; catalog entries are not appointments. Multiple candidates are not automatically selected. Runtime formulas, relation filters and delegation still apply.");
    }

    @Override
    public JSONObject updateOrganizationDictionary(String moduleId, JSONObject input) {
        assertFields(input, List.of("kind", "entries", "expectedFingerprint", "confirmWrite"));
        ModuleInfo module = requireModule(moduleId);
        moduleId = module.getModuleId();
        String topUnit = application(module).getTopUnit();
        String kind = input.getString("kind");
        String catalogCode = catalogCode(topUnit, kind);
        boolean confirmed = Boolean.TRUE.equals(input.getBoolean("confirmWrite"));
        if (confirmed) {
            projectWriteGateManager.requireScope(module.getApplicationId(), ProjectWriteGateManager.WriteMode.CONTENT);
        }
        // Locking/current reads matter under MySQL REPEATABLE READ: a previous module/auth
        // read may already have established an older consistent snapshot in this transaction.
        JSONObject before = dictionarySnapshot(topUnit, kind, confirmed);
        assertFingerprint(input, before);
        JSONArray proposedRows = JSON.parseArray(before.getJSONArray("entries").toJSONString());
        JSONArray diff = new JSONArray();
        Set<String> identities = new HashSet<>();
        for (Object value : entries(input)) {
            JSONObject patch = object(value);
            assertFields(patch, DICTIONARY_FIELDS.stream().filter(field -> !"dataStyle".equals(field)).toList());
            String code = required(patch, "dataCode");
            if (!identities.add(code)) throw invalid("dataCode");
            JSONObject existing = find(proposedRows, "dataCode", code, null);
            if (existing != null && !"U".equals(existing.getString("dataStyle"))) throw invalid("dataStyle");
            JSONObject merged = existing == null ? JSONObject.of("dataStyle", "U", "dataStatus", "T") : JSON.parseObject(existing.toJSONString());
            merged.putAll(patch);
            required(merged, "dataValue");
            if (!"T".equals(merged.getString("dataStatus")) && !"F".equals(merged.getString("dataStatus"))) throw invalid("dataStatus");
            if (!JSON.toJSONString(canonical(merged)).equals(JSON.toJSONString(canonical(existing)))) {
                diff.add(JSONObject.of("before", existing, "after", merged));
                if (existing != null) proposedRows.remove(existing);
                proposedRows.add(merged);
            }
        }
        sortRows(proposedRows);
        JSONObject proposed = JSON.parseObject(before.toJSONString());
        proposed.remove("fingerprint");
        proposed.put("entries", proposedRows);
        if (confirmed && !diff.isEmpty()) {
            for (Object value : diff) {
                JSONObject row = JSON.parseObject(((JSONObject) value).getJSONObject("after").toJSONString());
                row.put("catalogCode", catalogCode);
                dictionaryManager.upsertDataDictionary(row.toJavaObject(DataDictionary.class));
            }
            projectWriteGateManager.markChanged(module.getApplicationId());
        }
        JSONObject result = mutationResult(before, fingerprint(proposed), diff, confirmed);
        if (confirmed) result.put("after", dictionarySnapshot(topUnit, kind, true));
        return result;
    }

    private JSONObject dictionarySnapshot(String topUnit, String kind) {
        return dictionarySnapshot(topUnit, kind, false);
    }

    private JSONObject dictionarySnapshot(String topUnit, String kind, boolean currentRead) {
        String code = catalogCode(topUnit, kind);
        DataCatalog catalog = currentRead ? dataCatalogDao.lockCatalog(code) : dictionaryManager.getDataCatalog(code);
        if (catalog == null || !topUnit.equals(catalog.getTopUnit()) || !"F".equals(catalog.getCatalogStyle())) throw invalid("catalogCode");
        JSONArray entries = new JSONArray();
        List<DataDictionary> values = currentRead ? dataDictionaryDao.listDataDictionaryForUpdate(code)
            : dictionaryManager.listDataDictionaries(Map.of("catalogCode", code));
        for (DataDictionary row : values) {
            JSONObject value = JSON.parseObject(JSON.toJSONString(row));
            JSONObject picked = new JSONObject();
            for (String field : DICTIONARY_FIELDS) picked.put(field, value.get(field));
            entries.add(picked);
        }
        sortRows(entries);
        JSONObject result = JSONObject.of("catalogCode", code, "topUnit", topUnit, "catalogStyle", catalog.getCatalogStyle(),
            "catalogType", catalog.getCatalogType(), "entries", entries);
        result.put("fingerprint", fingerprint(result));
        return result;
    }

    private ModuleInfo requireModule(String moduleId) {
        ModuleInfo module = moduleInfoDao.getModuleById(ArtifactIdentity.normalize(moduleId));
        if (module == null) throw invalid("moduleId");
        return module;
    }

    private ApplicationInfo application(ModuleInfo module) {
        ApplicationInfo application = applicationManager.getApplicationInfoById(module.getApplicationId());
        if (application == null || StringUtils.isBlank(application.getTopUnit())) throw invalid("topUnit");
        return application;
    }

    private void save(String kind, JSONObject row, boolean update) {
        switch (kind) {
            case "variable" -> { FlowVariableDefine value = row.toJavaObject(FlowVariableDefine.class); if (update) flowModuleManager.updateFlowVariableDefine(value); else flowModuleManager.saveFlowVariableDefine(value); }
            case "stage" -> { FlowStageDefine value = row.toJavaObject(FlowStageDefine.class); if (update) flowModuleManager.updateFlowStageDefine(value); else flowModuleManager.saveFlowStageDefine(value); }
            case "role" -> { FlowRoleDefine value = row.toJavaObject(FlowRoleDefine.class); if (update) flowModuleManager.updateFlowRoleDefine(value); else flowModuleManager.saveFlowRoleDefine(value); }
            case "organize" -> { FlowOrganizeDefine value = row.toJavaObject(FlowOrganizeDefine.class); if (update) flowModuleManager.updateFlowOrganizeDefine(value); else flowModuleManager.saveFlowOrganizeDefine(value); }
            default -> throw invalid("kind");
        }
    }

    private static JSONArray rows(List<?> values, String kind) {
        JSONArray rows = new JSONArray();
        for (Object value : values) {
            JSONObject object = JSON.parseObject(JSON.toJSONString(value));
            JSONObject row = JSONObject.of("moduleId", object.get("moduleId"));
            for (String field : FIELDS.get(kind)) row.put(field, object.get(field));
            rows.add(row);
        }
        sortRows(rows);
        return rows;
    }

    private static String catalogCode(String topUnit, String kind) {
        if (!Set.of("rank", "station").contains(kind == null ? "" : kind)) throw invalid("kind");
        return topUnit + ("rank".equals(kind) ? "-RT" : "-ST");
    }

    private static JSONObject mutationResult(JSONObject before, String proposedFingerprint, JSONArray diff, boolean confirmed) {
        return JSONObject.of("before", before, "expectedFingerprint", before.getString("fingerprint"),
            "proposedFingerprint", proposedFingerprint, "diff", diff, "confirmed", confirmed,
            "requiresConfirmation", !confirmed, "updated", confirmed && !diff.isEmpty());
    }

    private static JSONArray entries(JSONObject input) {
        JSONArray values = input.getJSONArray("entries");
        if (values == null || values.isEmpty()) throw invalid("entries");
        return values;
    }

    private static JSONObject object(Object value) {
        if (!(value instanceof JSONObject)) throw invalid("entries");
        return (JSONObject) value;
    }

    private static JSONObject find(JSONArray rows, String key, String code, String moduleId) {
        for (Object value : rows) {
            JSONObject row = (JSONObject) value;
            if (code.equals(row.getString(key)) && (moduleId == null || moduleId.equals(row.getString("moduleId")))) return row;
        }
        return null;
    }

    private static void assertFields(JSONObject input, List<String> fields) {
        if (!fields.containsAll(input.keySet())) throw invalid("entries");
    }

    private static String identity(JSONObject input, String field) {
        Object value = input.get(field);
        if (value != null && !(value instanceof String)) throw invalid(field);
        String normalized = ArtifactIdentity.normalize((String) value);
        input.put(field, normalized);
        return normalized;
    }

    private static String required(JSONObject input, String field) {
        Object value = input.get(field);
        if (!(value instanceof String) || StringUtils.isBlank((String) value) || !value.equals(((String) value).trim())) throw invalid(field);
        return (String) value;
    }

    private static void assertFingerprint(JSONObject input, JSONObject before) {
        if (!before.getString("fingerprint").equals(input.getString("expectedFingerprint"))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.flow_context_stale"));
        }
    }

    private static void sortRows(JSONArray rows) {
        rows.sort(java.util.Comparator.comparing(value -> JSON.toJSONString(canonical(value))));
    }

    private static Object canonical(Object value) {
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> sorted = new TreeMap<>();
            map.forEach((key, item) -> sorted.put(key.toString(), canonical(item)));
            return sorted;
        }
        if (value instanceof List<?> list) return list.stream().map(FlowModuleContextManagerImpl::canonical).toList();
        return value;
    }

    private static String fingerprint(JSONObject value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(JSON.toJSONString(canonical(value)).getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }

    private static ObjectException invalid(String field) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.flow_context_invalid", field));
    }
}
