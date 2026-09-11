package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.bizopt.data.RunSqlOperation;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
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

/** Real generated graph, expression evaluator and SQL/H2. Workflow service is a test double. */
class OilOutboundApprovalExecutionTest {
    private DataService resource;
    private RunSqlOperation sql;
    private JSONObject workflow;
    private JSONObject task;
    private String actor = "Uscubjwi";
    private int submissions;
    private boolean loseResponse;
    private boolean failWrite;
    private boolean conflictingWrite;
    private boolean conflictingOwner;

    @BeforeEach
    void setup() throws Exception {
        resource = new DataService();
        resource.setServiceId("approval-" + UUID.randomUUID());
        resource.setServiceName(resource.getServiceId());
        resource.setServiceType(DataService.TYPE_DATABASE);
        resource.setServiceUrl("jdbc:h2:mem:" + resource.getServiceId() + ";DB_CLOSE_DELAY=-1");
        resource.setUsername("sa"); resource.setPassword("");
        resource.setExtProps(JSONObject.of("minIdle", 0, "maxActive", 4));
        update("create table ont_test_outbound_request (request_id varchar(128) primary key, applicant_id varchar(128), review_state varchar(20))");
        update("insert into ont_test_outbound_request values ('record-1', 'Urlk7ejo', 'pending')");
        MetaDataCache cache = Mockito.mock(MetaDataCache.class);
        Mockito.when(cache.getDataService(resource.getServiceId())).thenReturn(resource);
        sql = new RunSqlOperation();
        ReflectionTestUtils.setField(sql, "metaDataCache", cache);
        ReflectionTestUtils.setField(sql, "messageSource", new StaticMessageSource());
        workflow = JSONObject.of("flowInstId", "flow-1", "flowCode", "ontOilReviewV1", "flowOptId", "record-1",
                "userCode", "Urlk7ejo", "instState", "N");
        task = JSONObject.of("nodeInstId", "task-1", "nodeCode", "review", "flowInstId", "flow-1",
                "nodeState", "N", "userCode", "Uscubjwi");
    }

    @AfterEach
    void close() throws Exception {
        AbstractDBConnectPools.closeAllDataSources();
        update("shutdown");
    }

    private void update(String statement) throws Exception {
        try (var connection = DriverManager.getConnection(resource.getServiceUrl(), "sa", "");
             var sqlStatement = connection.createStatement()) { sqlStatement.execute(statement); }
    }

    private JSONObject record() throws Exception {
        try (var connection = DriverManager.getConnection(resource.getServiceUrl(), "sa", "");
             var statement = connection.createStatement();
             var rows = statement.executeQuery("select * from ont_test_outbound_request where request_id='record-1'")) {
            rows.next();
            return JSONObject.of("requestId", rows.getString(1), "applicantId", rows.getString(2), "reviewState", rows.getString(3));
        }
    }

    private DataOptResult run(String decision) throws Exception {
        JSONObject graph;
        try (var stream = getClass().getResourceAsStream("/ontology/oil-outbound-" + decision + "-backend.json")) {
            graph = JSONObject.parseObject(new String(java.util.Objects.requireNonNull(stream).readAllBytes(), StandardCharsets.UTF_8));
        }
        for (JSONObject node : graph.getJSONArray("nodes").toJavaList(JSONObject.class)) {
            if ("sqlRun".equals(node.getString("type"))) node.getJSONObject("callParams").put("databaseId", resource.getServiceId());
        }
        BizOptFlowImpl engine = new BizOptFlowImpl();
        var messages = new org.springframework.context.support.ResourceBundleMessageSource(); messages.setBasename("i18n/dde");
        ReflectionTestUtils.setField(engine, "messageSource", messages); engine.init();
        engine.registerOperation("query", (model, node, context) -> {
            Assertions.assertEquals("record-1", OptNodeParamUtil.getMapParam(node, new BizModelJSONTransform(model), "queryParams").get("requestId"));
            model.putDataSet(node.getId(), record()); return BizOptUtil.createResponseSuccessData(1);
        });
        engine.registerOperation("flowQuery", (model, node, context) -> {
            String type = node.getCallParams().getString("queryType");
            model.putDataSet(node.getId(), JSONArray.of(JSONObject.parseObject(("node".equals(type) ? task : workflow).toJSONString())));
            return BizOptUtil.createResponseSuccessData(1);
        });
        engine.registerOperation("submitFlow", (model, node, context) -> {
            var trans = new BizModelJSONTransform(model);
            Assertions.assertEquals("task-1", OptNodeParamUtil.getStringParam(node, trans, "nodeInstId", null));
            Assertions.assertEquals(actor, OptNodeParamUtil.getStringParam(node, trans, "userCode", null));
            if (!actor.equals(task.getString("userCode"))) throw new IllegalStateException("task owner denied");
            submissions++;
            task.put("nodeState", "C"); task.put("nodeOptTag", node.getCallParams().getString("approvalResult"));
            workflow.put("instState", "reject".equals(task.getString("nodeOptTag")) ? "F" : "C");
            if (loseResponse) throw new IllegalStateException("response lost after separate workflow commit");
            model.putDataSet(node.getId(), new JSONArray()); return BizOptUtil.createResponseSuccessData(1);
        });
        engine.registerOperation("sqlRun", (model, node, context) -> {
            if (conflictingWrite) update("update ont_test_outbound_request set review_state='rejected'");
            if (conflictingOwner) update("update ont_test_outbound_request set applicant_id='another-applicant'");
            var result = sql.runOpt(model, node, context);
            if (failWrite) throw new IllegalStateException("failure after SQL before business commit");
            return result;
        });
        OptApiInfo api = new OptApiInfo(); api.setOptApiId("approval-graph-test"); api.setTopUnit("test");
        api.setDataOptDescJson(graph); api.setExitWhenError(true); api.setLogLevel(1);
        api.setExtProps(JSONObject.of("transactionErrorPolicy", "rollbackOnError"));
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setStackData("__session_user", JSONObject.of("userCode", actor));
        context.setStackData("__request_body", JSONObject.of("objectKey", "record-1", "nodeInstId", "task-1",
                "userCode", "forged", "reviewState", "approved", "approvalResult", "forged"));
        return engine.run(api, context);
    }

