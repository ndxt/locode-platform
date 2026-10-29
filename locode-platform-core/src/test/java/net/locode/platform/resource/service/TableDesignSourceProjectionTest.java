package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.List;

class TableDesignSourceProjectionTest {
    @Test
    void equivalentTypeCaseAndDecimalAliasesStayStableWithoutHidingRealTypeChanges() {
        for (String[] pair : List.of(new String[]{"NUMERIC", "number"}, new String[]{"INT", "int"},
                new String[]{"DECIMAL", "number"}, new String[]{"STRING", "string"})) {
            JSONObject raw = JSONObject.of("columnName", "VALUE", "fieldType", pair[1]);
            JSONObject previous = JSONObject.of("name", "VALUE", "type", pair[0], "raw", new JSONObject(raw));
            Assertions.assertEquals(JSONArray.of(previous),
                    TableDesignSourceProjection.columns(JSONArray.of(raw), "draft", JSONArray.of(previous)));
        }
        for (String[] pair : List.of(new String[]{"TINYINT", "int"}, new String[]{"BIGINT", "int"},
                new String[]{"FLOAT", "number"}, new String[]{"DECIMAL(12,2)", "number"},
                new String[]{"string", "number"}, new String[]{"int", "identity"})) {
            JSONObject raw = JSONObject.of("columnName", "VALUE", "fieldType", pair[1]);
            JSONObject previous = JSONObject.of("name", "VALUE", "type", pair[0], "raw", new JSONObject(raw));
            Assertions.assertEquals(pair[1], TableDesignSourceProjection.columns(JSONArray.of(raw), "draft",
                    JSONArray.of(previous)).getJSONObject(0).getString("type"));
        }
    }

    @Test
    void nativeColumnOrderAndDefinitionsReplaceStaleSnapshotsWhileKeepingMatchingExtensions() {
        JSONObject nativeId = JSONObject.of("columnName", "ID", "fieldType", "identity", "primaryKey", true,
                "mandatory", true, "nativeExtension", JSONObject.of("nested", "native"));
        JSONObject nativeName = JSONObject.of("columnName", "NAME", "fieldType", "string", "maxLength", 200,
                "fieldLabelName", " Name ", "columnComment", " New comment ", "propertyName", "name", "defaultValue", " 'untitled' ");
        JSONArray nativeColumns = JSONArray.of(nativeId, nativeName);
        JSONObject oldName = JSONObject.of("name", "name", "type", "VARCHAR", "length", 100,
                "label", "Old", "comment", "Old", "propertyName", "oldProperty", "defaultValue", "'old'",
                "isPrimaryKey", true, "notNull", true, "raw", JSONObject.of("columnName", "NAME", "obsolete", true),
                "extension", JSONObject.of("designer", "keep"));
        JSONArray old = JSONArray.of(oldName, JSONObject.of("name", "REMOVED", "type", "string", "extension", "removed-column"));
        String nativeBefore = nativeColumns.toJSONString(), oldBefore = old.toJSONString();
        JSONArray projected = TableDesignSourceProjection.columns(nativeColumns, "draft", old);
        Assertions.assertEquals(2, projected.size());
        JSONObject id = projected.getJSONObject(0), name = projected.getJSONObject(1);
        Assertions.assertEquals("ID", id.getString("name"));
        Assertions.assertEquals("identity", id.getString("type"));
        Assertions.assertTrue(id.getBooleanValue("isPrimaryKey"));
        Assertions.assertTrue(id.getBooleanValue("notNull"));
        Assertions.assertEquals(nativeId, id.getJSONObject("raw"));
        Assertions.assertEquals("name", name.getString("name"));
        Assertions.assertEquals("string", name.getString("type"));
        Assertions.assertEquals(200, name.getIntValue("length"));
        Assertions.assertEquals("Name", name.getString("label"));
        Assertions.assertEquals("New comment", name.getString("comment"));
        Assertions.assertEquals("name", name.getString("propertyName"));
        Assertions.assertEquals(" 'untitled' ", name.getString("defaultValue"));
        Assertions.assertFalse(name.containsKey("isPrimaryKey"));
        Assertions.assertFalse(name.containsKey("notNull"));
        Assertions.assertEquals(oldName.getJSONObject("extension"), name.getJSONObject("extension"));
        Assertions.assertEquals(nativeName, name.getJSONObject("raw"));
        Assertions.assertEquals(nativeBefore, nativeColumns.toJSONString());
        Assertions.assertEquals(oldBefore, old.toJSONString());
    }

