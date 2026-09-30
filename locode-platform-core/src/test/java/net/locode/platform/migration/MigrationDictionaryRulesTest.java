package net.locode.platform.migration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dto.MigrationObjectType;
import net.locode.platform.migration.service.*;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.*;

class MigrationDictionaryRulesTest {
    private Map<LegacyMigrationReader.Table, JSONObject> source;
    private Map<MigrationObjectType, Map<String, JSONObject>> targets;
    private MigrationNativeAdapter nativeTarget;
    @BeforeEach void setup() {
        source = new EnumMap<>(LegacyMigrationReader.Table.class); targets = new EnumMap<>(MigrationObjectType.class);
        for (var t : LegacyMigrationReader.Table.values()) { source.put(t, JSONObject.of("status", "READY", "rows", new ArrayList<JSONObject>())); }
        for (var t : MigrationObjectType.values()) { targets.put(t, new HashMap<>()); }
        nativeTarget = Mockito.mock(MigrationNativeAdapter.class);
    }
    private void add(LegacyMigrationReader.Table t, JSONObject r) { source.get(t).getJSONArray("rows").add(r); }
    private void catalog(String code, String type) { add(LegacyMigrationReader.Table.CATALOG, JSONObject.of("catalogcode", code, "catalogname", code, "catalogtype", type)); }
    private void item(String catalog, String code, String tag, String parent) { add(LegacyMigrationReader.Table.DICTIONARY, JSONObject.of("catalogcode", catalog, "datacode", code, "datavalue", code, "datatag", tag, "extracode", parent)); }
    private List<JSONObject> evaluate(JSONObject config, Map<String, JSONObject> maps) { return MigrationEvaluation.evaluate("test", "script", source, maps, config, targets, nativeTarget); }
    private JSONObject find(List<JSONObject> rows, String catalog, String code) {
        String key = code == null ? MigrationNativeAdapter.key(catalog) : MigrationNativeAdapter.key(catalog, code);
        return rows.stream().filter(r -> key.equals(r.getJSONObject("data").getString("sourceKey"))).findFirst().orElseThrow();
    }
    private MigrationRuleSimulation.Result apply(List<JSONObject> rows, String... presets) {
        return MigrationRuleSimulation.apply(JSONObject.of("presets", List.of(presets)), rows, new JSONObject(), Map.of(), targets, "admin");
    }
    @Test void emptyMarkersAndKnownBusinessMarkersBecomeUsableWithoutLosingRawValues() {
        catalog("plain", "L"); for (String tag : new String[]{null, "", "  ", "T", "D", "unknown", "F"}) { item("plain", Objects.toString(tag, "null"), tag, null); }
        for (String[] value : new String[][]{{"SYSPARAM","F"},{"WFNotice","F"},{"WTPG","F"},{"WFExpireOpt","N"},{"SYSPARAM","1"},{"processName","S"}}) {
            if (source.get(LegacyMigrationReader.Table.CATALOG).getJSONArray("rows").stream().noneMatch(r -> value[0].equals(((JSONObject)r).getString("catalogcode")))) catalog(value[0], "L");
            item(value[0], value[1], value[1], null);
        }
        String original = MigrationFingerprint.of(source); var before = evaluate(new JSONObject(), Map.of());
        var rules = apply(before, "EMPTY_STATUS_T", "KNOWN_TAGS_T"); var after = evaluate(rules.config(), rules.mappings());
        for (String code : List.of("null", "", "  ", "T")) { Assertions.assertEquals("T", find(after,"plain",code).getJSONObject("data").getJSONObject("source").getString("dataStatus")); }
        Assertions.assertFalse(find(after,"plain","D").getJSONObject("data").getBooleanValue("active"));
        Assertions.assertEquals("CONFLICT",find(after,"plain","unknown").getString("state"));
        Assertions.assertEquals("CONFLICT",find(after,"plain","F").getString("state"));
        JSONObject special=find(after,"SYSPARAM","F").getJSONObject("data");
        Assertions.assertEquals("T",special.getJSONObject("source").getString("dataStatus")); Assertions.assertEquals("F",special.getJSONObject("extra").getString("datatag"));
        Assertions.assertEquals(original,MigrationFingerprint.of(source));
    }
    @Test void directoryAndExactDecisionsOverrideDefaultAndTargetDisabledIsProtected() {
        catalog("plain","L"); item("plain","x",null,null);
        JSONObject config=JSONObject.of("dictionaryEmptyStatus","T","dictionaryRules",JSONObject.of(MigrationProjection.ruleKey("plain","status",null),JSONObject.of("value","F")));
        Assertions.assertEquals("F",find(evaluate(config,Map.of()),"plain","x").getJSONObject("data").getJSONObject("source").getString("dataStatus"));
        String id=MigrationProjection.mappingKey(MigrationObjectType.DICTIONARY,MigrationNativeAdapter.key("plain","x"));
        JSONObject data=JSONObject.of("objectType","DICTIONARY","sourceKey",MigrationNativeAdapter.key("plain","x"),"planned",true,"targetKey",MigrationNativeAdapter.key("plain","x"),"semantics",JSONObject.of("dataStatus","T"),"semanticSourceFingerprint",MigrationFingerprint.of(source.get(LegacyMigrationReader.Table.DICTIONARY).getJSONArray("rows").getJSONObject(0)));
        Assertions.assertEquals("T",find(evaluate(config,Map.of(id,JSONObject.of("id",id,"version",1,"data",data))),"plain","x").getJSONObject("data").getJSONObject("source").getString("dataStatus"));
        targets.get(MigrationObjectType.DICTIONARY).put(MigrationNativeAdapter.key("plain"),JSONObject.of("catalogName","plain","catalogType","L"));
        targets.get(MigrationObjectType.DICTIONARY).put(MigrationNativeAdapter.key("plain","x"),JSONObject.of("dataValue","x","dataStatus","F"));
        Assertions.assertEquals("STATUS_CHANGE_REVIEW",find(evaluate(JSONObject.of("dictionaryEmptyStatus","T"),Map.of()),"plain","x").getJSONObject("data").getString("problem"));
    }
    @Test void exactRootRepairsPreserveDescendantsAndDoNotHideOtherOrphans() {
        catalog("jsdq","T"); item("jsdq","321000",null,"321000"); item("jsdq","321002",null,"321000");
        catalog("equipment","T"); item("equipment","equipment","T","0"); item("equipment","car","T","equipment"); item("equipment","bad","T","missing");
        var applied=apply(evaluate(new JSONObject(),Map.of()),"EMPTY_STATUS_T","JSDQ_ROOT","EQUIPMENT_ROOT");
        var rows=evaluate(applied.config(),applied.mappings());
        Assertions.assertNull(find(rows,"jsdq","321000").getJSONObject("data").getJSONObject("source").get("parentCode"));
        Assertions.assertEquals("321000",find(rows,"jsdq","321002").getJSONObject("data").getJSONObject("source").getString("parentCode"));
        Assertions.assertEquals("equipment",find(rows,"equipment","car").getJSONObject("data").getJSONObject("source").getString("parentCode"));
        Assertions.assertEquals("DICTIONARY_PARENT_MISSING",find(rows,"equipment","bad").getJSONObject("data").getString("problem"));
    }
    @Test void identicalDuplicatesFoldButDifferentRowsStillBlock() {
        catalog("same","L"); catalog("same","L"); catalog("different","L"); catalog("different","T");
        var applied=apply(evaluate(new JSONObject(),Map.of()),"IDENTICAL_DUPLICATES"); var rows=evaluate(applied.config(),applied.mappings());
        Assertions.assertEquals("NEW",find(rows,"same",null).getString("state"));
        Assertions.assertEquals(2,find(rows,"same",null).getJSONObject("data").getIntValue("duplicateCount"));
        Assertions.assertEquals("DUPLICATE_SOURCE_KEY",find(rows,"different",null).getJSONObject("data").getString("problem"));
    }
    @Test void nativeCatalogRetainsAttributesAndChildCodeMeaningConflictsRemain() {
        catalog("StationType","L"); item("StationType","good","T",null); item("StationType","conflict","T",null);
        String nativeCode=MigrationProjection.catalog("StationType");
        targets.get(MigrationObjectType.POSITION).put(MigrationNativeAdapter.key(nativeCode),JSONObject.of("catalogName","平台岗位","catalogType","L","_builtin",true));
        targets.get(MigrationObjectType.POSITION).put(MigrationNativeAdapter.key(nativeCode,"conflict"),JSONObject.of("dataValue","不同含义","dataStatus","T"));
        var applied=apply(evaluate(new JSONObject(),Map.of()),"NATIVE_CATALOGS"); var rows=evaluate(applied.config(),applied.mappings());
        Assertions.assertEquals("TARGET_PRESERVED",find(rows,"StationType",null).getString("state"));
        Assertions.assertEquals("NEW",find(rows,"StationType","good").getString("state"));
        Assertions.assertEquals("CONFLICT",find(rows,"StationType","conflict").getString("state"));
    }
    @Test void bindAndKeepTargetResolvesFirstBindingWithoutSecondConflictAndRejectsTreeFlattening() {
        catalog("legacy","L"); targets.get(MigrationObjectType.DICTIONARY).put(MigrationNativeAdapter.key("modern"),JSONObject.of("catalogName","legacy","catalogType","L","catalogDesc","保留说明"));
        var rows=evaluate(new JSONObject(),Map.of()); JSONObject row=find(rows,"legacy",null);
        JSONObject request=JSONObject.of("decisions",List.of(JSONObject.of("groupId",MigrationWorkbench.groupId(row),"decision","BIND_KEEP_TARGET")));
        var applied=MigrationRuleSimulation.apply(request,rows,new JSONObject(),Map.of(),targets,"admin");
        Assertions.assertEquals("TARGET_PRESERVED",find(evaluate(applied.config(),applied.mappings()),"legacy",null).getString("state"));
        targets.get(MigrationObjectType.DICTIONARY).get(MigrationNativeAdapter.key("modern")).put("catalogType","T");
        Assertions.assertThrows(RuntimeException.class,()->MigrationRuleSimulation.apply(request,rows,new JSONObject(),Map.of(),targets,"admin"));
    }
}
