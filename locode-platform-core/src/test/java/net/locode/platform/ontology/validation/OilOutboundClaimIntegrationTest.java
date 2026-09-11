package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.bizopt.data.RunSqlOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.BizOptUtil;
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

/** Real SQL operator, H2 connections and resource scopes; workflow IO is a controlled test double. */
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

    private DataOptResult runGraph(JSONArray existing, java.util.concurrent.atomic.AtomicInteger created) throws Exception {
        return runGraph(existing, created, "rollbackOnError");
    }

    private DataOptResult runGraph(JSONArray existing, java.util.concurrent.atomic.AtomicInteger created,
                                  String policy) throws Exception {
        return runGraph(existing, created, policy, false);
    }

    private DataOptResult runGraph(JSONArray existing, java.util.concurrent.atomic.AtomicInteger created,
                                  String policy, boolean loseCreateResponse) throws Exception {
        JSONObject graph;
        try (var stream = getClass().getResourceAsStream("/ontology/oil-outbound-submit-backend.json")) {
            graph = JSONObject.parseObject(new String(java.util.Objects.requireNonNull(stream).readAllBytes(), StandardCharsets.UTF_8));
        }
        for (JSONObject item : graph.getJSONArray("nodes").toJavaList(JSONObject.class)) {
            if ("claimRequest".equals(item.getString("id"))) item.getJSONObject("callParams").put("databaseId", service.getServiceId());
        }
        BizOptFlowImpl engine = new BizOptFlowImpl();
        var messages = new org.springframework.context.support.ResourceBundleMessageSource();
        messages.setBasename("i18n/dde");
        ReflectionTestUtils.setField(engine, "messageSource", messages);
        engine.init();
        engine.registerOperation("sqlRun", operation);
        // Workflow IO is controlled here; SQL and the entire branch/error/transaction graph are real.
        engine.registerOperation("query", (model, node, context) -> {
            model.putDataSet(node.getId(), JSONObject.of("requestId", "request-1", "requestNo", "request-no-1", "applicantId", "Urlk7ejo", "reviewState", "draft"));
            return BizOptUtil.createResponseSuccessData(1);
        });
        engine.registerOperation("flowQuery", (model, node, context) -> {
            if (existing == null) throw new IllegalStateException("test query failure");
            model.putDataSet(node.getId(), existing);
            return BizOptUtil.createResponseSuccessData(existing.size());
        });
        engine.registerOperation("createFlow", (model, node, context) -> {
            created.incrementAndGet();
            if (loseCreateResponse) {
                // Simulate an independently persisted instance followed by a failed response.
                // This does not verify the real workflow database transaction boundary.
                existing.add(JSONObject.of("flowInstId", "new-instance", "flowCode", "ontOilReviewV1",
                        "flowOptId", "request-1", "userCode", "Urlk7ejo", "instState", "N"));
                throw new IllegalStateException("test response lost after workflow creation");
            }
            model.putDataSet(node.getId(), JSONObject.of("flowInstId", "new-instance"));
            return BizOptUtil.createResponseSuccessData(1);
        });
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("oil-submit-graph-test");
        api.setTopUnit("test");
        api.setDataOptDescJson(graph);
        api.setExitWhenError(true);
        api.setLogLevel(1);
        if (policy != null) api.setExtProps(JSONObject.of("transactionErrorPolicy", policy));
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setStackData("__session_user", JSONObject.of("userCode", "Urlk7ejo"));
        context.setStackData("__request_body", JSONObject.of("requestId", "request-1"));
        return engine.run(api, context);
    }

    @Test
    void recoveryGraphReusesExistingInstanceWithoutCreatingAnother() throws Exception {
        var created = new java.util.concurrent.atomic.AtomicInteger();
        JSONObject existing = JSONObject.of("flowInstId", "existing-instance", "flowCode", "ontOilReviewV1",
                "flowOptId", "request-1", "userCode", "Urlk7ejo", "instState", "N");
        DataOptResult result = runGraph(JSONArray.of(existing), created);
        Assertions.assertFalse(result.hasErrors());
        Assertions.assertEquals(submissionResult("existing-instance"), result.getResultData());
        Assertions.assertEquals(0, created.get());
        Assertions.assertEquals(0, run(node(), "Urlk7ejo", true).getIntValue("affectedRows"));
    }

    @Test
    void terminalInstanceConflictRollsBackClaimInsteadOfCreatingAgain() throws Exception {
        var created = new java.util.concurrent.atomic.AtomicInteger();
        DataOptResult result = runGraph(JSONArray.of(JSONObject.of("flowInstId", "finished", "instState", "C")), created);
        Assertions.assertTrue(result.hasErrors());
        Assertions.assertEquals(0, created.get());
        Assertions.assertEquals(1, run(node(), "Urlk7ejo", true).getIntValue("affectedRows"));
    }

    @Test
    void emptyQueryCreatesOneInstanceAndRepeatSubmissionCannotCreateAgain() throws Exception {
        var created = new java.util.concurrent.atomic.AtomicInteger();
        DataOptResult result = runGraph(new JSONArray(), created);
        Assertions.assertFalse(result.hasErrors());
        Assertions.assertEquals(submissionResult("new-instance"), result.getResultData());
        Assertions.assertEquals(1, created.get());
        Assertions.assertTrue(runGraph(new JSONArray(), created).hasErrors());
        Assertions.assertEquals(1, created.get());
    }

    private JSONObject submissionResult(String instanceId) {
        return JSONObject.of("requestId", "request-1", "flowInstId", instanceId,
                "flowCode", "ontOilReviewV1", "reviewState", "pending");
    }

    @Test
    void lostCreateResponseRollsBackBusinessClaimAndRetryReusesPersistedInstance() throws Exception {
        var created = new java.util.concurrent.atomic.AtomicInteger();
        JSONArray instances = new JSONArray();
        Assertions.assertThrows(com.centit.support.common.ObjectException.class,
                () -> runGraph(instances, created, "rollbackOnError", true));
        Assertions.assertEquals(1, created.get());
        Assertions.assertEquals(1, instances.size());
        DataOptResult retry = runGraph(instances, created);
        Assertions.assertFalse(retry.hasErrors());
        Assertions.assertEquals(submissionResult("new-instance"), retry.getResultData());
        Assertions.assertEquals(1, created.get());
        Assertions.assertEquals(0, run(node(), "Urlk7ejo", true).getIntValue("affectedRows"));
    }

    @Test
    void ordinaryNodeExceptionAutomaticallyRollsBackWithExitWhenErrorEvenWithoutPolicy() throws Exception {
        var created = new java.util.concurrent.atomic.AtomicInteger();
        Assertions.assertThrows(com.centit.support.common.ObjectException.class,
                () -> runGraph(null, created, null));
        Assertions.assertEquals(0, created.get());
        Assertions.assertEquals(1, run(node(), "Urlk7ejo", true).getIntValue("affectedRows"));
    }

    @Test
    void documentsCurrentErrorEndGapWithDefaultPolicyDespiteExitWhenError() throws Exception {
        var created = new java.util.concurrent.atomic.AtomicInteger();
        DataOptResult result = runGraph(JSONArray.of(JSONObject.of("flowInstId", "finished", "instState", "C")), created, null);
        Assertions.assertTrue(result.hasErrors());
        Assertions.assertEquals(0, created.get());
        // Existing engine behavior: error end skips the ordinary-node exit check and commitPartial commits the claim.
        Assertions.assertEquals(0, run(node(), "Urlk7ejo", true).getIntValue("affectedRows"));
    }
}
