package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class TableDesignIdentityTest {
    JSONObject table(String node, String db, String draft, String meta) {
        return JSONObject.of("id", node, "resourceId", db, "tableName", "ORDERS", "sources",
            JSONObject.of("draft", JSONObject.of("id", draft, "tableType", "T"), "metadata", JSONObject.of("id", meta, "tableType", "T")));
    }
    @Test void sourcesNeverUseCanvasOrAnotherLayersId() {
        JSONObject row = table("canvas", "db", "draft", "meta");
        JSONObject design = JSONObject.of("format", "unified", "tables", JSONArray.of(row));
        assertEquals(java.util.List.of("draft"), TableDesignJsonUtils.extraReferenceTables(design, "TV", "draft"));
        assertEquals(java.util.List.of("meta"), TableDesignJsonUtils.extraReferenceTables(design, "TV", "metadata"));
        row.getJSONObject("sources").remove("metadata");
        assertNull(TableDesignJsonUtils.extraUnifiedTableReferenceId(row, "metadata"));
    }
    @Test void importMapsEachSourceWithoutChangingNodeOrLayout() {
        JSONObject row = table("canvas", "db", "draft", "meta"); row.put("position", JSONObject.of("x", 23));
        JSONObject result = (JSONObject) WorkspaceReferences.rewrite(row, Map.of("service", Map.of("db", "new-db"),
            "draftTable", Map.of("draft", "new-draft"), "metadataTable", Map.of("meta", "new-meta")));
        assertEquals("canvas", result.getString("id")); assertEquals(23, result.getJSONObject("position").getIntValue("x"));
        assertEquals("new-db", result.getString("resourceId"));
        assertEquals("new-draft", result.getJSONObject("sources").getJSONObject("draft").getString("id"));
        assertEquals("new-meta", result.getJSONObject("sources").getJSONObject("metadata").getString("id"));
    }
    @Test void importingFormalDefinitionWithoutTargetMetadataKeepsItAsProvenance() {
        JSONObject row = table("canvas", "source-db", "old-draft", "old-meta");
        row.getJSONObject("sources").remove("draft");
        JSONObject result = (JSONObject) WorkspaceReferences.rewrite(row, Map.of("service", Map.of("source-db", "target-db"),
            "draftTable", Map.of("old-meta", "target-draft"), "metadataTable", Map.of()));
        JSONObject sources = result.getJSONObject("sources");
        assertFalse(sources.containsKey("metadata"));
        assertEquals("target-draft", sources.getJSONObject("draft").getString("id"));
        assertEquals("old-meta", sources.getJSONObject("importedMetadata").getString("id"));
    }
    @Test void crossDatabaseLinesDoNotBecomeMetadataRelations() {
        JSONObject design = JSONObject.of("format", "unified", "tables", JSONArray.of(table("east", "db-a", "draft-a", "meta-a"), table("west", "db-b", "draft-b", "meta-b")),
            "graph", JSONObject.of("relations", JSONArray.of(JSONObject.of("id", "display", "source", "east", "target", "west"))));
        assertTrue(TableDesignJsonUtils.extraReferenceRelations(design).isEmpty());
    }
}
