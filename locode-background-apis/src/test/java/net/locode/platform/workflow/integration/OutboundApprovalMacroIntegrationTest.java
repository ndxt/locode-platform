package net.locode.platform.workflow.integration;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.dde.engine.BizOptFlowExecutor;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.dto.CreateFlowOptions;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowDefine;
import net.locode.platform.workflow.service.FlowExecutionService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Published Schema-generated approval fragments, real SubmitFlowOperation, native engine/DAOs,
 * and a private H2 outbound request. No workflow operation or persistence is mocked.
 *
 * The application fixture is a real DDE graph: submitFlow -> sqlRun -> results. Its SQL reads
 * the committed workflow conclusion and conditionally updates the outbound record; test-side
 * expected decisions are never supplied to SQL. This is an isolated application fixture,
 * not an acceptance of an existing deployed application's API or browser handling page.
 */
@SpringBootTest(classes = IdePlatformApplication.class, properties = {
    "framework.jdbc.url=jdbc:h2:mem:outboundmacroacceptance;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"
})
@ActiveProfiles("test")
class OutboundApprovalMacroIntegrationTest {
    private static final String TOP_UNIT = "test-tenant-outbound";
    private static final String APPLICATION_ID = "test-app-outbound";
    private static final String MODULE_ID = "test-module-outbound";
    private static final String APPLICANT = "outbound-applicant";
    private static final String U1 = "outbound-u1";
    private static final String U2 = "outbound-u2";
    private static final String U3 = "outbound-u3";
    private static final String UNIT = "test-unit-outbound";

    @Autowired private FlowDefine flowDefine;
    @Autowired private FlowExecutionService flowExecutionService;
    @Autowired private BizOptFlowExecutor bizOptFlow;
    @Autowired private FlowInfoDao flowInfoDao;
    @Autowired private NodeInfoDao nodeInfoDao;
    @Autowired private FlowTransitionDao flowTransitionDao;
    @Autowired private FlowInstanceDao flowInstanceDao;
    @Autowired private NodeInstanceDao nodeInstanceDao;
    @Autowired private FlowVariableDao flowVariableDao;
    @Autowired private FlowStageDao flowStageDao;
    @Autowired private FlowStageDefineDao flowStageDefineDao;
    @Autowired private UserInfoDao userInfoDao;
    @Autowired private DataServiceDao dataServiceDao;

    private DataService businessDatabase;
    private FlowInfo published;
    private FlowInstance instance;
    private NodeInfo approval;
    private String caseName;
    private String recordId;
    private final JSONArray steps = new JSONArray();

