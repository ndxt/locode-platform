package net.locode.platform.workflow.integration;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.dde.engine.bizopt.data.RunSqlOperation;
import net.locode.platform.dde.engine.bizopt.data.WriteSqlOperation;
import net.locode.platform.dde.engine.bizopt.logic.DefineDataOperation;
import net.locode.platform.dde.engine.bizopt.workflow.CreateFlowOperation;
import net.locode.platform.dde.engine.bizopt.workflow.SubmitFlowOperation;
import net.locode.platform.dde.engine.bizopt.workflow.ViewFlowOperation;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.service.CachedDataSupplier;
import net.locode.platform.workflow.commons.WorkflowException;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.dto.CreateFlowOptions;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowExecutionService;
import net.locode.platform.workflow.service.FlowNodeMaintenanceService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

/**
 * FlowExecutionService.submitOpt 端到端集成测试（Phase 3.4/3.5 的核心安全前提）。
 *
 * <p>覆盖不变式：</p>
 * <ul>
 *   <li><b>正常流转</b>：createInstance → submitOpt(开始 A) → submitOpt(业务 C) → 流程结束 F</li>
 *   <li><b>不变式 3</b>：流程已完成（instState=C/F）后 submitOpt 被拒绝（抛 IncorrectNodeState）</li>
 *   <li><b>不变式 4</b>：节点已完成（nodeState=C）但流程仍在运行时，重复 submitOpt 同一节点被拒绝</li>
 * </ul>
 *
 * <p>构造的最小流程：A(开始) → C(业务) → F(结束)，2 条流转。
 * 业务节点 C 设 optType=DYNAMIC + roleType=GW：
 * <ul>
 *   <li>DYNAMIC：submitToNextOptNode 不强制解析操作人（避开 NodeUserNotFound）</li>
 *   <li>GW：测试目录中实际担任该岗位的用户可以提交动态待办</li>
 *   <li>noticeType 留空：避免触发 NotificationCenter.sendMessage</li>
 *   <li>stageCode 非空：避免 submitToNextOptNode 进入 stage_define 查询的 NPE 分支</li>
 * </ul>
 *
 * <p>外部依赖：submitOpt 路径在本测试只触及 OperationLogCenter（异步队列，不写库）。
 * NotificationCenter/FlowEventManager/callDdeApi/flowScriptRuntime 在 C 节点 noticeType=null、
 * 非自动节点、非同步节点路径下不会被触发，无需 mock。</p>
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
class SubmitOptIntegrationTest extends WorkflowStationFixture {

    private static final String TOP_UNIT = "test-tenant-submit-001";
    private static final String APPLICATION_ID = "test-app-submit-001";
    private static final String MODULE_ID = "test-module-submit-001";
    private static final String FLOW_CODE = "TEST_FLOW_SUBMIT_001";
    private static final Integer FLOW_VERSION = 1;
    private static final String USER_CODE = "test-user-submit-001";
    private static final String UNIT_CODE = "test-unit-submit-001";

    private static final String NODE_A_ID = "node-submit-a-start-000001";
    private static final String NODE_C_ID = "node-submit-c-opt-000002";
    private static final String NODE_F_ID = "node-submit-f-end-000003";

    @Autowired
    private FlowExecutionService flowExecutionService;
    @Autowired
    private FlowInfoDao flowInfoDao;
    @Autowired
    private NodeInfoDao nodeInfoDao;
    @Autowired
    private FlowTransitionDao flowTransitionDao;
    @Autowired
    private FlowInstanceDao flowInstanceDao;
    @Autowired
    private NodeInstanceDao nodeInstanceDao;
    @Autowired
    private FlowStageDao flowStageDao;
    @Autowired
    private FlowStageDefineDao flowStageDefineDao;
    @Autowired
    private CreateFlowOperation createFlowOperation;
    @Autowired
    private SubmitFlowOperation submitFlowOperation;
    @Autowired
    private ViewFlowOperation viewFlowOperation;
    @Autowired
    private UserInfoDao userInfoDao;
    @Autowired
    private UnitInfoDao unitInfoDao;
    @Autowired
    private UserUnitDao userUnitDao;
    @Autowired
    private FlowWorkTeamDao flowWorkTeamDao;
    @Autowired
    private RoleRelegateDao roleRelegateDao;
    @Autowired
    private FlowNodeMaintenanceService flowNodeMaintenanceService;
    @Autowired
    private CachedDataSupplier cachedDataSupplier;

    @BeforeEach
    void setUp() {
        seedStation(TOP_UNIT, UNIT_CODE, "TEST_ROLE", USER_CODE);
        // Another Spring test context may point the JVM-wide dictionary cache at its private H2.
        // Native role resolution must read this fixture's real directory, not the previous context.
        CodeRepositoryCache.setCachedDataSupplier(cachedDataSupplier);
        CodeRepositoryCache.evictCache("UserInfo", TOP_UNIT);
        CodeRepositoryCache.evictCache("UnitInfo", TOP_UNIT);
        CodeRepositoryCache.evictCache("UserUnit", TOP_UNIT);
        // 清理同 VM 内多个测试方法共享 H2 的残留数据
        flowInstanceDao.deleteObjectsByProperties(new HashMap<>());
        nodeInstanceDao.deleteObjectsByProperties(new HashMap<>());
        flowStageDao.deleteObjectsByProperties(new HashMap<>());
        flowStageDefineDao.deleteObjectsByProperties(new HashMap<>());
        flowTransitionDao.deleteObjectsByProperties(new HashMap<>());
        nodeInfoDao.deleteObjectsByProperties(new HashMap<>());
        flowInfoDao.deleteObjectsByProperties(new HashMap<>());
    }

    @Test
    void ddeWorkflowDatasets_exposeNativeInstancesAndListsWithoutInventedWrappers() throws Exception {
        seedFlowDefine();
        WorkflowExecutionContext executionContext = buildContext();
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("workflow-native-datasets");
        api.setTopUnit(TOP_UNIT);
        api.setApplicationId(APPLICATION_ID);
        api.setModuleId(MODULE_ID);
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setOptApiInfo(api);
        context.setStackData(ConstantValue.SESSION_DATA_TAG, executionContext.getOperator());
        context.setStackData(ConstantValue.SESSION_LOGIN_INFO_TAG, executionContext.getLoginInfo());
        BizModel model = new BizModel();
        BizModelJSONTransform variables = new BizModelJSONTransform(model);

        OptNode create = new OptNode(JSONObject.of("id", "created", "type", "createFlow", "callParams",
            JSONObject.of("flowCode", FLOW_CODE, "flowOptId", "biz-dde-datasets-001",
                "flowOptName", "Native workflow datasets", "userCode", USER_CODE, "unitCode", UNIT_CODE,
                "optParams", JSONObject.of("flowVersion", FLOW_VERSION))));
        assertEquals(ResponseData.RESULT_OK, createFlowOperation.runOpt(model, create, context).getCode());
        FlowInstance instance = assertInstanceOf(FlowInstance.class, model.getDataSet("created"));
        String flowInstId = instance.getFlowInstId();
        assertNotNull(flowInstanceDao.getObjectById(flowInstId));
        assertEquals(flowInstId, variables.getVarValue("created.flowInstId"));
        assertNull(variables.getVarValue("created.flowInstInfo.flowInstId"));

        NodeInstance startNode = findFirstNodeInstance(flowInstId);
        OptNode submit = new OptNode(JSONObject.of("id", "submitted", "type", "submitFlow", "callParams",
            JSONObject.of("nodeInstId", startNode.getNodeInstId(), "userCode", USER_CODE, "unitCode", UNIT_CODE)));
        assertEquals(ResponseData.RESULT_OK, submitFlowOperation.runOpt(model, submit, context).getCode());
        List<?> nextNodeInstIds = assertInstanceOf(List.class, model.getDataSet("submitted"));
        assertEquals(1, nextNodeInstIds.size());
        String nextNodeInstId = assertInstanceOf(String.class, nextNodeInstIds.get(0));
        NodeInstance nextNode = nodeInstanceDao.getObjectById(nextNodeInstId);
        assertEquals(NODE_C_ID, nextNode.getNodeId());
        assertNotNull(nextNode.getLastUpdateTime());
        assertEquals(nextNodeInstId, variables.getVarValue("submitted[0]"));
        assertEquals(Collections.singletonList(null), variables.getVarValue("submitted.nextNodeInstIds"));

        for (String viewType : List.of("nodeList", "lastUpdateNode")) {
            OptNode view = new OptNode(JSONObject.of("id", viewType, "type", "viewFlow", "callParams",
                JSONObject.of("flowInstId", flowInstId, "viewType", viewType, "timeSpan", "30m")));
            assertEquals(ResponseData.RESULT_OK, viewFlowOperation.runOpt(model, view, context).getCode());
            List<?> nodes = assertInstanceOf(List.class, model.getDataSet(viewType));
            assertFalse(nodes.isEmpty());
            assertTrue(nodes.stream().allMatch(NodeInstance.class::isInstance));
            assertTrue(nodes.stream().map(NodeInstance.class::cast)
                .anyMatch(node -> nextNodeInstId.equals(node.getNodeInstId())),
                () -> viewType + " dataset=" + JSONObject.toJSONString(nodes)
                    + "; raw join=" + nodeInstanceDao.listNodeInstWithNodeInfo(flowInstId, null));
            assertEquals(((NodeInstance) nodes.get(0)).getNodeInstId(),
                variables.getVarValue(viewType + "[0].nodeInstId"));
            assertEquals(Collections.nCopies(nodes.size(), null), variables.getVarValue(viewType + ".nodeInstances"));
        }

        OptNode graphView = new OptNode(JSONObject.of("id", "graph", "type", "viewFlow", "callParams",
            JSONObject.of("flowInstId", flowInstId, "viewType", "flowGraph")));
        assertEquals(ResponseData.RESULT_OK, viewFlowOperation.runOpt(model, graphView, context).getCode());
        JSONObject graph = assertInstanceOf(JSONObject.class, model.getDataSet("graph"));
        assertInstanceOf(JSONObject.class, graph.get("flow"));
        List<?> graphNodes = assertInstanceOf(List.class, graph.get("nodes"));
        assertTrue(graphNodes.stream().map(NodeInstance.class::cast)
            .anyMatch(node -> nextNodeInstId.equals(node.getNodeInstId())),
            () -> "The graph must contain the actual created business node: " + graph);
        assertSame(graph.get("flow"), variables.getVarValue("graph.flow"));
        assertSame(graph.get("nodes"), variables.getVarValue("graph.nodes"));
        assertNull(variables.getVarValue("graph.flowInstInfo"));
    }

    /**
     * 正常流转第一步：submitOpt 开始节点 A → 流转到业务节点 C。
     * 断言 A 节点实例状态变为完成（C），C 节点实例被创建且状态为正常（N）。
     */
    @Test
    void submitOpt_startNode_advancesToBusinessNodeAndCreatesIt() {
        seedFlowDefine();
        FlowInstance instance = createInstanceAndGet();
        NodeInstance nodeA = findFirstNodeInstance(instance.getFlowInstId());
        assertNotNull(nodeA, "createInstance 应创建首节点实例 A");
        assertEquals(NODE_A_ID, nodeA.getNodeId(), "首节点应为 A");
        assertEquals(NodeInstance.NODE_STATE_NORMAL, nodeA.getNodeState(),
            "新建首节点状态应为 N");

        // 提交 A
        SubmitOptOptions opt = buildSubmitOptions(nodeA.getNodeInstId());
        List<String> nextNodeInsts = flowExecutionService.submitOpt(opt, buildContext());

        // 断言返回下一节点（C）实例ID列表
        assertNotNull(nextNodeInsts);
        assertFalse(nextNodeInsts.isEmpty(), "submitOpt(A) 应返回下一节点实例ID");

        // A 节点应已完成
        NodeInstance nodeAAfter = nodeInstanceDao.getObjectById(nodeA.getNodeInstId());
        assertEquals(NodeInstance.NODE_STATE_COMPLETE, nodeAAfter.getNodeState(),
            "提交后 A 节点状态应为 C");
        assertEquals(USER_CODE, nodeAAfter.getLastUpdator(),
            "A 节点 lastUpdator 应为提交人");

        // C 节点实例应已创建且状态为 N
        List<NodeInstance> allNodeInsts = nodeInstanceDao.listObjectsByProperties(
            Collections.singletonMap("flowInstId", instance.getFlowInstId()));
        NodeInstance nodeC = null;
        for (NodeInstance ni : allNodeInsts) {
            if (NODE_C_ID.equals(ni.getNodeId())) {
                nodeC = ni;
            }
        }
        assertNotNull(nodeC, "submitOpt(A) 后应创建 C 节点实例");
        assertEquals(NodeInstance.NODE_STATE_NORMAL, nodeC.getNodeState(),
            "新建的 C 节点状态应为 N");
        // DYNAMIC 节点的 taskAssigned 应为 DYNAMIC
        assertEquals(NodeInstance.TASK_ASSIGN_TYPE_DYNAMIC, nodeC.getTaskAssigned(),
            "DYNAMIC 业务节点的 taskAssigned 应为 D");

        // 返回的下一节点实例ID应指向新创建的 C 节点实例
        assertTrue(nextNodeInsts.contains(nodeC.getNodeInstId()),
            "submitOpt(A) 返回的节点实例ID应包含新创建的 C 节点实例ID");

        // 流程实例仍应为运行中（N）
        FlowInstance flowInstAfter = flowInstanceDao.getObjectById(instance.getFlowInstId());
        assertEquals(FlowInstance.FLOW_STATE_NORMAL, flowInstAfter.getInstState(),
            "提交 A 后流程实例状态应仍为 N");
    }

    /**
     * 正常流转完整路径：submitOpt(A) → submitOpt(C) → 流程结束（F）。
     * 断言 submitOpt(C) 返回 ["0"]（流程结束信号），flowInst.instState=C，
     * A/C/F 三个节点实例均为完成状态。
     */
    @Test
    void submitOpt_businessNode_completesFlowToEnd() {
        seedFlowDefine();
        FlowInstance instance = createInstanceAndGet();
        NodeInstance nodeA = findFirstNodeInstance(instance.getFlowInstId());

        // step1：提交 A
        List<String> afterA = flowExecutionService.submitOpt(buildSubmitOptions(nodeA.getNodeInstId()), buildContext());
        assertFalse(afterA.isEmpty(), "submitOpt(A) 应返回下一节点实例ID");
        String nodeCInstId = afterA.iterator().next();

        // step2：岗位成员提交 C 后，流转到 F 触发 endFlowInstance。
        SubmitOptOptions submitC = buildSubmitOptions(nodeCInstId);
        List<String> afterC = flowExecutionService.submitOpt(submitC, buildContext());

        // 断言返回 ["0"]：submitToNextNode 对 END 节点返回 CollectionsOpt.createList("0")
        assertNotNull(afterC);
        assertEquals(1, afterC.size(), "submitOpt(C) 路由到结束节点应仅返回一个标识");
        assertEquals("0", afterC.get(0), "submitOpt(C) 应返回 \"0\" 表示流程结束");

        // 流程实例状态应为完成（C）
        FlowInstance flowInstAfter = flowInstanceDao.getObjectById(instance.getFlowInstId());
        assertEquals(FlowInstance.FLOW_STATE_COMPLETE, flowInstAfter.getInstState(),
            "提交 C 到结束节点后流程实例状态应为 C");

        // 所有节点实例应均为完成状态
        List<NodeInstance> allNodeInsts = nodeInstanceDao.listObjectsByProperties(
            Collections.singletonMap("flowInstId", instance.getFlowInstId()));
        assertFalse(allNodeInsts.isEmpty());
        boolean hasA = false, hasC = false, hasF = false;
        for (NodeInstance ni : allNodeInsts) {
            assertEquals(NodeInstance.NODE_STATE_COMPLETE, ni.getNodeState(),
                "流程完成后所有节点实例状态应为 C：" + ni.getNodeId());
            if (NODE_A_ID.equals(ni.getNodeId())) hasA = true;
            if (NODE_C_ID.equals(ni.getNodeId())) hasC = true;
            if (NODE_F_ID.equals(ni.getNodeId())) hasF = true;
        }
        assertTrue(hasA, "应存在 A 节点实例");
        assertTrue(hasC, "应存在 C 节点实例");
        assertTrue(hasF, "应存在 F（结束）节点实例——由 endFlowInstance 创建");
    }

    /**
     * <b>不变式 3</b>：流程已完成（instState=C/F）后 submitOpt 必须被拒绝。
     *
     * <p>构造方式：createInstance 后手动将 flowInst.instState 改为 C（模拟已完成流程），
     * 此时首节点 A 仍是 N，但流程层面已结束。submitOptInside 第 1270 行的
     * {@code !flowInst.checkIsInRunning()} 应首先命中并抛 IncorrectNodeState。</p>
     */
    @Test
    void submitOpt_onCompletedFlow_throwsIncorrectNodeState_invariant3() {
        seedFlowDefine();
        FlowInstance instance = createInstanceAndGet();
        NodeInstance nodeA = findFirstNodeInstance(instance.getFlowInstId());

        // 手动将流程置为完成状态（C），模拟一个已结束的流程；
        // 节点 A 仍为 N，从而隔离出"流程级"不变式
        instance.setInstState(FlowInstance.FLOW_STATE_COMPLETE);
        flowInstanceDao.updateObject(instance);

        SubmitOptOptions opt = buildSubmitOptions(nodeA.getNodeInstId());
        ObjectException ex = assertThrows(ObjectException.class,
            () -> flowExecutionService.submitOpt(opt, buildContext()),
            "已完成流程上 submitOpt 应抛 ObjectException");
        assertEquals(WorkflowException.IncorrectNodeState, ex.getExceptionCode(),
            "不变式 3：错误码应为 IncorrectNodeState(654)，实际=" + ex.getExceptionCode());

        // 同样验证 F（强制结束）状态
        instance.setInstState(FlowInstance.FLOW_STATE_FORCE);
        flowInstanceDao.updateObject(instance);
        ObjectException exF = assertThrows(ObjectException.class,
            () -> flowExecutionService.submitOpt(opt, buildContext()),
            "强制结束(F)状态的流程上 submitOpt 应抛 ObjectException");
        assertEquals(WorkflowException.IncorrectNodeState, exF.getExceptionCode(),
            "不变式 3（F 态）：错误码应为 IncorrectNodeState(654)");
    }

    /**
     * <b>不变式 4</b>：同一节点重复 submitOpt 必须被拒绝。
     *
     * <p>构造方式：submitOpt(A) 后 A 节点状态变为 C（完成），但流程实例仍为 N（因为 C 已激活）。
     * 再次 submitOpt(A) 时，submitOptInside 第 1270 行的
     * {@code !nodeInst.checkIsInRunning()} 应命中（nodeState=C 不在 N/W/T 中）并抛异常，
     * 从而隔离出"节点级"不变式。</p>
     */
    @Test
    void submitOpt_onCompletedNode_throwsIncorrectNodeState_invariant4() {
        seedFlowDefine();
        FlowInstance instance = createInstanceAndGet();
        NodeInstance nodeA = findFirstNodeInstance(instance.getFlowInstId());

        // 第一次提交 A —— 正常通过
        List<String> afterA = flowExecutionService.submitOpt(buildSubmitOptions(nodeA.getNodeInstId()), buildContext());
        assertFalse(afterA.isEmpty(), "首次 submitOpt(A) 应成功并返回下一节点实例ID");

        // 此时 A 节点状态应为 C，但流程仍为 N
        NodeInstance nodeAAfter = nodeInstanceDao.getObjectById(nodeA.getNodeInstId());
        assertEquals(NodeInstance.NODE_STATE_COMPLETE, nodeAAfter.getNodeState(),
            "首次提交后 A 节点应为 C");
        FlowInstance flowInstAfter = flowInstanceDao.getObjectById(instance.getFlowInstId());
        assertEquals(FlowInstance.FLOW_STATE_NORMAL, flowInstAfter.getInstState(),
            "流程实例仍应为 N（C 节点已激活）");

        // 重复 submitOpt(A) —— 必须被拒绝
        SubmitOptOptions dupOpt = buildSubmitOptions(nodeA.getNodeInstId());
        ObjectException ex = assertThrows(ObjectException.class,
            () -> flowExecutionService.submitOpt(dupOpt, buildContext()),
            "对已完成节点重复 submitOpt 应抛 ObjectException");
        assertEquals(WorkflowException.IncorrectNodeState, ex.getExceptionCode(),
            "不变式 4：错误码应为 IncorrectNodeState(654)，实际=" + ex.getExceptionCode());
    }

    @Test
    void dynamicStationRejectsOtherUnitAndWrongStationWithoutConsumingTheTask() {
        seedFlowDefine();
        String otherUnit = "other-submit-unit";
        seedStation(TOP_UNIT, otherUnit, "TEST_ROLE", "other-unit-user");
        seedStation(TOP_UNIT, UNIT_CODE, "OTHER", "wrong-station-user");
        FlowInstance instance = createInstanceAndGet();
        SubmitOptOptions first = buildSubmitOptions(findFirstNodeInstance(instance.getFlowInstId()).getNodeInstId());
        first.setNodeUnits(Map.of(NODE_C_ID, UNIT_CODE));
        String taskId = flowExecutionService.submitOpt(first, buildContext()).get(0);
        for (String actor : List.of("other-unit-user", "wrong-station-user")) {
            SubmitOptOptions attempt = buildSubmitOptions(taskId);
            attempt.setUserCode(actor);
            attempt.setUnitCode("other-unit-user".equals(actor) ? otherUnit : UNIT_CODE);
            ObjectException error = assertThrows(ObjectException.class,
                () -> flowExecutionService.submitOpt(attempt, buildContext(actor)));
            assertEquals(WorkflowException.WithoutPermission, error.getExceptionCode());
            NodeInstance pending = nodeInstanceDao.getObjectById(taskId);
            assertEquals(NodeInstance.NODE_STATE_NORMAL, pending.getNodeState());
            assertNull(pending.getUserCode());
            assertEquals(FlowInstance.FLOW_STATE_NORMAL, flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
        }
        assertEquals(List.of("0"), flowExecutionService.submitOpt(buildSubmitOptions(taskId), buildContext()));
        assertEquals(USER_CODE, nodeInstanceDao.getObjectById(taskId).getUserCode());
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void namedStationTaskHonorsOnlyTheCurrentOwnersActiveDelegation(boolean locked) {
        seedFlowDefine();
        String delegate = "station-delegate";
        FlowInstance instance = createInstanceAndGet();
        String firstId = findFirstNodeInstance(instance.getFlowInstId()).getNodeInstId();
        SubmitOptOptions first = buildSubmitOptions(firstId);
        first.setNodeUnits(Map.of(NODE_C_ID, UNIT_CODE));
        String taskId = flowExecutionService.submitOpt(first, buildContext()).get(0);
        RoleRelegate delegation = new RoleRelegate();
        delegation.setRelegateId("station-test-delegation");
        delegation.setTopUnit(TOP_UNIT);
        delegation.setGrantor(USER_CODE);
        delegation.setGrantee(delegate);
        delegation.setUnitCode(UNIT_CODE);
        delegation.setRoleType("GW");
        delegation.setRoleCode("TEST_ROLE");
        delegation.setRelegateTime(new Date(1));
        delegation.setRelegateStatus("T");
        roleRelegateDao.mergeObject(delegation);
        SubmitOptOptions attempt = buildSubmitOptions(taskId);
        attempt.setUserCode(delegate);
        assertDelegationRefused(attempt, delegate); // No owner in the as-yet unclaimed dynamic task.
        if (locked) {
            flowNodeMaintenanceService.lockNodeTask(taskId, USER_CODE);
        } else {
            NodeInstance task = nodeInstanceDao.getObjectById(taskId);
            task.setUserCode("former-station-member");
            nodeInstanceDao.updateObject(task);
            delegation.setGrantor(task.getUserCode());
            roleRelegateDao.updateObject(delegation);
            assertDelegationRefused(attempt, delegate); // An owner without the station cannot delegate it.
            task.setUserCode(USER_CODE);
            nodeInstanceDao.updateObject(task);
            delegation.setGrantor(USER_CODE);
        }
        delegation.setExpireTime(new Date(2));
        roleRelegateDao.updateObject(delegation);
        assertDelegationRefused(attempt, delegate);
        delegation.setExpireTime(new Date(System.currentTimeMillis() + 60_000L));
        roleRelegateDao.updateObject(delegation);
        assertEquals(List.of("0"), flowExecutionService.submitOpt(attempt, buildContext(delegate)));
        NodeInstance completed = nodeInstanceDao.getObjectById(taskId);
        assertEquals(USER_CODE, completed.getUserCode());
        assertEquals(delegate, completed.getLastUpdator());
    }

    private void assertDelegationRefused(SubmitOptOptions attempt, String delegate) {
        ObjectException error = assertThrows(ObjectException.class,
            () -> flowExecutionService.submitOpt(attempt, buildContext(delegate)));
        assertEquals(WorkflowException.WithoutPermission, error.getExceptionCode());
        assertEquals(NodeInstance.NODE_STATE_NORMAL, nodeInstanceDao.getObjectById(attempt.getNodeInstId()).getNodeState());
    }

    @Test
    void nativeRoleCandidatesBindBjXzAndGwAndTheirHandlersCompleteTheFlow() {
        seedFlowDefine();
        String bjUser = "test-submit-bj";
        String xzUser = "test-submit-xz";
        String gwUser = "test-submit-gw";
        UnitInfo unit = new UnitInfo();
        unit.setUnitCode(UNIT_CODE);
        unit.setTopUnit(TOP_UNIT);
        unit.setUnitName("Native assignment unit");
        unit.setUnitStatus("T");
        unitInfoDao.mergeObject(unit);
        for (String userCode : List.of(bjUser, xzUser, gwUser)) {
            UserInfo user = new UserInfo();
            user.setUserCode(userCode);
            user.setUserName(userCode);
            user.setLoginName(userCode);
            user.setUserType("P");
            user.setUserStatus("T");
            userInfoDao.mergeObject(user);
            UserUnit appointment = new UserUnit();
            appointment.setUserUnitId(userCode);
            appointment.setUserCode(userCode);
            appointment.setUnitCode(UNIT_CODE);
            appointment.setTopUnit(TOP_UNIT);
            appointment.setRelType("T");
            appointment.setUserRank(xzUser.equals(userCode) ? "TEST_XZ" : "OTHER");
            appointment.setUserStation(gwUser.equals(userCode) ? "TEST_GW" : "OTHER");
            userUnitDao.mergeObject(appointment);
        }
        CodeRepositoryCache.evictCache("UserInfo", TOP_UNIT);
        CodeRepositoryCache.evictCache("UnitInfo", TOP_UNIT);
        CodeRepositoryCache.evictCache("UserUnit", TOP_UNIT);

        NodeInfo bj = nodeInfoDao.getObjectById(NODE_C_ID);
        bj.setRoleType("BJ");
        bj.setRoleCode("reviewer");
        bj.setOptType(NodeInfo.OPT_RUN_TYPE_NORMAL);
        nodeInfoDao.updateObject(bj);
        NodeInfo xz = assignmentNode("node-submit-xz", "XZ", "TEST_XZ");
        NodeInfo gw = assignmentNode("node-submit-gw", "GW", "TEST_GW");
        FlowTransition afterBj = flowTransitionDao.getObjectById("trans-submit-c-f-00002");
        afterBj.setEndNodeId(xz.getNodeId());
        flowTransitionDao.updateObject(afterBj);
        saveTransition("trans-submit-xz-gw", xz.getNodeId(), gw.getNodeId());
        saveTransition("trans-submit-gw-end", gw.getNodeId(), NODE_F_ID);

        Map<String, String> nodeUnits = Map.of(NODE_C_ID, UNIT_CODE,
            xz.getNodeId(), UNIT_CODE, gw.getNodeId(), UNIT_CODE);
        CreateFlowOptions create = CreateFlowOptions.create().flow(FLOW_CODE).version(FLOW_VERSION);
        create.setUserCode(USER_CODE);
        create.setUnitCode(UNIT_CODE);
        create.setFlowOptId("native-roles-biz");
        create.setFlowRoleUsers(Map.of("applicant", List.of(USER_CODE), "reviewer", List.of(bjUser)));
        create.setNodeUnits(nodeUnits);
        FlowInstance instance = flowExecutionService.createInstance(create, buildContext());
        assertTrue(flowWorkTeamDao.listObjectsByProperties(Map.of("flowInstId", instance.getFlowInstId()))
            .stream().anyMatch(row -> "reviewer".equals(row.getRoleCode()) && bjUser.equals(row.getUserCode())));
        String current = findFirstNodeInstance(instance.getFlowInstId()).getNodeInstId();
        String actor = USER_CODE;
        for (String expected : List.of(bjUser, xzUser, gwUser)) {
            SubmitOptOptions submit = buildSubmitOptions(current);
            submit.setUserCode(actor);
            submit.setNodeUnits(nodeUnits);
            current = flowExecutionService.submitOpt(submit, buildContext(actor)).get(0);
            NodeInstance assigned = nodeInstanceDao.getObjectById(current);
            assertEquals(expected, assigned.getUserCode(), "The native candidate must become the actual handler");
            assertEquals(UNIT_CODE, assigned.getUnitCode());
            assertEquals(NodeInstance.TASK_ASSIGN_TYPE_STATIC, assigned.getTaskAssigned());
            SubmitOptOptions wrong = buildSubmitOptions(current);
            ObjectException denied = assertThrows(ObjectException.class,
                () -> flowExecutionService.submitOpt(wrong, buildContext()));
            assertEquals(WorkflowException.WithoutPermission, denied.getExceptionCode());
            assertEquals(NodeInstance.NODE_STATE_NORMAL, nodeInstanceDao.getObjectById(current).getNodeState());
            actor = expected;
        }
        // GW uses the existing dynamic-claim policy. This test proves candidate binding and
        // the selected user's completion; it does not invent an additional GW authorization rule.
        SubmitOptOptions finish = buildSubmitOptions(current);
        finish.setUserCode(gwUser);
        assertEquals(List.of("0"), flowExecutionService.submitOpt(finish, buildContext(gwUser)));
        assertEquals(FlowInstance.FLOW_STATE_COMPLETE,
            flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
    }

    @Test
    void createAndSubmitReuseTheSameNativeTodoSyncGraph() throws Exception {
        seedFlowDefine();
        FlowInstance instance = createInstanceAndGet();
        String tableName = "native_todo_sync";
        DataService service = new DataService();
        service.setServiceId(UUID.randomUUID().toString().replace("-", ""));
        service.setServiceName(service.getServiceId());
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl("jdbc:h2:mem:" + service.getServiceId()
            + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        service.setUsername("sa");
        service.setPassword("");
        service.setExtProps(JSONObject.of("minIdle", 0, "maxActive", 2));
        SingleConnectionDataSource database = new SingleConnectionDataSource(service.getServiceUrl(), "sa", "", true);
        JdbcTemplate jdbc = new JdbcTemplate(database);
        try {
            jdbc.execute("create table " + tableName + " (NODE_INST_ID varchar(32) primary key,"
                + " FLOW_INST_ID varchar(32), NODE_NAME varchar(200), USER_CODE varchar(32), UNIT_CODE varchar(32),"
                + " ROLE_TYPE varchar(10), ROLE_CODE varchar(100), TASK_ASSIGNED varchar(1), GRANTOR varchar(32),"
                + " NODE_STATE varchar(1), CREATE_TIME timestamp, DEADLINE_TIME timestamp, TIMER_STATUS varchar(1),"
                + " OPT_PARAMS varchar(4096), SYNC_BATCH varchar(64), BUSINESS_NOTE varchar(200))");
            BizOptFlowImpl engine = todoSyncEngine(service, tableName);
            // Reuse the actual R01 graph; only resolve its environment/input placeholders once.
            String body = Files.readString(Path.of("../locode-platform-core/src/test/resources/workflow/business-integration/flows/todo-sync-demo.json"));
            JSONObject graph = JSON.parseObject(body.replace("{{todoTableId}}", tableName)
                .replace("{{todoTable}}", tableName).replace("{{todoServiceId}}", service.getServiceId())
                .replace("{{flowInstId}}", instance.getFlowInstId()).replace("{{syncBatch}}", "same-sync"));
            OptApiInfo api = new OptApiInfo();
            api.setOptApiId("native-shared-todo-sync");
            api.setTopUnit(TOP_UNIT);
            api.setApplicationId(APPLICATION_ID);
            api.setModuleId(MODULE_ID);
            api.setDataOptDescJson(graph);
            String firstId = findFirstNodeInstance(instance.getFlowInstId()).getNodeInstId();
            runTodoSync(engine, api);
            assertEquals("N", jdbc.queryForObject("select NODE_STATE from " + tableName + " where NODE_INST_ID=?", String.class, firstId));
            jdbc.update("update " + tableName + " set BUSINESS_NOTE='keep business extension' where NODE_INST_ID=?", firstId);
            String nextId = flowExecutionService.submitOpt(buildSubmitOptions(firstId), buildContext()).get(0);
            runTodoSync(engine, api);
            assertEquals("C", jdbc.queryForObject("select NODE_STATE from " + tableName + " where NODE_INST_ID=?", String.class, firstId));
            assertEquals("审批", jdbc.queryForObject("select NODE_NAME from " + tableName + " where NODE_INST_ID=?", String.class, nextId));
            assertEquals("N", jdbc.queryForObject("select NODE_STATE from " + tableName + " where NODE_INST_ID=?", String.class, nextId));
            assertEquals("keep business extension", jdbc.queryForObject("select BUSINESS_NOTE from " + tableName + " where NODE_INST_ID=?", String.class, firstId));
            assertEquals(List.of("0"), flowExecutionService.submitOpt(buildSubmitOptions(nextId), buildContext()));
            runTodoSync(engine, api);
            assertEquals(0, jdbc.queryForObject("select count(*) from " + tableName + " where NODE_STATE in ('N','W','T','P','S')", Integer.class));
            assertEquals(nodeInstanceDao.listObjectsByProperties(Map.of("flowInstId", instance.getFlowInstId())).size(),
                jdbc.queryForObject("select count(*) from " + tableName, Integer.class));
        } finally {
            AbstractDBConnectPools.delDataSource(service);
            jdbc.execute("shutdown");
            database.destroy();
        }
    }

    private BizOptFlowImpl todoSyncEngine(DataService service, String tableName) {
        ResourceBundleMessageSource messages = new ResourceBundleMessageSource();
        messages.setBasename("i18n/dde");
        messages.setDefaultEncoding("UTF-8");
        BizOptFlowImpl engine = new BizOptFlowImpl();
        ReflectionTestUtils.setField(engine, "messageSource", messages);
        engine.init();
        engine.registerOperation("viewFlow", viewFlowOperation);
        DefineDataOperation define = new DefineDataOperation();
        ReflectionTestUtils.setField(define, "messageSource", messages);
        engine.registerOperation("defineData", define);
        MetaDataCache cache = Mockito.mock(MetaDataCache.class);
        MetaTable table = new MetaTable();
        table.setTableId(tableName);
        table.setTableName(tableName);
        table.setTableLabelName(tableName);
        table.setServiceId(service.getServiceId());
        for (String name : List.of("NODE_INST_ID", "FLOW_INST_ID", "NODE_NAME", "USER_CODE", "UNIT_CODE",
            "ROLE_TYPE", "ROLE_CODE", "TASK_ASSIGNED", "GRANTOR", "NODE_STATE", "CREATE_TIME",
            "DEADLINE_TIME", "TIMER_STATUS", "OPT_PARAMS", "SYNC_BATCH")) {
            MetaColumn column = new MetaColumn();
            column.setColumnName(name);
            column.setFieldType(name.endsWith("TIME") ? FieldType.DATETIME : FieldType.STRING);
            column.setPrimaryKey("NODE_INST_ID".equals(name));
            table.addColumn(column);
        }
        Mockito.when(cache.getDataService(service.getServiceId())).thenReturn(service);
        Mockito.when(cache.getTableInfo(tableName)).thenReturn(table);
        Mockito.when(cache.getTableInfoAll(tableName)).thenReturn(table);
        Mockito.when(cache.getTableInfoWithRelations(tableName)).thenReturn(table);
        Mockito.when(cache.getTableInfoWithParents(tableName)).thenReturn(table);
        WriteSqlOperation write = new WriteSqlOperation();
        ReflectionTestUtils.setField(write, "metaDataCache", cache);
        ReflectionTestUtils.setField(write, "messageSource", messages);
        engine.registerOperation("sqlWrite", write);
        RunSqlOperation run = new RunSqlOperation();
        ReflectionTestUtils.setField(run, "metaDataCache", cache);
        ReflectionTestUtils.setField(run, "messageSource", messages);
        engine.registerOperation("sqlRun", run);
        return engine;
    }

    private void runTodoSync(BizOptFlowImpl engine, OptApiInfo api) throws Exception {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setOptApiInfo(api);
        var result = engine.run(api, context);
        assertFalse(result.hasErrors(), () -> JSON.toJSONString(result));
    }

    private NodeInfo assignmentNode(String id, String roleType, String roleCode) {
        NodeInfo node = new NodeInfo();
        node.setNodeId(id);
        node.setNodeCode(id);
        node.setNodeName(roleType + " assignment");
        node.setFlowCode(FLOW_CODE);
        node.setFlowVersion(FLOW_VERSION);
        node.setNodeType(NodeInfo.NODE_TYPE_OPT);
        node.setOptType(NodeInfo.OPT_RUN_TYPE_NORMAL);
        node.setRoleType(roleType);
        node.setRoleCode(roleCode);
        node.setStageCode("S1");
        node.setApplicationId(APPLICATION_ID);
        node.setModuleId(MODULE_ID);
        nodeInfoDao.saveNewObject(node);
        return node;
    }

    private void saveTransition(String id, String start, String end) {
        FlowTransition transition = new FlowTransition();
        transition.setTransId(id);
        transition.setFlowCode(FLOW_CODE);
        transition.setFlowVersion(FLOW_VERSION);
        transition.setStartNodeId(start);
        transition.setEndNodeId(end);
        flowTransitionDao.saveNewObject(transition);
    }

    // ===================== 辅助方法 =====================

    private WorkflowExecutionContext buildContext() {
        return buildContext(USER_CODE);
    }

    private WorkflowExecutionContext buildContext(String userCode) {
        // submitOptInside 末尾 OperationLogCenter.log 会调用 loginInfo.getLoginIp()，必须非空
        LoginInfo loginInfo = new LoginInfo();
        loginInfo.setUserCode(userCode);
        loginInfo.setLoginSource("WEB");
        loginInfo.setLoginIp("127.0.0.1");

        UserInfo operator = new UserInfo();
        operator.setUserCode(userCode);

        return WorkflowExecutionContext.builder()
            .topUnit(TOP_UNIT)
            .applicationId(APPLICATION_ID)
            .operator(operator)
            .loginInfo(loginInfo)
            .build();
    }

    private SubmitOptOptions buildSubmitOptions(String nodeInstId) {
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(nodeInstId);
        options.setUserCode(USER_CODE);
        options.setUnitCode(UNIT_CODE);
        return options;
    }

    private FlowInstance createInstanceAndGet() {
        CreateFlowOptions options = CreateFlowOptions.create()
            .flow(FLOW_CODE)
            .version(FLOW_VERSION);
        options.setUserCode(USER_CODE);
        options.setUnitCode(UNIT_CODE);
        options.setFlowOptName("集成测试-提交流程");
        options.setFlowOptId("biz-submit-001");

        FlowInstance instance = flowExecutionService.createInstance(options, buildContext());
        assertNotNull(instance, "createInstance 应返回非空 FlowInstance");
        assertEquals(FlowInstance.FLOW_STATE_NORMAL, instance.getInstState(),
            "新建实例状态应为 N");
        return instance;
    }

    private NodeInstance findFirstNodeInstance(String flowInstId) {
        List<NodeInstance> nodeInsts = nodeInstanceDao.listObjectsByProperties(
            Collections.singletonMap("flowInstId", flowInstId));
        assertNotNull(nodeInsts);
        assertFalse(nodeInsts.isEmpty(), "应至少存在一个首节点实例");
        // 首节点为 A（START）
        for (NodeInstance ni : nodeInsts) {
            if (NODE_A_ID.equals(ni.getNodeId())) {
                return ni;
            }
        }
        throw new AssertionError("未找到首节点 A 的实例");
    }

    /**
     * 播种 A(开始) → C(业务) → F(结束) 流程定义。
     *
     * <p>业务节点 C 关键设置：</p>
     * <ul>
     *   <li>optType=DYNAMIC：submitToNextOptNode 不强制解析操作人，避免 NodeUserNotFound</li>
     *   <li>roleType=GW：匹配测试目录中的 TEST_ROLE 任职</li>
     *   <li>noticeType 不设（null）：避免触发 NotificationCenter.sendMessage</li>
     *   <li>stageCode 非空：避免 submitToNextOptNode 的 stage_define 查询 NPE</li>
     * </ul>
     */
    private void seedFlowDefine() {
        FlowStageDefine stage = new FlowStageDefine();
        stage.setModuleId(MODULE_ID);
        stage.setStageCode("S1");
        stage.setStageName("审批阶段");
        flowStageDefineDao.saveNewObject(stage);

        FlowInfo flowInfo = new FlowInfo();
        flowInfo.setFlowCode(FLOW_CODE);
        flowInfo.setFlowVersion(FLOW_VERSION);
        flowInfo.setFlowName("集成测试-提交流程");
        flowInfo.setFlowClass(FlowInfo.FLOW_CLASS_REGULAR);
        flowInfo.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        flowInfo.setTopUnit(TOP_UNIT);
        flowInfo.setApplicationId(APPLICATION_ID);
        flowInfo.setModuleId(MODULE_ID);
        flowInfo.setFirstNodeId(NODE_A_ID);
        flowInfo.setFlowJsonDesc(new JSONObject());
        flowInfoDao.saveNewObject(flowInfo);

        // 节点 A：开始
        NodeInfo nodeA = new NodeInfo();
        nodeA.setNodeId(NODE_A_ID);
        nodeA.setFlowCode(FLOW_CODE);
        nodeA.setFlowVersion(FLOW_VERSION);
        nodeA.setNodeCode("START");
        nodeA.setNodeName("开始");
        nodeA.setNodeType(NodeInfo.NODE_TYPE_START);
        nodeA.setStageCode("S1");
        nodeA.setApplicationId(APPLICATION_ID);
        nodeA.setModuleId(MODULE_ID);
        nodeInfoDao.saveNewObject(nodeA);

        // 节点 C：业务节点
        // optType=DYNAMIC + roleType=GW：由当前岗位成员在提交时承办。
        NodeInfo nodeC = new NodeInfo();
        nodeC.setNodeId(NODE_C_ID);
        nodeC.setFlowCode(FLOW_CODE);
        nodeC.setFlowVersion(FLOW_VERSION);
        nodeC.setNodeCode("APPROVE");
        nodeC.setNodeName("审批");
        nodeC.setNodeType(NodeInfo.NODE_TYPE_OPT);
        nodeC.setOptType(NodeInfo.OPT_RUN_TYPE_DYNAMIC);
        nodeC.setRoleType("GW");
        nodeC.setRoleCode("TEST_ROLE");
        nodeC.setStageCode("S1");
        nodeC.setApplicationId(APPLICATION_ID);
        nodeC.setModuleId(MODULE_ID);
        // noticeType 故意留空：submitToNextOptNode 中 NODE_NOTICE_TYPE_DEFAULT.equals(null) 为 false，
        // 不会触发 notificationCenter.sendMessage
        nodeInfoDao.saveNewObject(nodeC);

        // 节点 F：结束
        NodeInfo nodeF = new NodeInfo();
        nodeF.setNodeId(NODE_F_ID);
        nodeF.setFlowCode(FLOW_CODE);
        nodeF.setFlowVersion(FLOW_VERSION);
        nodeF.setNodeCode("END");
        nodeF.setNodeName("结束");
        nodeF.setNodeType(NodeInfo.NODE_TYPE_END);
        nodeF.setStageCode("S1");
        nodeF.setApplicationId(APPLICATION_ID);
        nodeF.setModuleId(MODULE_ID);
        nodeInfoDao.saveNewObject(nodeF);

        // 流转 1：A → C
        FlowTransition trans1 = new FlowTransition();
        trans1.setTransId("trans-submit-a-c-00001");
        trans1.setFlowCode(FLOW_CODE);
        trans1.setFlowVersion(FLOW_VERSION);
        trans1.setTransName("开始→审批");
        trans1.setStartNodeId(NODE_A_ID);
        trans1.setEndNodeId(NODE_C_ID);
        flowTransitionDao.saveNewObject(trans1);

        // 流转 2：C → F
        FlowTransition trans2 = new FlowTransition();
        trans2.setTransId("trans-submit-c-f-00002");
        trans2.setFlowCode(FLOW_CODE);
        trans2.setFlowVersion(FLOW_VERSION);
        trans2.setTransName("审批→结束");
        trans2.setStartNodeId(NODE_C_ID);
        trans2.setEndNodeId(NODE_F_ID);
        flowTransitionDao.saveNewObject(trans2);
    }
}
