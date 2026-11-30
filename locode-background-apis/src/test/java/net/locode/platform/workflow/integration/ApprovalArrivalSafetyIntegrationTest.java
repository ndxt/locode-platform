package net.locode.platform.workflow.integration;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.FlowTransitionDao;
import net.locode.platform.workflow.dao.FlowVariableDao;
import net.locode.platform.workflow.dao.NodeInfoDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.dto.CreateFlowOptions;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowTransition;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowExecutionService;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;

/**
 * Real engine/transaction/DAO coverage for automatic approval arrival scheduling.
 * DAO spies only synchronize an otherwise real database interleaving, or bound a broken loop
 * so a missing cycle guard fails the test instead of growing instances indefinitely.
 */
@SpringBootTest(classes = IdePlatformApplication.class, properties = {
    "framework.jdbc.url=jdbc:h2:mem:approvalarrivalsafety;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=5000"
})
@ActiveProfiles("test")
class ApprovalArrivalSafetyIntegrationTest extends WorkflowStationFixture {
    private static final String TOP_UNIT = "arrival-tenant";
    private static final String APPLICATION_ID = "arrival-app";
    private static final String MODULE_ID = "arrival-module";
    private static final String FLOW_CODE = "TEST_APPROVAL_ARRIVAL_SAFETY";
    private static final String CREATOR = "arrival-creator";
    private static final String U1 = "arrival-u1";
    private static final String U2 = "arrival-u2";
    private static final String UNIT = "arrival-unit";

    @Autowired private FlowExecutionService flowExecutionService;
    @Autowired private FlowInfoDao flowInfoDao;
    @Autowired private NodeInfoDao nodeInfoDao;
    @Autowired private FlowTransitionDao flowTransitionDao;
    @Autowired private FlowVariableDao flowVariableDao;
    @Autowired private UserInfoDao userInfoDao;
    @MockitoSpyBean private FlowInstanceDao flowInstanceDao;
    @MockitoSpyBean private NodeInstanceDao nodeInstanceDao;

    @BeforeEach
    void clearPrivateDatabase() {
        seedStation(TOP_UNIT, UNIT, "TEST_ROLE", CREATOR, U1, U2);
        // This module uses Mockito's subclass mock maker. BaseDaoImpl inspects only its
        // immediate generic superclass, so give the spy the same entity metadata as the DAO.
        ReflectionTestUtils.setField(nodeInstanceDao, "poClass", NodeInstance.class);
        ReflectionTestUtils.setField(nodeInstanceDao, "pkClass", String.class);
        ReflectionTestUtils.setField(flowInstanceDao, "poClass", FlowInstance.class);
        ReflectionTestUtils.setField(flowInstanceDao, "pkClass", String.class);
        flowVariableDao.deleteObjectsByProperties(new HashMap<>());
        nodeInstanceDao.deleteObjectsByProperties(new HashMap<>());
        flowInstanceDao.deleteObjectsByProperties(new HashMap<>());
        flowTransitionDao.deleteObjectsByProperties(new HashMap<>());
        nodeInfoDao.deleteObjectsByProperties(new HashMap<>());
        flowInfoDao.deleteObjectsByProperties(new HashMap<>());
        for (String userCode : List.of(CREATOR, U1, U2)) {
            UserInfo user = new UserInfo();
            user.setUserCode(userCode);
            user.setUserName(userCode);
            user.setLoginName(userCode);
            user.setUserType("P");
            user.setUserStatus("T");
            userInfoDao.mergeObject(user);
        }
    }

