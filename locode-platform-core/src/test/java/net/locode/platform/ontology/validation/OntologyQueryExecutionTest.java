package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.bizopt.data.QuerySqlOperation;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.context.support.StaticMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.sql.DriverManager;
import java.util.Locale;
import java.util.UUID;

/** Generated query graph with real expression evaluation, parameter binding and H2 reads. */
class OntologyQueryExecutionTest {
    private DataService resource;
    private QuerySqlOperation query;
    private JSONArray rows;
    private int queries;

    @BeforeEach
    void setup() throws Exception {
        resource = new DataService();
        resource.setServiceId("owner-query-" + UUID.randomUUID());
        resource.setServiceName(resource.getServiceId());
        resource.setServiceType(DataService.TYPE_DATABASE);
        resource.setServiceUrl("jdbc:h2:mem:" + resource.getServiceId() + ";DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE");
        resource.setUsername("sa"); resource.setPassword("");
        resource.setExtProps(JSONObject.of("minIdle", 0, "maxActive", 4));
        update("create table expense_record (id varchar(10), owner varchar(50), created_at timestamp, amount int, privateNote varchar(50))");
        update("insert into expense_record values ('1','alice','2026-09-01 00:00:00',10,'secret'),"
                + "('2','alice','2026-09-01 12:00:00',20,'secret'),('3','alice','2026-09-01 12:00:00',30,'secret'),"
                + "('4','alice','2026-09-02 00:00:00',40,'secret'),('5','bob','2026-09-01 13:00:00',50,'secret')");
        MetaDataCache cache = Mockito.mock(MetaDataCache.class);
        Mockito.when(cache.getDataService(resource.getServiceId())).thenReturn(resource);
        query = new QuerySqlOperation();
        ReflectionTestUtils.setField(query, "metaDataCache", cache);
        ReflectionTestUtils.setField(query, "messageSource", new StaticMessageSource());
    }

    private void update(String sql) throws Exception {
        try (var connection = DriverManager.getConnection(resource.getServiceUrl(), "sa", "");
             var statement = connection.createStatement()) { statement.execute(sql); }
    }

    @AfterEach
    void close() throws Exception { AbstractDBConnectPools.closeAllDataSources(); update("shutdown"); }

    private boolean run(String actor, Object from, Object to) throws Exception {
        JSONObject graph;
        try (var stream = getClass().getResourceAsStream("/ontology/owner-query-backend.json")) {
            graph = JSONObject.parseObject(new String(java.util.Objects.requireNonNull(stream).readAllBytes(), StandardCharsets.UTF_8));
        }
        for (JSONObject node : graph.getJSONArray("nodes").toJavaList(JSONObject.class)) {
            if ("sqlQuery".equals(node.getString("type"))) node.getJSONObject("callParams").put("databaseId", resource.getServiceId());
        }
        var engine = new BizOptFlowImpl();
        var messages = new org.springframework.context.support.ResourceBundleMessageSource(); messages.setBasename("i18n/dde");
        ReflectionTestUtils.setField(engine, "messageSource", messages); engine.init();
        engine.registerOperation("sqlQuery", (model, node, context) -> {
            queries++;
            var result = query.runOpt(model, node, context);
            rows = (JSONArray) model.getDataSet(node.getId());
            return result;
        });
        var api = new OptApiInfo(); api.setOptApiId("query-test"); api.setTopUnit("test");
        api.setDataOptDescJson(graph); api.setExitWhenError(true);
        var context = new DataOptContext(Locale.CHINA);
        context.setStackData("__session_user", JSONObject.of("userCode", actor));
        context.setStackData("__request_params", JSONObject.of("fromDate", from, "toDate", to,
                "queryOwner", "bob", "pageSize", -1, "pageNo", 2, "fromTime", "1900-01-01"));
        var result = engine.run(api, context);
        if (!result.hasErrors()) rows = (JSONArray) result.getResultData();
        return !result.hasErrors();
    }

    @Test
    void enforcesOwnerFieldsTimeAndBoundedStableOrder() throws Exception {
        Assertions.assertTrue(run("alice", "2026-09-01", "2026-09-02"));
        Assertions.assertEquals(2, rows.size());
        Assertions.assertEquals("3", rows.getJSONObject(0).getString("id"));
        Assertions.assertEquals("2", rows.getJSONObject(1).getString("id"));
        Assertions.assertEquals(java.util.Set.of("id", "amount", "createdAt"), rows.getJSONObject(0).keySet());
        Assertions.assertTrue(run("bob", "2026-09-01", "2026-09-02"));
        Assertions.assertEquals(1, rows.size());
        Assertions.assertEquals("5", rows.getJSONObject(0).getString("id"));
        Assertions.assertTrue(run("alice", "2026-09-02", "2026-09-03"));
        Assertions.assertEquals(1, rows.size());
        Assertions.assertEquals("4", rows.getJSONObject(0).getString("id"));
    }

    @Test
    void missingSessionAndReversedOrEmptyDatesCannotQuery() throws Exception {
        Assertions.assertFalse(run(null, "2026-09-01", "2026-09-02"));
        Assertions.assertFalse(run("alice", "2026-09-02", "2026-09-01"));
        Assertions.assertFalse(run("alice", "2026-09-01", "2026-09-01"));
        Assertions.assertFalse(run("alice", null, "2026-09-02"));
        Assertions.assertEquals(0, queries);
    }

    @Test
    void invalidDatesCannotReachDatabase() throws Exception {
        for (String invalid : java.util.List.of("2026-02-30", "2026-9-01", "2026-09-01 12:00:00", "x' OR 1=1")) {
            try { Assertions.assertFalse(run("alice", invalid, "2026-10-01")); }
            catch (Exception expectedValidationFailure) { /* Existing engine exception path also denies the read. */ }
        }
        Assertions.assertEquals(0, queries);
    }
}
