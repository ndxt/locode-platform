package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.bizopt.data.RunSqlOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.context.support.StaticMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.sql.DriverManager;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/** Real SQL operator, independent H2 connections and resource scopes; no workflow/database simulation. */
class OilOutboundClaimIntegrationTest {
    private DataService service;
    private RunSqlOperation operation;

    @BeforeEach
    void setup() throws Exception {
        service = new DataService();
        service.setServiceId("oil-claim-" + UUID.randomUUID());
        service.setServiceName(service.getServiceId());
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl("jdbc:h2:mem:" + service.getServiceId() + ";DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=5000");
        service.setUsername("sa");
        service.setPassword("");
        service.setExtProps(JSONObject.of("minIdle", 0, "maxActive", 4));
        try (var connection = DriverManager.getConnection(service.getServiceUrl(), "sa", "");
             var statement = connection.createStatement()) {
            statement.execute("create table ont_test_outbound_request (request_id varchar(128) primary key, applicant_id varchar(128), review_state varchar(20))");
            statement.execute("insert into ont_test_outbound_request values ('request-1', 'Urlk7ejo', 'draft'), ('request-2', 'Urlk7ejo', 'draft')");
        }
        MetaDataCache cache = Mockito.mock(MetaDataCache.class);
        Mockito.when(cache.getDataService(service.getServiceId())).thenReturn(service);
        operation = new RunSqlOperation();
        ReflectionTestUtils.setField(operation, "metaDataCache", cache);
        ReflectionTestUtils.setField(operation, "messageSource", new StaticMessageSource());
    }

    @AfterEach
    void cleanup() throws Exception {
        AbstractDBConnectPools.closeAllDataSources();
        try (var connection = DriverManager.getConnection(service.getServiceUrl(), "sa", "");
             var statement = connection.createStatement()) {
            statement.execute("shutdown");
        }
    }

    private OptNode node() throws Exception {
        try (var stream = getClass().getResourceAsStream("/ontology/oil-outbound-submit-backend.json")) {
            JSONObject graph = JSONObject.parseObject(new String(java.util.Objects.requireNonNull(stream).readAllBytes(), StandardCharsets.UTF_8));
            JSONObject source = graph.getJSONArray("nodes").toJavaList(JSONObject.class).stream()
                    .filter(item -> "claimRequest".equals(item.getString("id"))).findFirst().orElseThrow();
            source.getJSONObject("callParams").put("databaseId", service.getServiceId());
            return new OptNode(source);
        }
    }

    private JSONObject run(OptNode node, String user, boolean commit) throws Exception {
        BizModel model = new BizModel();
        model.putStackData("__session_user", JSONObject.of("userCode", user));
        model.putDataSet("loadRequest", JSONObject.of("requestId", "request-1"));
        try (var scope = AbstractSourceConnectThreadHolder.beginScope()) {
            var response = operation.runOpt(model, node, new DataOptContext(Locale.CHINA));
            Assertions.assertEquals(0, response.getCode(), response.getMessage());
            JSONObject output = (JSONObject) model.getDataSet("claimRequest");
            if (commit) scope.commit();
            else scope.rollback(new IllegalStateException("test failure after claim"));
            return output;
        }
    }

    @Test
    void twoConcurrentSubmissionsHaveExactlyOneSuccessfulClaim() throws Exception {
        var executor = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            var first = executor.submit(() -> { start.await(); return run(node(), "Urlk7ejo", true).getIntValue("affectedRows"); });
            var second = executor.submit(() -> { start.await(); return run(node(), "Urlk7ejo", true).getIntValue("affectedRows"); });
            start.countDown();
            var counts = List.of(first.get(10, TimeUnit.SECONDS), second.get(10, TimeUnit.SECONDS));
            Assertions.assertEquals(List.of(0, 1), counts.stream().sorted().toList());
            Assertions.assertEquals(0, run(node(), "Urlk7ejo", true).getIntValue("affectedRows"));
        } finally {
            executor.shutdownNow();
            Assertions.assertTrue(executor.awaitTermination(10, TimeUnit.SECONDS));
        }
    }

    @Test
    void rollbackReleasesClaimAndWrongOwnerCannotClaim() throws Exception {
        Assertions.assertEquals(0, run(node(), "someone-else", true).getIntValue("affectedRows"));
        Assertions.assertEquals(1, run(node(), "Urlk7ejo", false).getIntValue("affectedRows"));
        Assertions.assertEquals(1, run(node(), "Urlk7ejo", true).getIntValue("affectedRows"));
    }

    @Test
    void singleResultContainsAffectedRowsAndActualBoundSql() throws Exception {
        JSONObject result = run(node(), "Urlk7ejo", true);
        Assertions.assertEquals(java.util.Set.of("affectedRows", "sql", "parameters"), result.keySet());
        Assertions.assertEquals(1, result.getIntValue("affectedRows"));
        Assertions.assertFalse(result.getString("sql").contains(":requestId"));
        Assertions.assertTrue(result.getString("sql").contains("?"));
        Assertions.assertEquals(List.of("request-1", "Urlk7ejo", "Uscubjwi"), result.getJSONArray("parameters").toJavaList(String.class));
    }

    @Test
    void batchReturnsTotalRowsAndEachExecutedSqlAndParameters() throws Exception {
        OptNode node = node();
        node.getCallParams().put("isBatch", true);
        node.getCallParams().put("runSql", "update ont_test_outbound_request set review_state = 'pending' where request_id in (:ids)");
        node.getCallParams().put("runParams", JSONArray.of(
                JSONObject.of("ids", List.of("request-1", "not-present")),
                JSONObject.of("ids", List.of("request-2"))));
        JSONObject result = run(node, "Urlk7ejo", true);
        Assertions.assertEquals(2, result.getIntValue("affectedRows"));
        Assertions.assertEquals(2, result.getJSONArray("sql").size());
        Assertions.assertNotEquals(result.getJSONArray("sql").getString(0), result.getJSONArray("sql").getString(1));
        Assertions.assertEquals(List.of("request-1", "not-present"), result.getJSONArray("parameters").getJSONArray(0).toJavaList(String.class));
        Assertions.assertEquals(List.of("request-2"), result.getJSONArray("parameters").getJSONArray(1).toJavaList(String.class));
    }

    @Test
    void batchFailureThrowsAndRollsBackEarlierRows() throws Exception {
        OptNode node = node();
        node.getCallParams().put("isBatch", true);
        node.getCallParams().put("runSql", "update ont_test_outbound_request set review_state = :state where request_id = :requestId");
        node.getCallParams().put("runParams", JSONArray.of(
                JSONObject.of("requestId", "request-1", "state", "pending"),
                JSONObject.of("requestId", "request-2", "state", "this-state-exceeds-twenty-characters")));
        Assertions.assertThrows(java.sql.SQLException.class, () -> run(node, "Urlk7ejo", true));
        Assertions.assertEquals(1, run(node(), "Urlk7ejo", true).getIntValue("affectedRows"));
    }
}