    @BeforeEach
    void preparePrivateDatabase() throws Exception {
        // This class has a separate in-memory control database, never the running server's DB.
        flowVariableDao.deleteObjectsByProperties(new HashMap<>());
        nodeInstanceDao.deleteObjectsByProperties(new HashMap<>());
        flowInstanceDao.deleteObjectsByProperties(new HashMap<>());
        flowStageDao.deleteObjectsByProperties(new HashMap<>());
        flowStageDefineDao.deleteObjectsByProperties(new HashMap<>());
        flowTransitionDao.deleteObjectsByProperties(new HashMap<>());
        nodeInfoDao.deleteObjectsByProperties(new HashMap<>());
        flowInfoDao.deleteObjectsByProperties(new HashMap<>());
        for (String code : List.of(APPLICANT, U1, U2, U3)) {
            UserInfo user = new UserInfo();
            user.setUserCode(code);
            user.setUserName(code);
            user.setLoginName(code);
            user.setUserType("P");
            user.setUserStatus("T");
            userInfoDao.mergeObject(user);
        }
        businessDatabase = new DataService();
        businessDatabase.setServiceId("out-" + UUID.randomUUID().toString().substring(0, 12));
        businessDatabase.setServiceName("Isolated outbound approval acceptance");
        businessDatabase.setTopUnit(TOP_UNIT);
        businessDatabase.setServiceType(DataService.TYPE_DATABASE);
        businessDatabase.setServiceUrl("jdbc:h2:mem:outboundmacroacceptance;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        businessDatabase.setUsername("sa");
        businessDatabase.setPassword("");
        businessDatabase.setExtProps(JSONObject.of("minIdle", 0, "maxActive", 2));
        dataServiceDao.saveNewObject(businessDatabase);
        try (var connection = DriverManager.getConnection(businessDatabase.getServiceUrl(), "sa", "");
             var statement = connection.createStatement()) {
            statement.execute("create table if not exists outbound_request (request_id varchar(64) primary key, "
                + "applicant_id varchar(32), review_state varchar(20), quantity decimal(12,2))");
            statement.executeUpdate("delete from outbound_request");
        }
    }

    @AfterEach
    void retainEvidence() throws Exception {
        AbstractSourceConnectThreadHolder.rollbackAndRelease();
        if (instance != null) {
            JSONObject evidence = JSONObject.of("case", caseName,
                "source", "workflow/outbound-approval-macros.json",
                "flowCode", published.getFlowCode(), "flowVersion", published.getFlowVersion(),
                "flowInstId", instance.getFlowInstId(), "recordKey", recordId,
                "businessState", businessState(),
                "flowState", flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState(),
                "steps", steps, "nodes", nodeInstanceDao.listObjectsByProperties(Map.of("flowInstId", instance.getFlowInstId())));
            Path directory = Path.of("target", "outbound-approval-acceptance");
            Files.createDirectories(directory);
            Files.writeString(directory.resolve(caseName + ".json"), JSON.toJSONString(evidence), StandardCharsets.UTF_8);
        }
    }

    @ParameterizedTest
    @CsvSource({"S,agree", "S,reject", "L,agree", "L,reject", "F,agree", "F,reject"})
    void outboundApprovalPersistsCorrectBusinessOutcome(String mode, String decision) throws Exception {
        start(mode, mode + "-" + decision);
        Assertions.assertEquals("pending", businessState());
        if ("S".equals(mode)) {
            Assertions.assertEquals(Set.of(U1, U2, U3), Set.copyOf(active().stream().map(NodeInstance::getUserCode).toList()));
        } else {
            Assertions.assertEquals(List.of(U1), active().stream().map(NodeInstance::getUserCode).toList());
        }
        submit(U1, "agree", "first review", "F".equals(mode) ? U2 : null);
        Assertions.assertEquals("pending", businessState(), "One successful submit must not approve the business record early");
        Assertions.assertEquals(FlowInstance.FLOW_STATE_NORMAL, currentState());
        Assertions.assertEquals("S".equals(mode) ? Set.of(U2, U3) : Set.of(U2),
            Set.copyOf(active().stream().map(NodeInstance::getUserCode).toList()));
        if ("reject".equals(decision)) {
            submit(U2, "reject", "quantity requires correction", "F".equals(mode) ? U3 : null);
        } else {
            submit(U2, "agree", "second review", "F".equals(mode) ? U3 : null);
            Assertions.assertEquals("pending", businessState());
            Assertions.assertEquals(List.of(U3), active().stream().map(NodeInstance::getUserCode).toList());
            submit(U3, "agree", "final review", null);
        }
        Assertions.assertEquals("agree".equals(decision) ? "approved" : "rejected", businessState());
        Assertions.assertEquals(FlowInstance.FLOW_STATE_COMPLETE, currentState(), "reject:route ends via its configured reject END");
        Assertions.assertTrue(active().isEmpty());
        Assertions.assertEquals(decision, resultVariable());
        String terminalCode = "agree".equals(decision) ? "APPROVED" : "REJECTED";
        NodeInfo terminal = published.getNodeList().stream().filter(n -> terminalCode.equals(n.getNodeCode())).findFirst().orElseThrow();
        Assertions.assertTrue(allNodes().stream().anyMatch(n -> terminal.getNodeId().equals(n.getNodeId())
            && NodeInstance.NODE_STATE_COMPLETE.equals(n.getNodeState())));
        if ("S".equals(mode) && "reject".equals(decision)) {
            NodeInstance canceled = allNodes().stream().filter(n -> approval.getNodeId().equals(n.getNodeId())
                && U3.equals(n.getUserCode())).findFirst().orElseThrow();
            Assertions.assertEquals(NodeInstance.NODE_STATE_FORCE, canceled.getNodeState());
            Assertions.assertNull(canceled.getNodeOptTag(), "Canceled sibling must not become an agreement");
        }
        if ("F".equals(mode) && "reject".equals(decision)) {
            Assertions.assertTrue(allNodes().stream().noneMatch(n -> approval.getNodeId().equals(n.getNodeId()) && U3.equals(n.getUserCode())),
                "reject ignores nextApprover and must not create another round");
        }
    }

    @Test
    void blankDecisionAndForeignHandlerCannotConsumeOutboundTask() throws Exception {
        start("L", "L-invalid-submissions");
        NodeInstance task = active().get(0);
        ObjectException blank = Assertions.assertThrows(ObjectException.class,
            () -> submitTask(task, U1, null, null, null));
        // exitWhenError wraps the native node error as DDE ERROR_OPERATION while retaining its message.
        Assertions.assertEquals(ResponseData.ERROR_OPERATION, blank.getExceptionCode());
        Assertions.assertTrue(blank.getMessage().contains(I18nSupport.getMessage(
            "workflow.667.approval_result_required", Locale.CHINA, instance.getFlowInstId(), task.getNodeInstId())));
        ObjectException foreign = Assertions.assertThrows(ObjectException.class,
            () -> submitTask(task, U2, "agree", "not my task", null));
        Assertions.assertEquals(ResponseData.ERROR_OPERATION, foreign.getExceptionCode());
        Assertions.assertTrue(foreign.getMessage().contains(I18nSupport.getMessage(
            "workflow.656.user_without_permission", Locale.CHINA, U2, task.getNodeInstId())));
        steps.add(JSONObject.of("blankDecisionCode", blank.getExceptionCode(),
            "blankDecisionMessage", blank.getMessage(), "foreignHandlerCode", foreign.getExceptionCode(),
            "foreignHandlerMessage", foreign.getMessage()));
        Assertions.assertEquals("pending", businessState());
        Assertions.assertEquals(NodeInstance.NODE_STATE_NORMAL, nodeInstanceDao.getObjectById(task.getNodeInstId()).getNodeState());
    }

    @Test
    void freeChainReturningToAnApprovedPersonRecordsNonBlockingObservation() throws Exception {
        start("F", "F-dedup-loop-observation");
        submit(U1, "agree", "first review", U2);
        submit(U2, "agree", "return to an already approved person", U1);
        // Repeat-review policy is an observation, not a gate for the three requested capabilities.
        // Both automatic completion and a correctly assigned repeat review preserve this chain.
        boolean automaticallyFinished = active().isEmpty();
        steps.add(JSONObject.of("observation", "repeat-approver-on-arrival",
            "blocking", false, "automaticallyFinished", automaticallyFinished,
            "flowState", currentState(), "businessState", businessState()));
        if (automaticallyFinished) {
            Assertions.assertEquals(FlowInstance.FLOW_STATE_COMPLETE, currentState());
            Assertions.assertEquals("approved", businessState());
        } else {
            Assertions.assertEquals(List.of(U1), active().stream().map(NodeInstance::getUserCode).toList(),
                "A repeat review must remain assigned to the explicitly selected approver");
            Assertions.assertEquals(FlowInstance.FLOW_STATE_NORMAL, currentState());
            Assertions.assertEquals("pending", businessState());
        }
    }

    private void start(String mode, String name) throws Exception {
        caseName = name;
        recordId = "outbound-" + name;
        JSONObject fixture;
        try (var stream = getClass().getResourceAsStream("/workflow/outbound-approval-macros.json")) {
            Assertions.assertNotNull(stream, "Generate the S/L/F native macro fixtures before running acceptance");
            fixture = JSON.parseObject(new String(stream.readAllBytes(), StandardCharsets.UTF_8))
                .getJSONObject("scenarios").getJSONObject(mode);
        }
        JSONObject document = fixture.getJSONObject("document");
        FlowStageDefine stage = new FlowStageDefine();
        stage.setModuleId(MODULE_ID);
        stage.setStageCode("S1");
        stage.setStageName("Outbound review");
        flowStageDefineDao.saveNewObject(stage);
        FlowInfo draft = new FlowInfo();
        draft.setFlowCode(document.getString("id"));
        draft.setFlowName(document.getString("name"));
        draft.setTopUnit(TOP_UNIT);
        draft.setApplicationId(APPLICATION_ID);
        draft.setModuleId(MODULE_ID);
        draft.setFlowJsonDesc(fixture.getJSONObject("nativeFlow"));
        flowDefine.saveNewFlowDefine(draft);
        int version = flowDefine.publishFlowDef(draft.getFlowCode(), null);
        published = flowInfoDao.getFlowDefineWithReferencesById(draft.getFlowCode(), version);
        approval = published.getNodeList().stream().filter(n -> "APPROVE".equals(n.getNodeCode())).findFirst().orElseThrow();
        Assertions.assertEquals(mode, approval.getOptParam().getJSONObject("approve").getString("mode"));
        Assertions.assertEquals(1, flowTransitionDao.listObjectsByProperties(Map.of("startNodeId", approval.getNodeId())).size());
        try (var connection = DriverManager.getConnection(businessDatabase.getServiceUrl(), "sa", "");
             var statement = connection.prepareStatement("insert into outbound_request values (?, ?, 'pending', 2.50)")) {
            statement.setString(1, recordId);
            statement.setString(2, APPLICANT);
            statement.executeUpdate();
        }
        CreateFlowOptions options = CreateFlowOptions.create().flow(published.getFlowCode()).version(version);
        options.setUserCode(APPLICANT);
        options.setUnitCode(UNIT);
        options.setModuleId(MODULE_ID);
        options.setFlowOptId(recordId);
        options.setFlowOptName("Isolated outbound approval " + name);
        options.setFlowRoleUsers(Map.of("macro-reviewers", List.of(U1, U2, U3)));
        options.setVariables(Map.of("approverList", List.of(U1, U2, U3)));
        instance = flowExecutionService.createInstance(options, WorkflowExecutionContext.fromDataOptContext(context(APPLICANT)));
    }

    private void submit(String actor, String decision, String opinion, String next) throws Exception {
        NodeInstance task = active().stream().filter(n -> actor.equals(n.getUserCode())).findFirst().orElseThrow();
        submitTask(task, actor, decision, opinion, next);
        steps.add(JSONObject.of("nodeInstId", task.getNodeInstId(), "actor", actor, "decision", decision,
            "nextApprover", next, "flowState", currentState(), "businessState", businessState(),
            "active", active().stream().map(n -> JSONObject.of("nodeInstId", n.getNodeInstId(), "userCode", n.getUserCode(), "token", n.getRunToken())).toList()));
    }

    private void submitTask(NodeInstance task, String actor, String decision, String opinion, String next) throws Exception {
        JSONObject params = JSONObject.of("nodeInstId", task.getNodeInstId(), "userCode", actor,
            "unitCode", UNIT, "approvalResult", decision, "approvalOpinion", opinion, "nextApprover", next);
        DataOptContext execution = context(actor);
        OptApiInfo api = (OptApiInfo) execution.getOptApiInfo();
        api.setExitWhenError(true);
        api.setExtProps(JSONObject.of("transactionErrorPolicy", "rollbackOnError"));
        String sql = "update outbound_request set review_state=(select case v.var_value "
            + "when 'agree' then 'approved' when 'reject' then 'rejected' end from f_flow_variable v "
            + "where v.flow_inst_id=:flow and v.run_token='T' and v.var_name='_approveResult_APPROVE') "
            + "where request_id=:id and applicant_id=:applicant and review_state='pending' "
            + "and exists(select 1 from f_flow_instance f where f.flow_inst_id=:flow "
            + "and f.flow_opt_id=:id and f.inst_state='C') "
            + "and exists(select 1 from f_flow_variable v where v.flow_inst_id=:flow "
            + "and v.run_token='T' and v.var_name='_approveResult_APPROVE' and v.var_value in ('agree','reject'))";
        JSONObject writeback = JSONObject.of("databaseId", businessDatabase.getServiceId(), "runSql", sql,
            "runParams", JSONObject.of("flow", instance.getFlowInstId(), "id", recordId, "applicant", APPLICANT));
        api.setDataOptDescJson(JSONObject.of("nodes", JSONArray.of(
            JSONObject.of("id", "start", "type", "start", "callParams", new JSONObject()),
            JSONObject.of("id", "submit", "type", "submitFlow", "callParams", params),
            JSONObject.of("id", "writeback", "type", "sqlRun", "callParams", writeback),
            JSONObject.of("id", "result", "type", "results", "callParams", JSONObject.of("resultType", "model"))),
            "edges", JSONArray.of(edge("start", "submit"), edge("submit", "writeback"), edge("writeback", "result"))));
        DataOptResult result = bizOptFlow.run(api, execution);
        if (result.hasErrors()) {
            ResponseData error = result.makeErrorResponse();
            throw new ObjectException(error.getCode(), error.getMessage());
        }
        steps.add(JSONObject.of("operation", "submitFlow", "nodeInstId", task.getNodeInstId(),
            "ddeOutput", result.getResultData()));
        NodeInstance completed = nodeInstanceDao.getObjectById(task.getNodeInstId());
        Assertions.assertEquals(NodeInstance.NODE_STATE_COMPLETE, completed.getNodeState());
        Assertions.assertEquals(decision, completed.getNodeOptTag());
        Assertions.assertEquals(opinion, completed.getNodeOptDesc());
    }

    private JSONObject edge(String source, String target) {
        return JSONObject.of("id", source + "-" + target, "sourceNodeId", source,
            "targetNodeId", target, "edgeType", "T", "stepOrder", "1");
    }

    private DataOptContext context(String actor) {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("outbound-acceptance");
        api.setApplicationId(APPLICATION_ID);
        api.setModuleId(MODULE_ID);
        api.setTopUnit(TOP_UNIT);
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setOptApiInfo(api);
        UserInfo user = userInfoDao.getUserByCode(actor);
        LoginInfo login = new LoginInfo();
        login.setUserCode(actor);
        login.setLoginSource("WEB");
        login.setLoginIp("127.0.0.1");
        context.setStackData(ConstantValue.SESSION_DATA_TAG, user);
        context.setStackData(ConstantValue.SESSION_LOGIN_INFO_TAG, login);
        return context;
    }

    private List<NodeInstance> allNodes() {
        return nodeInstanceDao.listObjectsByProperties(Map.of("flowInstId", instance.getFlowInstId()));
    }

    private List<NodeInstance> active() {
        return allNodes().stream().filter(n -> approval.getNodeId().equals(n.getNodeId()) && n.checkIsInRunning()).toList();
    }

    private String currentState() {
        return flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState();
    }

    private String resultVariable() {
        FlowVariable variable = flowVariableDao.getFlowVariableById(instance.getFlowInstId(), NodeInstance.RUN_TOKEN_GLOBAL, "_approveResult_APPROVE");
        return variable == null ? null : variable.getVarValue();
    }

    private String businessState() throws Exception {
        try (var connection = DriverManager.getConnection(businessDatabase.getServiceUrl(), "sa", "");
             var statement = connection.prepareStatement("select review_state from outbound_request where request_id=?")) {
            statement.setString(1, recordId);
            try (var rows = statement.executeQuery()) {
                Assertions.assertTrue(rows.next());
                return rows.getString(1);
            }
        }
    }
}
