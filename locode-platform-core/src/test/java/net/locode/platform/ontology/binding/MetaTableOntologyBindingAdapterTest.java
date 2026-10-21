package net.locode.platform.ontology.binding;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Map;

class MetaTableOntologyBindingAdapterTest {
    @ParameterizedTest
    @ValueSource(ints = {0, 2})
    void missingPrimaryKeyNeverInventsAFirstColumnOrIdProperty(int columnCount) {
        JSONArray columns = new JSONArray();
        for (int i = 0; i < columnCount; i++) {
            columns.add(JSONObject.of("name", "VALUE_" + i, "type", "VARCHAR", "isPrimaryKey", false));
        }
        JSONObject object = candidate(columns);
        Assertions.assertTrue(object.getJSONObject("key").getJSONArray("properties").isEmpty());
        Assertions.assertEquals("db:ANALYSIS", object.getJSONObject("key").getJSONObject("source").getString("tableId"));
        Assertions.assertEquals(columnCount, object.getJSONArray("properties").size());
        Assertions.assertTrue(object.getJSONArray("properties").stream()
                .noneMatch(value -> ((JSONObject) value).getBooleanValue("required")));
    }

    @Test
    void declaredPrimaryKeyIsPreservedEvenWhenItIsNotTheFirstColumn() {
        JSONObject object = candidate(JSONArray.of(
                JSONObject.of("name", "DESCRIPTION", "type", "VARCHAR", "isPrimaryKey", false),
                JSONObject.of("name", "ROW_ID", "type", "VARCHAR", "isPrimaryKey", true)));
        Assertions.assertEquals(JSONArray.of("rowId"), object.getJSONObject("key").getJSONArray("properties"));
        Assertions.assertFalse(object.getJSONArray("properties").getJSONObject(0).getBooleanValue("required"));
        Assertions.assertTrue(object.getJSONArray("properties").getJSONObject(1).getBooleanValue("required"));
    }

    private JSONObject candidate(JSONArray columns) {
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        JSONObject physical = JSONObject.of("id", "db:ANALYSIS", "tableName", "ANALYSIS", "columns", columns);
        JSONObject design = JSONObject.of("format", "unified", "resourceId", "db", "tables", JSONArray.of(
                JSONObject.of("id", "table:ANALYSIS", "sources", JSONObject.of("physical", physical))));
        Mockito.when(documents.listDocumentJsons("app", "module", ApplicationDocument.DOC_TYPE_TABLE_DESIGN))
                .thenReturn(Map.of("design", design));
        MetaTableOntologyBindingAdapter adapter = new MetaTableOntologyBindingAdapter();
        ReflectionTestUtils.setField(adapter, "documentManager", documents);
        return adapter.buildTableCandidates("app", "module", "db").getJSONArray("objects").getJSONObject(0);
    }
}
