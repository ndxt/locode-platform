package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.controller.DoApiController;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.DataScopePowerManager;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.HttpJsonSerializer;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.impl.MetaObjectServiceImpl;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/** Real metadata operations and the native return node share the same isolated H2 transaction. */
class MetadataCrudReturnCompositionTest {
    private static final String TABLE_ID = "crud-return-table";
    private DataService service;
    private SingleConnectionDataSource database;
    private JdbcTemplate jdbc;
    private BizOptFlowImpl engine;

    @BeforeEach
    void setUp() throws Exception {
        service = new DataService();
        service.setServiceId("crud-return-" + UUID.randomUUID());
        service.setServiceName(service.getServiceId());
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl("jdbc:h2:mem:" + service.getServiceId()
            + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        service.setUsername("sa");
        service.setPassword("");
        service.setExtProps(JSONObject.of("minIdle", 0, "maxActive", 2));
        database = new SingleConnectionDataSource(service.getServiceUrl(), "sa", "", true);
        jdbc = new JdbcTemplate(database);
        jdbc.execute("create table crud_return_row(id varchar(32) primary key, name varchar(100))");
        jdbc.update("insert into crud_return_row values('A','initial')");

        MetaTable table = new MetaTable();
        table.setTableId(TABLE_ID);
        table.setTableName("crud_return_row");
        table.setServiceId(service.getServiceId());
        column(table, "id", true);
        column(table, "name", false);
        MetaDataCache cache = Mockito.mock(MetaDataCache.class);
        Mockito.when(cache.getDataService(service.getServiceId())).thenReturn(service);
        Mockito.when(cache.getTableInfo(TABLE_ID)).thenReturn(table);
        Mockito.when(cache.getTableInfoAll(TABLE_ID)).thenReturn(table);
        Mockito.when(cache.getTableInfoWithRelations(TABLE_ID)).thenReturn(table);
        MetaObjectServiceImpl objects = new MetaObjectServiceImpl();
        ReflectionTestUtils.setField(objects, "metaDataCache", cache);

        var messages = new ResourceBundleMessageSource();
        messages.setBasename("i18n/dde");
        messages.setDefaultEncoding("UTF-8");
        MetadataQueryOperation query = new MetadataQueryOperation();
        ReflectionTestUtils.setField(query, "metaObjectService", objects);
        ReflectionTestUtils.setField(query, "metaDataCache", cache);
        MetadataUpdateOperation update = new MetadataUpdateOperation();
        ReflectionTestUtils.setField(update, "metaObjectService", objects);
        ReflectionTestUtils.setField(update, "metaDataCache", cache);
        ReflectionTestUtils.setField(update, "messageSource", messages);
        ReflectionTestUtils.setField(update, "dataScopePowerManager", Mockito.mock(DataScopePowerManager.class));
        engine = new BizOptFlowImpl();
        ReflectionTestUtils.setField(engine, "messageSource", messages);
        engine.init();
        engine.registerOperation("query", query);
        engine.registerOperation("update", update);
    }

    @AfterEach
    void close() {
        if (service != null) AbstractDBConnectPools.delDataSource(service);
        if (jdbc != null) jdbc.execute("shutdown");
        if (database != null) database.destroy();
    }

    @Test
    void directNullableGetStillUsesTheNativeMissingReturnError() throws Exception {
        JSONObject graph = queryGraph(variable("operation"));
        DataOptResult found = run(graph, "A");
        Assertions.assertFalse(found.hasErrors());
        Assertions.assertEquals("initial", ((Map<?, ?>) found.getResultData()).get("name"));

        DataOptResult missing = run(graph, "missing");
        Assertions.assertTrue(missing.hasErrors());
        Assertions.assertEquals(ObjectException.DATA_NOT_FOUND_EXCEPTION, missing.getLastError().getCode());
        Assertions.assertEquals("未找到接口返回数据。", missing.getLastError().getMessage());
        DataOptResult englishMissing = run(graph, "missing", Locale.US);
        Assertions.assertEquals(ObjectException.DATA_NOT_FOUND_EXCEPTION, englishMissing.getLastError().getCode());
        Assertions.assertEquals("Interface return data was not found.", englishMissing.getLastError().getMessage());
        Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from crud_return_row", Integer.class));
    }

    @Test
    void aNonNullObjectCanContainTheNullableGetWithoutAnotherNode() throws Exception {
        JSONObject graph = queryGraph(JSONObject.of("item", variable("operation")));
        Map<?, ?> found = Assertions.assertInstanceOf(Map.class, run(graph, "A").getResultData());
        Assertions.assertEquals("A", ((Map<?, ?>) found.get("item")).get("id"));

        DataOptResult result = run(graph, "missing");
        Assertions.assertFalse(result.hasErrors());
        Map<?, ?> missing = Assertions.assertInstanceOf(Map.class, result.getResultData());
        Assertions.assertTrue(missing.containsKey("item"));
        Assertions.assertNull(missing.get("item"));
        Assertions.assertEquals("{\"item\":null}", HttpJsonSerializer.toJSONString(missing, null));
        Assertions.assertEquals(3, graph.getJSONArray("nodes").size());
    }

    @Test
    void deleteStateDoesNotEchoRequestDataForExistingOrAlreadyMissingRows() throws Exception {
        JSONObject graph = graph("update", JSONObject.of("tableId", TABLE_ID,
            "updateType", "delete", "withChildrenDeep", 0,
            "data", variable(ConstantValue.REQUEST_PARAMS_TAG)), JSONObject.of("resultType", "state"));
        for (int attempt = 0; attempt < 2; attempt++) {
            DataOptResult result = run(graph, "A");
            Assertions.assertFalse(result.hasErrors());
            Assertions.assertEquals(DataOptResult.RETURN_CODE_AND_MESSAGE, result.getResultType());
            ResponseData response = Assertions.assertInstanceOf(ResponseData.class, result.getResultData());
            Assertions.assertEquals(ResponseData.RESULT_OK, response.getCode());
            Assertions.assertFalse(JSONObject.toJSONString(response).contains("privateContext"));
            Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from crud_return_row", Integer.class));
        }
    }

    @Test
    void nativeHttpJsonBodiesKeepTheirTypeAndMetadataMergeAcceptsObjectText() throws Exception {
        JSONObject payload = JSONObject.of("id", "A", "name", "updated");
        for (Object body : List.of(payload, JSON.toJSONString(payload))) {
            for (String resultType : List.of("state", "data", "field")) {
                jdbc.update("update crud_return_row set name='initial' where id='A'");
                OptApiInfo api = new OptApiInfo();
                api.setOptApiId("native-json-body");
                api.setOptName("Native JSON body contract");
                api.setTopUnit("isolated-test");
                api.setExitWhenError(true);
                api.setLogLevel(1);
                api.setDataOptDescJson(graph("update", JSONObject.of("tableId", TABLE_ID,
                    "updateType", "merge", "withChildrenDeep", 0,
                    "data", variable(ConstantValue.REQUEST_BODY_TAG)),
                    JSONObject.of("resultType", "field".equals(resultType) ? "data" : resultType,
                        "returnData", "field".equals(resultType)
                            ? JSONObject.of("name", variable("operation.name")) : variable("operation"))));
                MockHttpServletRequest request = new MockHttpServletRequest("POST", "/dde/runDraft/native-json-body");
                request.setContentType("application/json");
                request.setContent(JSON.toJSONString(body).getBytes(StandardCharsets.UTF_8));
                DataOptContext context = ReflectionTestUtils.invokeMethod(new DoApiController() {},
                    "makeDataOptContext", null, api, ConstantValue.RUN_TYPE_DEBUG,
                    ConstantValue.TASK_TYPE_POST, List.of(), request);
                Assertions.assertNotNull(context);
                Assertions.assertEquals(body, context.getStackData(ConstantValue.REQUEST_BODY_TAG));
                DataOptResult result = engine.run(api, context);
                Assertions.assertFalse(result.hasErrors());
                Assertions.assertEquals("updated", jdbc.queryForObject(
                    "select name from crud_return_row where id='A'", String.class));
                if ("state".equals(resultType)) {
                    ResponseData response = Assertions.assertInstanceOf(ResponseData.class, result.getResultData());
                    Assertions.assertEquals(ResponseData.RESULT_OK, response.getCode());
                } else if ("field".equals(resultType)) {
                    Map<?, ?> projected = Assertions.assertInstanceOf(Map.class, result.getResultData());
                    Assertions.assertTrue(projected.containsKey("name"));
                    Assertions.assertEquals(body instanceof String ? null : "updated", projected.get("name"));
                    Assertions.assertEquals(body instanceof String ? "{\"name\":null}" : "{\"name\":\"updated\"}",
                        HttpJsonSerializer.toJSONString(projected, null));
                } else if (body instanceof String) {
                    Assertions.assertEquals(body, Assertions.assertInstanceOf(String.class, result.getResultData()));
                } else {
                    Assertions.assertEquals(payload, Assertions.assertInstanceOf(Map.class, result.getResultData()));
                }
                if ("data".equals(resultType)) {
                    Assertions.assertEquals(JSON.toJSONString(body), HttpJsonSerializer.toJSONString(result.getResultData(), null));
                }
            }
        }
    }

    @Test
    void nativeGetAndDeleteUseQueryParametersWithoutReadingJsonBodies() {
        for (String method : List.of("GET", "DELETE")) {
            MockHttpServletRequest request = new MockHttpServletRequest(method, "/dde/runDraft/native-json-body");
            request.setContentType("application/json");
            request.setContent("{\"id\":\"ignored-body\"}".getBytes(StandardCharsets.UTF_8));
            request.addParameter("id", "query-id");
            DataOptContext context = ReflectionTestUtils.invokeMethod(new DoApiController() {},
                "makeDataOptContext", null, new OptApiInfo(), ConstantValue.RUN_TYPE_DEBUG,
                "GET".equals(method) ? "G" : "D", List.of(), request);
            Assertions.assertNotNull(context);
            Assertions.assertNull(context.getStackData(ConstantValue.REQUEST_BODY_TAG));
            Assertions.assertEquals("query-id", ((Map<?, ?>) context.getStackData(
                ConstantValue.REQUEST_PARAMS_TAG)).get("id"));
        }
    }

    private JSONObject queryGraph(Object returnData) {
        return graph("query", JSONObject.of("tableId", TABLE_ID, "queryType", "get",
            "withChildrenDeep", 0, "isAppendRequestParams", true),
            JSONObject.of("resultType", "data", "returnData", returnData));
    }

    private DataOptResult run(JSONObject graph, String id) throws Exception {
        return run(graph, id, Locale.CHINA);
    }

    private DataOptResult run(JSONObject graph, String id, Locale locale) throws Exception {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("crud-return-contract");
        api.setOptName("CRUD return contract");
        api.setTopUnit("isolated-test");
        api.setExitWhenError(false);
        api.setLogLevel(1);
        api.setDataOptDescJson(graph);
        DataOptContext context = new DataOptContext(locale);
        context.setStackData(ConstantValue.REQUEST_PARAMS_TAG,
            JSONObject.of("id", id, "privateContext", "synthetic-only"));
        return engine.run(api, context);
    }

    private static JSONObject graph(String type, JSONObject operation, JSONObject result) {
        JSONArray nodes = new JSONArray();
        nodes.add(JSONObject.of("id", "start", "type", "start", "callParams", new JSONObject()));
        nodes.add(JSONObject.of("id", "operation", "type", type, "callParams", operation));
        nodes.add(JSONObject.of("id", "end", "type", "results", "callParams", result));
        JSONArray edges = new JSONArray();
        edges.add(JSONObject.of("id", "start-operation", "sourceNodeId", "start",
            "targetNodeId", "operation", "stepOrder", "1", "edgeType", "T"));
        edges.add(JSONObject.of("id", "operation-end", "sourceNodeId", "operation",
            "targetNodeId", "end", "stepOrder", "1", "edgeType", "T"));
        return JSONObject.of("nodes", nodes, "edges", edges);
    }

    private static JSONObject variable(String path) {
        return JSONObject.of("__type__", "variable", "value", path);
    }

    private static void column(MetaTable table, String name, boolean primaryKey) {
        MetaColumn column = new MetaColumn();
        column.setColumnName(name);
        column.setFieldType(FieldType.STRING);
        column.setPrimaryKey(primaryKey);
        table.addColumn(column);
    }
}