    @Test
    void approveAndRepeatReconcileWithoutResubmitting() throws Exception {
        Assertions.assertFalse(run("approve").hasErrors());
        Assertions.assertEquals("approved", record().getString("reviewState"));
        Assertions.assertFalse(run("approve").hasErrors());
        Assertions.assertEquals(1, submissions);
        Assertions.assertTrue(run("reject").hasErrors());
        Assertions.assertEquals(1, submissions);
    }

    @Test
    void rejectWritesRejectionAndDoesNotUseClientDecision() throws Exception {
        Assertions.assertFalse(run("reject").hasErrors());
        Assertions.assertEquals("rejected", record().getString("reviewState"));
        Assertions.assertEquals("reject", task.getString("nodeOptTag"));
    }

    @Test
    void wrongActorSelfReviewAndForeignBusinessBindingCannotSubmit() throws Exception {
        actor = "Urlk7ejo"; Assertions.assertTrue(run("approve").hasErrors());
        actor = "Uscubjwi";
        update("update ont_test_outbound_request set applicant_id='Uscubjwi'");
        Assertions.assertTrue(run("approve").hasErrors());
        update("update ont_test_outbound_request set applicant_id='Urlk7ejo'");
        workflow.put("flowOptId", "another-record"); Assertions.assertTrue(run("approve").hasErrors());
        workflow.put("flowOptId", "record-1"); task.put("nodeCode", "another-node");
        Assertions.assertTrue(run("approve").hasErrors());
        Assertions.assertEquals(0, submissions);
        Assertions.assertEquals("pending", record().getString("reviewState"));
    }

    @Test
    void lostWorkflowResponseCanRecoverWithoutSubmittingAgain() throws Exception {
        loseResponse = true;
        Assertions.assertThrows(Exception.class, () -> run("approve"));
        Assertions.assertEquals("pending", record().getString("reviewState"));
        loseResponse = false;
        Assertions.assertFalse(run("approve").hasErrors());
        Assertions.assertEquals("approved", record().getString("reviewState"));
        Assertions.assertEquals(1, submissions);
    }

    @Test
    void businessWriteFailureRollsBackAndRetryReconcilesCompletedWorkflow() throws Exception {
        failWrite = true;
        Assertions.assertThrows(Exception.class, () -> run("approve"));
        Assertions.assertEquals("pending", record().getString("reviewState"));
        Assertions.assertEquals("C", workflow.getString("instState"));
        failWrite = false;
        Assertions.assertFalse(run("approve").hasErrors());
        Assertions.assertEquals("approved", record().getString("reviewState"));
        Assertions.assertEquals(1, submissions);
    }

    @Test
    void concurrentBusinessStateChangeIsNotOverwritten() throws Exception {
        conflictingWrite = true;
        Assertions.assertTrue(run("approve").hasErrors());
        Assertions.assertEquals("rejected", record().getString("reviewState"));
        Assertions.assertEquals(1, submissions);
    }

    @Test
    void concurrentApplicantChangeBlocksInitialWriteback() throws Exception {
        conflictingOwner = true;
        Assertions.assertTrue(run("approve").hasErrors());
        Assertions.assertEquals("pending", record().getString("reviewState"));
        Assertions.assertEquals("another-applicant", record().getString("applicantId"));
        Assertions.assertEquals(1, submissions);
        conflictingOwner = false;
        Assertions.assertTrue(run("approve").hasErrors());
        Assertions.assertEquals(1, submissions);
    }

    @Test
    void concurrentApplicantChangeBlocksRecoveryWriteback() throws Exception {
        loseResponse = true;
        Assertions.assertThrows(Exception.class, () -> run("approve"));
        loseResponse = false;
        conflictingOwner = true;
        Assertions.assertTrue(run("approve").hasErrors());
        Assertions.assertEquals("pending", record().getString("reviewState"));
        Assertions.assertEquals("another-applicant", record().getString("applicantId"));
        Assertions.assertEquals(1, submissions);
    }

    @Test
    void differentCompletedDecisionCannotBeUsedForRecovery() throws Exception {
        task.put("nodeState", "C"); task.put("nodeOptTag", "reject"); workflow.put("instState", "C");
        Assertions.assertTrue(run("approve").hasErrors());
        Assertions.assertEquals("pending", record().getString("reviewState"));
        Assertions.assertEquals(0, submissions);
    }

    @Test
    void workflowTaskOwnerRejectionCannotReachWriteback() throws Exception {
        task.put("userCode", "different-reviewer");
        Assertions.assertThrows(Exception.class, () -> run("approve"));
        Assertions.assertEquals("pending", record().getString("reviewState"));
        Assertions.assertEquals(0, submissions);
    }
}