    @Test
    void parallelSubmissionsLockBeforeNodeWritesAndRefreshPreviouslyUnknownApprovalSiblings() throws Exception {
        seedFlow();
        seedRouter("SPLIT", NodeInfo.ROUTER_TYPE_PARALLEL);
        for (String suffix : List.of("1", "2")) {
            seedOrdinary("WORK" + suffix);
            transition("SPLIT", "WORK" + suffix);
            transition("WORK" + suffix, "REVIEW");
        }
        seedApproval("REVIEW", "S", null);
        seedOrdinary("TAIL");
        transition("REVIEW", "TAIL");
        transition("FIRST", "SPLIT");
        FlowInstance flow = createFlow();
        submit(active(flow, "FIRST").getNodeInstId(), CREATOR, null);
        NodeInstance work1 = active(flow, "WORK1");
        NodeInstance work2 = active(flow, "WORK2");
        submitParallelWithStaleSecondSnapshot(flow, work1, work2, U1, CREATOR);
        for (String suffix : List.of("1", "2")) {
            NodeInstance completedWork = instances(flow, "WORK" + suffix).get(0);
            Assertions.assertEquals(NodeInstance.NODE_STATE_COMPLETE, completedWork.getNodeState());
        }
        List<NodeInstance> reviews = instances(flow, "REVIEW");
        Assertions.assertEquals(2, reviews.size());
        Assertions.assertEquals(1, reviews.stream().map(node -> NodeInstance.calcSuperToken(node.getRunToken())).distinct().count());
        NodeInstance manual = reviews.stream().filter(node -> U1.equals(node.getUserCode())).findFirst().orElseThrow();
        NodeInstance automatic = reviews.stream().filter(node -> CREATOR.equals(node.getUserCode())).findFirst().orElseThrow();
        Assertions.assertEquals(NodeInstance.NODE_STATE_NORMAL, manual.getNodeState());
        Assertions.assertNull(manual.getNodeOptTag());
        Assertions.assertEquals(NodeInstance.NODE_STATE_COMPLETE, automatic.getNodeState());
        Assertions.assertEquals("agree", automatic.getNodeOptTag());
        Assertions.assertEquals(U2, automatic.getLastUpdator());
        Assertions.assertTrue(instances(flow, "TAIL").isEmpty(), "the unseen-at-entry sibling must prevent premature S convergence");
        Assertions.assertEquals(FlowInstance.FLOW_STATE_NORMAL,
            flowInstanceDao.getObjectById(flow.getFlowInstId()).getInstState());
        submit(manual.getNodeInstId(), U1, "agree");
        Assertions.assertEquals(1, instances(flow, "TAIL").size());
        Assertions.assertEquals(NodeInstance.NODE_STATE_NORMAL, active(flow, "TAIL").getNodeState());
    }

    @Test
    void nativeCollectSeesCompletedOrdinarySiblingAfterTheWaitingSubmissionGetsItsLock() throws Exception {
        seedFlow();
        seedRouter("SPLIT", NodeInfo.ROUTER_TYPE_PARALLEL);
        for (String suffix : List.of("1", "2")) {
            seedOrdinary("WORK" + suffix);
            seedApproval("AUTO" + suffix, "F", CREATOR);
            transition("SPLIT", "WORK" + suffix);
            transition("WORK" + suffix, "AUTO" + suffix);
            transition("AUTO" + suffix, "JOIN");
        }
        NodeInfo collect = newNode("JOIN", NodeInfo.NODE_TYPE_ROUTE);
        collect.setOptType(NodeInfo.ROUTER_TYPE_COLLECT);
        collect.setConvergeType(NodeInfo.ROUTER_COLLECT_TYPE_ALL_COMPLETED);
        nodeInfoDao.saveNewObject(collect);
        nodeInfoDao.saveNewObject(newNode("END", NodeInfo.NODE_TYPE_END));
        transition("FIRST", "SPLIT");
        transition("JOIN", "END");
        FlowInstance flow = createFlow();
        submit(active(flow, "FIRST").getNodeInstId(), CREATOR, null);

        submitParallelWithStaleSecondSnapshot(flow, active(flow, "WORK1"), active(flow, "WORK2"),
            CREATOR, CREATOR);

        for (String suffix : List.of("1", "2")) {
            Assertions.assertEquals(NodeInstance.NODE_STATE_COMPLETE, instances(flow, "WORK" + suffix).get(0).getNodeState());
            NodeInstance automatic = instances(flow, "AUTO" + suffix).get(0);
            Assertions.assertEquals(NodeInstance.NODE_STATE_COMPLETE, automatic.getNodeState());
            Assertions.assertEquals("agree", automatic.getNodeOptTag());
        }
        Assertions.assertEquals(FlowInstance.FLOW_STATE_COMPLETE,
            flowInstanceDao.getObjectById(flow.getFlowInstId()).getInstState(),
            "E must see WORK1 already complete; refreshing only approval rows leaves a phantom active branch");
        Assertions.assertTrue(all(flow).stream().noneMatch(NodeInstance::checkIsInRunning));
    }

