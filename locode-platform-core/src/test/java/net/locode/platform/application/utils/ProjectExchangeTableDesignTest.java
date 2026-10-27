package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

class ProjectExchangeTableDesignTest {
    @Test
    void structureUsesAuthorizedMetadataWhileLayoutAndOriginalDocumentArePreserved() {
        JSONObject original = JSONObject.of("format", "unified", "tables", JSONArray.of(
                JSONObject.of("id", "node", "tableName", "OUTDATED", "columns", JSONArray.of(JSONObject.of("name", "OLD")),
                        "sources", JSONObject.of("draft", JSONObject.of("id", "draft", "columns", JSONArray.of("UNPUBLISHED")),
                                "physical", JSONObject.of("columns", JSONArray.of("STALE")), "metadata", JSONObject.of("id", "meta"))),
                JSONObject.of("id", "draft-only", "sources", JSONObject.of("draft", JSONObject.of("id", "no-metadata")))),
                "graph", JSONObject.of("viewport", JSONObject.of("x", 12, "y", 34, "zoom", 1), "tables", JSONArray.of(
                        JSONObject.of("id", "node", "position", JSONObject.of("x", 40, "y", 60), "groupIds", JSONArray.of("group"), "columns", JSONArray.of("OLD")))));
        String before = original.toJSONString();
        JSONObject meta = JSONObject.of("tableId", "meta", "serviceId", "db", "tableName", "LIVE", "columns", JSONArray.of(
                JSONObject.of("tableId", "meta", "columnName", "ID", "columnType", "VARCHAR", "fieldType", "string", "columnLength", 22,
                        "mandatory", true, "primaryKey", true, "fieldLabelName", "Identifier", "defaultValue", "'source value'")));
        JSONObject result = ProjectExchangeTableDesign.project(original, Map.of("meta", meta), List.of(
                JSONObject.of("relationId", "edge", "parentTableId", "meta", "childTableId", "meta", "relationName", "Self",
                        "relationDetail", JSONObject.of("ID", "PARENT_ID"))), List.of(
                JSONObject.of("serviceId", "db", "serviceName", "Source", "serviceType", "D")));
        JSONObject table = result.getJSONArray("tables").getJSONObject(0);
        Assertions.assertEquals(1, result.getJSONArray("tables").size());
        Assertions.assertEquals("LIVE", table.getString("tableName"));
        Assertions.assertEquals(1, table.getJSONObject("sources").size());
        JSONObject column = table.getJSONObject("sources").getJSONObject("metadata").getJSONArray("columns").getJSONObject(0);
        Assertions.assertEquals("ID", column.getString("name"));
        Assertions.assertEquals(22, column.getIntValue("length"));
        Assertions.assertEquals("'source value'", column.getString("defaultValue"));
        Assertions.assertEquals("meta", column.getJSONObject("raw").getString("tableId"));
        Assertions.assertEquals(JSONObject.of("x", 40, "y", 60), result.getJSONObject("graph").getJSONArray("tables").getJSONObject(0).getJSONObject("position"));
        JSONObject edge = result.getJSONObject("graph").getJSONArray("relations").getJSONObject(0);
        Assertions.assertEquals("relation", edge.getString("type"));
        Assertions.assertEquals("edge", edge.getJSONObject("data").getString("metadataRelationId"));
        Assertions.assertEquals(JSONObject.of("ID", "PARENT_ID"), edge.getJSONObject("data").getJSONObject("relationDetail"));
        Assertions.assertFalse(result.toJSONString().contains("UNPUBLISHED"));
        Assertions.assertFalse(result.toJSONString().contains("STALE"));
        Assertions.assertFalse(result.toJSONString().contains("OLD"));
        Assertions.assertEquals(before, original.toJSONString());
    }
}