    @Test
    void sourceLayersKeepTheirOwnTypeAndPrecisionSemanticsAndRefreshBehaviorFromNativeFacts() {
        JSONObject raw = JSONObject.of("columnName", "ID", "columnType", "DECIMAL(0, -2)", "fieldType", "number",
                "columnLength", 0, "scale", -2, "referenceType", "1", "referenceData", "userCode",
                "autoCreateRule", " U ", "autoCreateParam", " currentUser ");
        JSONObject old = JSONObject.of("name", "ID", "type", "INT", "length", 50, "scale", 2,
                "referenceType", "3", "referenceData", "oldSql", "reference", JSONObject.of("kind", "sql"),
                "autoCreateRule", "old", "autoCreateParam", "old", "autoCreateCondition", "removed");
        JSONArray metadata = TableDesignSourceProjection.columns(JSONArray.of(raw), "metadata", JSONArray.of(old));
        JSONArray physical = TableDesignSourceProjection.columns(JSONArray.of(raw), "physical", JSONArray.of(old));
        JSONArray draft = TableDesignSourceProjection.columns(JSONArray.of(raw), "draft", JSONArray.of(old));
        JSONObject column = metadata.getJSONObject(0);
        Assertions.assertEquals("DECIMAL", column.getString("type"));
        Assertions.assertFalse(column.containsKey("length"));
        Assertions.assertEquals(-2, column.getIntValue("scale"));
        Assertions.assertEquals("U", column.getString("autoCreateRule"));
        Assertions.assertEquals("currentUser", column.getString("autoCreateParam"));
        Assertions.assertFalse(column.containsKey("autoCreateCondition"));
        Assertions.assertEquals("1", column.getString("referenceType"));
        Assertions.assertEquals("userCode", column.getString("referenceData"));
        Assertions.assertEquals(JSONObject.of("kind", "user", "type", "1", "catalogCode", "userCode", "displayPropertyName", "idDesc"), column.getJSONObject("reference"));
        Assertions.assertEquals(0, physical.getJSONObject(0).getIntValue("length"));
        Assertions.assertEquals("number", draft.getJSONObject(0).getString("type"));
        Assertions.assertFalse(draft.getJSONObject(0).containsKey("length"));
    }

    @Test
    void equivalentMissingFalseNumericAndNullWireRepresentationsDoNotCreateChanges() {
        JSONObject raw = JSONObject.of("columnName", "ID", "fieldType", "string", "maxLength", 32,
                "columnComment", null, "mandatory", false);
        JSONObject old = JSONObject.of("name", "id", "type", "string", "length", 32L, "notNull", false,
                "raw", JSONObject.of("columnName", "ID", "fieldType", "string", "maxLength", 32, "mandatory", false));
        JSONArray projected = TableDesignSourceProjection.columns(JSONArray.of(raw), "draft", JSONArray.of(old));
        Assertions.assertEquals(JSONArray.of(old), projected);
        Assertions.assertEquals(old.toJSONString(), projected.getJSONObject(0).toJSONString());
    }

    @Test
    void incompleteOrDuplicateNativeColumnsAreNotTreatedAsAnEmptySource() {
        Assertions.assertThrows(ObjectException.class, () -> TableDesignSourceProjection.columns(null, "draft", new JSONArray()));
        Assertions.assertThrows(ObjectException.class, () -> TableDesignSourceProjection.columns(JSONArray.of(JSONObject.of("columnName", "ID")), "draft", new JSONArray()));
        Assertions.assertThrows(ObjectException.class, () -> TableDesignSourceProjection.columns(JSONArray.of(
                JSONObject.of("columnName", "ID", "fieldType", "string"), JSONObject.of("columnName", "id", "fieldType", "string")), "draft", new JSONArray()));
        Assertions.assertTrue(TableDesignSourceProjection.columns(new JSONArray(), "draft", new JSONArray()).isEmpty());
    }

    @Test
    void nativeBooleanRepresentationsAndIdentityConstraintsKeepTheSharedDraftSemantics() {
        for (Object value : List.of(true, 1, "true", "Y", "on")) {
            JSONObject raw = JSONObject.of("columnName", "ID", "fieldType", "string", "primaryKey", value, "mandatory", value);
            JSONObject column = TableDesignSourceProjection.columns(JSONArray.of(raw), "draft", null).getJSONObject(0);
            Assertions.assertTrue(column.getBooleanValue("isPrimaryKey"), value.toString());
            Assertions.assertTrue(column.getBooleanValue("notNull"), value.toString());
            Assertions.assertEquals(value, column.getJSONObject("raw").get("primaryKey"));
        }
        for (Object value : List.of(false, 0, "false", "N", "off")) {
            JSONObject raw = JSONObject.of("columnName", "ID", "fieldType", "string", "primaryKey", value, "mandatory", value);
            JSONObject column = TableDesignSourceProjection.columns(JSONArray.of(raw), "draft", null).getJSONObject(0);
            Assertions.assertFalse(column.getBooleanValue("isPrimaryKey"), value.toString());
            Assertions.assertFalse(column.getBooleanValue("notNull"), value.toString());
        }
        JSONObject identity = JSONObject.of("columnName", "ID", "fieldType", "identity", "mandatory", false, "autoIncrement", false);
        JSONObject column = TableDesignSourceProjection.columns(JSONArray.of(identity), "draft", null).getJSONObject(0);
        Assertions.assertTrue(column.getBooleanValue("autoIncrement"));
        Assertions.assertTrue(column.getBooleanValue("notNull"));
        Assertions.assertFalse(column.getBooleanValue("isPrimaryKey"));
        Assertions.assertFalse(identity.getBooleanValue("mandatory"));
        Assertions.assertFalse(identity.getBooleanValue("autoIncrement"));
        identity.put("primaryKey", "not-a-boolean");
        Assertions.assertThrows(ObjectException.class, () -> TableDesignSourceProjection.columns(JSONArray.of(identity), "draft", null));
    }
}