    @Test
    void ordinaryFlowWithoutApprovalDoesNotAcquireTheApprovalFlowLock() {
        seedFlow();
        seedOrdinary("TAIL");
        transition("FIRST", "TAIL");
        FlowInstance flow = createFlow();
        Mockito.clearInvocations(flowInstanceDao);
        submit(active(flow, "FIRST").getNodeInstId(), CREATOR, null);
        Assertions.assertEquals(NodeInstance.NODE_STATE_NORMAL, active(flow, "TAIL").getNodeState());
        Mockito.verify(flowInstanceDao, Mockito.never()).lockFlowInstanceForUpdate(flow.getFlowInstId());
    }

    @Test
    void repeatedAutomaticGraphVisitFailsAndRollsBackTheWholeHumanSubmission() {
        seedFlow();
        seedApproval("REVIEW", "F", U1);
        seedRouter("RETURN", NodeInfo.ROUTER_TYPE_BRANCH);
        transition("FIRST", "REVIEW");
        transition("REVIEW", "RETURN");
        transition("RETURN", "REVIEW");
        FlowInstance flow = createFlow();
        submit(active(flow, "FIRST").getNodeInstId(), CREATOR, null);
        NodeInstance review = active(flow, "REVIEW");
        Set<String> originalIds = all(flow).stream().map(NodeInstance::getNodeInstId).collect(Collectors.toSet());
        int originalVariableCount = flowVariableDao.listObjectsByProperties(
            Map.of("flowInstId", flow.getFlowInstId())).size();

        AtomicInteger newlyCreatedNodes = new AtomicInteger();
        Mockito.doAnswer(call -> {
            Assertions.assertTrue(newlyCreatedNodes.incrementAndGet() <= 12,
                "missing automatic-cycle protection: stop the regression test before unbounded growth");
            return call.callRealMethod();
        }).when(nodeInstanceDao).saveNewObject(Mockito.any(NodeInstance.class));

        ObjectException error = Assertions.assertThrows(ObjectException.class,
            () -> submit(review.getNodeInstId(), U1, "agree"));
        Assertions.assertEquals(ObjectException.DATA_VALIDATE_ERROR, error.getExceptionCode());
        Assertions.assertEquals(I18nSupport.getMessage("workflow.approve.auto_cycle", Locale.CHINA, "REVIEW", U1),
            error.getMessage());
        Assertions.assertTrue(newlyCreatedNodes.get() > 0, "the automatic graph revisit must be exercised");
        Assertions.assertEquals(originalIds,
            all(flow).stream().map(NodeInstance::getNodeInstId).collect(Collectors.toSet()),
            "every instance created by the failing submission must roll back");
        NodeInstance unchanged = nodeInstanceDao.getObjectById(review.getNodeInstId());
        Assertions.assertEquals(NodeInstance.NODE_STATE_NORMAL, unchanged.getNodeState());
        Assertions.assertNull(unchanged.getNodeOptTag(), "the triggering human approval must roll back too");
        Assertions.assertNull(unchanged.getNodeOptDesc());
        Assertions.assertEquals(originalVariableCount, flowVariableDao.listObjectsByProperties(
            Map.of("flowInstId", flow.getFlowInstId())).size(), "automatic conclusions must roll back");
        Assertions.assertNull(flowVariableDao.getFlowVariableById(flow.getFlowInstId(), "T", "_approveResult_REVIEW"));
        Assertions.assertEquals(FlowInstance.FLOW_STATE_NORMAL,
            flowInstanceDao.getObjectById(flow.getFlowInstId()).getInstState());
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void independentAutomaticSiblingsAndGroupsAreNotMistakenForGraphCycles(boolean twoGroups) {
        seedFlow();
        seedApproval("HISTORY", "L", "reviewers");
        seedApproval("PARALLEL", "S", null);
        seedOrdinary("TAIL");
        transition("FIRST", "HISTORY");
        transition("PARALLEL", "TAIL");
        if (twoGroups) {
            seedRouter("SPLIT", NodeInfo.ROUTER_TYPE_PARALLEL);
            transition("HISTORY", "SPLIT");
            for (String group : List.of("GROUP1", "GROUP2")) {
                seedExpansion(group);
                transition("SPLIT", group);
                transition(group, "PARALLEL");
            }
        } else {
            seedExpansion("GROUP1");
            transition("HISTORY", "GROUP1");
            transition("GROUP1", "PARALLEL");
        }

        FlowInstance flow = createFlow();
        submit(active(flow, "FIRST").getNodeInstId(), CREATOR, null);
        NodeInstance firstHistory = active(flow, "HISTORY");
        submit(firstHistory.getNodeInstId(), U1, "agree");
        NodeInstance secondHistory = active(flow, "HISTORY");
        submit(secondHistory.getNodeInstId(), U2, "agree");

        List<NodeInstance> parallel = instances(flow, "PARALLEL");
        Assertions.assertEquals(twoGroups ? 4 : 2, parallel.size());
        Map<String, List<NodeInstance>> groups = parallel.stream().collect(
            Collectors.groupingBy(node -> NodeInstance.calcSuperToken(node.getRunToken())));
        Assertions.assertEquals(twoGroups ? 2 : 1, groups.size());
        for (List<NodeInstance> group : groups.values()) {
            Assertions.assertEquals(Set.of(U1, U2), group.stream().map(NodeInstance::getUserCode).collect(Collectors.toSet()));
            Assertions.assertEquals(2, group.size(), "all siblings must be materialized before automatic convergence");
            for (NodeInstance node : group) {
                Assertions.assertEquals(NodeInstance.NODE_STATE_COMPLETE, node.getNodeState());
                Assertions.assertEquals("agree", node.getNodeOptTag());
                Assertions.assertEquals(U2, node.getLastUpdator());
                Assertions.assertTrue(node.getNodeOptDesc().contains(U1.equals(node.getUserCode())
                    ? firstHistory.getNodeInstId() : secondHistory.getNodeInstId()));
            }
        }
        Assertions.assertEquals(twoGroups ? 2 : 1, instances(flow, "TAIL").stream()
            .filter(NodeInstance::checkIsInRunning).count());
        Assertions.assertEquals(FlowInstance.FLOW_STATE_NORMAL,
            flowInstanceDao.getObjectById(flow.getFlowInstId()).getInstState());
    }

    private void seedFlow() {
        FlowInfo flow = new FlowInfo();
        flow.setFlowCode(FLOW_CODE);
        flow.setFlowVersion(1);
        flow.setFlowName("Approval arrival safety integration");
        flow.setFlowClass(FlowInfo.FLOW_CLASS_REGULAR);
        flow.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        flow.setTopUnit(TOP_UNIT);
        flow.setApplicationId(APPLICATION_ID);
        flow.setModuleId(MODULE_ID);
        flow.setFirstNodeId(nodeId("FIRST"));
        flow.setFlowJsonDesc(new JSONObject());
        flowInfoDao.saveNewObject(flow);
        seedOrdinary("FIRST");
    }

    private void submitParallelWithStaleSecondSnapshot(FlowInstance flow, NodeInstance work1,
                                                       NodeInstance work2, String firstHandler,
                                                       String secondHandler) throws Exception {
        CountDownLatch firstOwnsFlowLock = new CountDownLatch(1);
        CountDownLatch secondRequestsFlowLock = new CountDownLatch(1);
        AtomicBoolean firstHasFlowLock = new AtomicBoolean();
        AtomicBoolean secondHasFlowLock = new AtomicBoolean();
        Mockito.doAnswer(call -> {
            NodeInstance node = call.getArgument(0);
            if (work1.getNodeInstId().equals(node.getNodeInstId())) {
                Assertions.assertTrue(firstHasFlowLock.get(), "flow lock must precede the first ordinary node write");
            }
            if (work2.getNodeInstId().equals(node.getNodeInstId())) {
                Assertions.assertTrue(secondHasFlowLock.get(), "flow lock must precede the second ordinary node write");
            }
            return call.callRealMethod();
        }).when(nodeInstanceDao).updateNodeInstWithStateCheck(Mockito.any(NodeInstance.class));
        Mockito.doAnswer(call -> {
            if ("approval-arrival-second".equals(Thread.currentThread().getName())) {
                // The second request already loaded its flow; the first has not written WORK1
                // or created its approval yet. Its lock attempt releases the first transaction.
                secondRequestsFlowLock.countDown();
            }
            Object result = call.callRealMethod();
            if ("approval-arrival-first".equals(Thread.currentThread().getName())
                    && firstHasFlowLock.compareAndSet(false, true)) {
                firstOwnsFlowLock.countDown();
                await(secondRequestsFlowLock, "second request must read its snapshot before the first advances");
            }
            if ("approval-arrival-second".equals(Thread.currentThread().getName())) {
                secondHasFlowLock.set(true);
            }
            return result;
        }).when(flowInstanceDao).lockFlowInstanceForUpdate(flow.getFlowInstId());

        AtomicInteger threadNumber = new AtomicInteger();
        ExecutorService executor = Executors.newFixedThreadPool(2, runnable -> {
            Thread thread = new Thread(runnable, threadNumber.incrementAndGet() == 1
                ? "approval-arrival-first" : "approval-arrival-second");
            thread.setDaemon(true);
            return thread;
        });
        try {
            Future<?> first = executor.submit(() -> submitAssigned(work1.getNodeInstId(), U1, firstHandler));
            await(firstOwnsFlowLock, "first submission must own the flow lock before updating WORK1");
            Future<?> second = executor.submit(() -> submitAssigned(work2.getNodeInstId(), U2, secondHandler));
            second.get(15, TimeUnit.SECONDS);
            first.get(15, TimeUnit.SECONDS);
        } finally {
            secondRequestsFlowLock.countDown();
            executor.shutdownNow();
            Assertions.assertTrue(executor.awaitTermination(10, TimeUnit.SECONDS));
        }
        Assertions.assertTrue(firstHasFlowLock.get() && secondHasFlowLock.get(),
            "both submissions must actually exercise the ordered locks");
    }

    private NodeInfo newNode(String code, String type) {
        NodeInfo node = new NodeInfo();
        node.setNodeId(nodeId(code));
        node.setFlowCode(FLOW_CODE);
        node.setFlowVersion(1);
        node.setNodeCode(code);
        node.setNodeName(code);
        node.setNodeType(type);
        node.setApplicationId(APPLICATION_ID);
        node.setModuleId(MODULE_ID);
        return node;
    }

    private void seedOrdinary(String code) {
        NodeInfo node = newNode(code, NodeInfo.NODE_TYPE_OPT);
        node.setOptType(NodeInfo.OPT_RUN_TYPE_DYNAMIC);
        node.setRoleType("GW");
        node.setRoleCode("TEST_ROLE");
        nodeInfoDao.saveNewObject(node);
    }

    private void seedApproval(String code, String mode, String param) {
        NodeInfo node = newNode(code, NodeInfo.NODE_TYPE_OPT);
        JSONObject rule = JSONObject.of("mode", mode, "reject", "end");
        if (param != null) {
            rule.put("param", param);
        }
        node.setOptParam(JSONObject.of("approve", rule));
        nodeInfoDao.saveNewObject(node);
    }

    private void seedRouter(String code, String routerType) {
        NodeInfo node = newNode(code, NodeInfo.NODE_TYPE_ROUTE);
        node.setOptType(routerType);
        nodeInfoDao.saveNewObject(node);
    }

    private void seedExpansion(String code) {
        NodeInfo node = newNode(code, NodeInfo.NODE_TYPE_ROUTE);
        node.setOptType(NodeInfo.ROUTER_TYPE_MULTI_INST);
        node.setMultiInstType(NodeInfo.ROUTER_MULTI_TYPE_VALUE);
        node.setMultiInstParam("reviewers");
        nodeInfoDao.saveNewObject(node);
    }

    private void transition(String from, String to) {
        FlowTransition transition = new FlowTransition();
        transition.setTransCondition("1");
        transition.setTransId("arrival-" + from + "-" + to);
        transition.setFlowCode(FLOW_CODE);
        transition.setFlowVersion(1);
        transition.setTransName(from + " -> " + to);
        transition.setStartNodeId(nodeId(from));
        transition.setEndNodeId(nodeId(to));
        flowTransitionDao.saveNewObject(transition);
    }

    private FlowInstance createFlow() {
        CreateFlowOptions options = CreateFlowOptions.create().flow(FLOW_CODE).version(1);
        options.setUserCode(CREATOR);
        options.setUnitCode(UNIT);
        options.setFlowOptName("Approval arrival safety");
        options.setFlowOptId("arrival-business-record");
        options.setVariables(new HashMap<>(Map.of("reviewers", U1 + "," + U2)));
        options.setClientLocale(Locale.CHINA);
        return flowExecutionService.createInstance(options, context(CREATOR));
    }

    private void submit(String nodeInstId, String actor, String decision) {
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(nodeInstId);
        options.setUserCode(actor);
        options.setUnitCode(UNIT);
        options.setNodeOptTag(decision);
        options.setClientLocale(Locale.CHINA);
        flowExecutionService.submitOpt(options, context(actor));
    }

    private void submitAssigned(String nodeInstId, String actor, String nextHandler) {
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(nodeInstId);
        options.setUserCode(actor);
        options.setUnitCode(UNIT);
        options.setLockOptUser(true);
        options.setWorkUserCode(nextHandler);
        options.setClientLocale(Locale.CHINA);
        flowExecutionService.submitOpt(options, context(actor));
    }

    private WorkflowExecutionContext context(String actor) {
        LoginInfo login = new LoginInfo();
        login.setUserCode(actor);
        login.setLoginSource("WEB");
        login.setLoginIp("127.0.0.1");
        UserInfo operator = new UserInfo();
        operator.setUserCode(actor);
        return WorkflowExecutionContext.builder().topUnit(TOP_UNIT).applicationId(APPLICATION_ID)
            .operator(operator).loginInfo(login).locale(Locale.CHINA).build();
    }

    private NodeInstance active(FlowInstance flow, String code) {
        List<NodeInstance> nodes = instances(flow, code).stream().filter(NodeInstance::checkIsInRunning).toList();
        Assertions.assertEquals(1, nodes.size(), "expected one active instance of " + code);
        return nodes.get(0);
    }

    private List<NodeInstance> instances(FlowInstance flow, String code) {
        return all(flow).stream().filter(node -> nodeId(code).equals(node.getNodeId())).toList();
    }

    private List<NodeInstance> all(FlowInstance flow) {
        return nodeInstanceDao.listObjectsByProperties(Map.of("flowInstId", flow.getFlowInstId()));
    }

    private static String nodeId(String code) {
        return "arrival-node-" + code;
    }

    private static void await(CountDownLatch latch, String message) throws InterruptedException {
        Assertions.assertTrue(latch.await(10, TimeUnit.SECONDS), message);
    }
}
