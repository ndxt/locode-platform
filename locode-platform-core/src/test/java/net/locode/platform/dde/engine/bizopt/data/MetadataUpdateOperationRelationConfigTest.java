package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaRelation;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaObjectService;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Locale;
import java.util.Map;

class MetadataUpdateOperationRelationConfigTest {
    private MetadataUpdateOperation operation;
    private MetaObjectService objects;
    private MetaDataCache cache;
    private BizModel model;
    private MockedStatic<AbstractSourceConnectThreadHolder> connections;

    @BeforeEach
    void setUp() {
        objects = Mockito.mock(MetaObjectService.class);
        cache = Mockito.mock(MetaDataCache.class);
        operation = new MetadataUpdateOperation();
        ReflectionTestUtils.setField(operation, "metaObjectService", objects);
        ReflectionTestUtils.setField(operation, "metaDataCache", cache);
        ResourceBundleMessageSource messages = new ResourceBundleMessageSource();
        messages.setBasename("i18n/dde");
        messages.setDefaultEncoding("UTF-8");
        ReflectionTestUtils.setField(operation, "messageSource", messages);

        MetaTable root = new MetaTable();
        root.setTableId("root");
        root.setServiceId("test-resource");
        root.setRelations(List.of(relation("items", "item"), relation("audits", "audit")));
        MetaTable item = new MetaTable();
        item.setTableId("item");
        Mockito.when(cache.getTableInfoWithRelations("root")).thenReturn(root);
        Mockito.when(cache.getTableInfoWithRelations("item")).thenReturn(item);
        Mockito.when(cache.getDataService("test-resource")).thenReturn(new DataService());
        Mockito.when(objects.updateObjectWithChildren(Mockito.anyString(), Mockito.anyMap(),
            Mockito.anyMap(), Mockito.anyInt())).thenReturn(1);
        model = new BizModel();
        model.putDataSet("rows", List.of(JSONObject.of("id", 1,
            "items", List.of(JSONObject.of("id", 2)),
            "audits", List.of(JSONObject.of("id", 3)))));
        model.putDataSet("depth", 0);
        connections = Mockito.mockStatic(AbstractSourceConnectThreadHolder.class);
    }

    @AfterEach
    void noDatabaseAccess() {
        try {
            connections.verifyNoInteractions();
        } finally {
            connections.close();
        }
    }

    @Test
    void explicitZeroWithEmptyRelationsUpdatesOnlyRoot() throws Exception {
        Map<String, Object> written = assertWrite(
            JSONObject.of("withChildrenDeep", 0, "relations", new JSONArray()), 0);
        Assertions.assertEquals(Map.of("id", 1), written);
    }

    @Test
    void explicitZeroWithSelectedRelationsUsesTheirPaths() throws Exception {
        Map<String, Object> written = assertWrite(
            JSONObject.of("withChildrenDeep", 0, "relations", JSONArray.of("items")), 1);
        Assertions.assertTrue(written.containsKey("items"));
        Assertions.assertFalse(written.containsKey("audits"));
    }

    @Test
    void evaluatedZeroDoesNotConflictWithRelations() throws Exception {
        assertWrite(JSONObject.of("withChildrenDeep", JSONObject.of("__type__", "variable", "value", "depth"),
            "relations", JSONArray.of("items")), 1);
    }

    @Test
    void omittedDepthAndRelationsKeepDefaultOne() throws Exception {
        Map<String, Object> written = assertWrite(new JSONObject(), 1);
        Assertions.assertTrue(written.containsKey("items"));
        Assertions.assertTrue(written.containsKey("audits"));
    }

    @Test
    void relationsWithoutExplicitDepthRemainEffective() throws Exception {
        Map<String, Object> written = assertWrite(JSONObject.of("relations", JSONArray.of("items")), 1);
        Assertions.assertTrue(written.containsKey("items"));
        Assertions.assertFalse(written.containsKey("audits"));
    }

    @ParameterizedTest
    @ValueSource(ints = {1, -1})
    void explicitNonzeroDepthStillConflictsBeforeAnyWrite(int depth) throws Exception {
        ResponseData result = run(JSONObject.of("withChildrenDeep", depth, "relations", new JSONArray()),
            Locale.CHINA);
        Assertions.assertEquals(ObjectException.PARAMETER_NOT_CORRECT, result.getCode());
        Mockito.verifyNoInteractions(objects, cache);
    }

    @Test
    void conflictMessageUsesRequestedLocale() throws Exception {
        ResponseData result = run(JSONObject.of("withChildrenDeep", 1, "relations", new JSONArray()),
            Locale.ENGLISH);
        Assertions.assertEquals(
            "relations cannot be combined with a non-zero withChildrenDeep.", result.getMessage());
        Mockito.verifyNoInteractions(objects, cache);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> assertWrite(JSONObject params, int expectedDepth) throws Exception {
        ResponseData result = run(params, Locale.CHINA);
        Assertions.assertEquals(ResponseData.RESULT_OK, result.getCode(), result.getMessage());
        ArgumentCaptor<Map<String, Object>> written = ArgumentCaptor.forClass(Map.class);
        Mockito.verify(objects).updateObjectWithChildren(Mockito.eq("root"), written.capture(),
            Mockito.anyMap(), Mockito.eq(expectedDepth));
        return written.getValue();
    }

    private ResponseData run(JSONObject params, Locale locale) throws Exception {
        params.put("tableId", "root");
        params.put("updateType", "update");
        params.put("data", JSONObject.of("__type__", "variable", "value", "rows"));
        OptNode node = new OptNode(JSONObject.of("id", "write", "type", "update", "callParams", params));
        return operation.runOpt(model, node, new DataOptContext(locale));
    }

    private static MetaRelation relation(String name, String childTableId) {
        MetaRelation relation = new MetaRelation();
        relation.setRelationName(name);
        relation.setChildTableId(childTableId);
        relation.setRelationDetail(JSONObject.of("id", "rootId"));
        return relation;
    }
}
