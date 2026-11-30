package net.locode.platform.workflow.integration;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.notification.MessageSender;
import net.locode.platform.framework.notification.NoticeMessage;
import net.locode.platform.framework.notification.NotificationCenter;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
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
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/**
 * A5 通知与催办端到端集成测试（workflow-approve-mode-plan §4.6/§4.7）。
 *
 * <p>覆盖：A5-1 审批结果通知（节点 noticeType=R，收敛时通知发起人+已审批人，
 * 通道与超时预警一致 method=warning；复审整改后不落 FlowWarning——结果通知非预警，
 * 审计归业务操作流水）；A5-2 人工催办
 * （活动待办发 NotificationCenter 提醒 + 落 FlowWarning type=W——催办与超时预警
 * 同一概念同一类型；approve.urge.dailyLimit 按日限次超限抛 666；动态分配节点
 * 无办理人拒绝 654；非活动节点拒绝 654）。</p>
 *
 * <p>拓扑同 SerialApproveIntegrationTest：P(首环节，GW 动态) → C(审批，approve
 * 规则) → F(结束，通过线) / N2(业务，else 线)。通知通道验证方式：注册 recording
 * MessageSender 并设为默认发送类型，捕获逐人 sendMessage 调用。</p>
 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
class ApproveNoticeUrgeIntegrationTest extends WorkflowStationFixture {

    private static final String TOP_UNIT = "test-tenant-notice-001";
    private static final String APPLICATION_ID = "test-app-notice-001";
    private static final String MODULE_ID = "test-module-notice-001";
    private static final String FLOW_CODE = "TEST_FLOW_NOTICE_001";
    private static final Integer FLOW_VERSION = 1;
    private static final String UNIT_CODE = "test-unit-notice-001";

    private static final String NODE_P_ID = "node-notice-p-first-00001";
    private static final String NODE_C_ID = "node-notice-c-approve-002";
    private static final String NODE_F_ID = "node-notice-f-end-000003";
    private static final String NODE_N2_ID = "node-notice-n2-alt-000004";

    @Autowired
    private FlowExecutionService flowExecutionService;
    @Autowired
    private FlowNodeMaintenanceService flowNodeMaintenanceService;
    @Autowired
    private NotificationCenter notificationCenter;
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
    private FlowVariableDao flowVariableDao;
    @Autowired
    private FlowStageDao flowStageDao;
    @Autowired
    private FlowStageDefineDao flowStageDefineDao;
    @Autowired
    private FlowWarningDao flowWarningDao;
    @Autowired
    private net.locode.platform.system.dao.UserInfoDao userInfoDao;

    /** 捕获逐人 sendMessage 调用的 recording sender */
    private final RecordingSender recorder = new RecordingSender();

    @BeforeEach
    void setUp() {
        seedStation(TOP_UNIT, UNIT_CODE, "TEST_ROLE", "creator");
        flowWarningDao.deleteObjectsByProperties(new HashMap<>());
        flowVariableDao.deleteObjectsByProperties(new HashMap<>());
        flowStageDao.deleteObjectsByProperties(new HashMap<>());
        flowStageDefineDao.deleteObjectsByProperties(new HashMap<>());
        flowInstanceDao.deleteObjectsByProperties(new HashMap<>());
        nodeInstanceDao.deleteObjectsByProperties(new HashMap<>());
        flowTransitionDao.deleteObjectsByProperties(new HashMap<>());
        nodeInfoDao.deleteObjectsByProperties(new HashMap<>());
        flowInfoDao.deleteObjectsByProperties(new HashMap<>());
        FlowStageDefine stage = new FlowStageDefine();
        stage.setModuleId(MODULE_ID);
        stage.setStageCode("S1");
        stage.setStageName("Approval notice stage");
        flowStageDefineDao.saveNewObject(stage);
        // 注册 recording sender 并设为默认通道：通知发送是旁路（无 sender 不抛异常），
        // 测试用它验证与超时预警一致的调用形态（逐人 / method=warning / tag）
        notificationCenter.registerMessageSender("test-recording", recorder);
        notificationCenter.setDefaultSendType("test-recording");
        recorder.receivers.clear();
        recorder.messages.clear();
        // 增强批 E-1：审批人存在性校验要求用户库里有审批人
        userInfoDao.deleteObjectsByProperties(new HashMap<>());
        for (String code : new String[]{"u1", "u2", "u3", "creator"}) {
            UserInfo user = new UserInfo();
            user.setUserCode(code);
            user.setUserName("测试用户" + code);
            user.setLoginName(code);
            user.setUserType("P");
            user.setUserStatus("T");
            userInfoDao.saveNewObject(user);
        }
    }

    /** A5-1 通过收敛：noticeType=R 时发起人+已审批人收通知（复审整改：不落预警表） */
    @Test
    void resultNotice_passConverge_notifiesCreatorAndApprovers() {
        seedFlowDefine("L", "approverList", "end", null, "R", null);
        FlowInstance instance = createInstance(Map.of("approverList", "u1"));
        submitNode(firstNodeInstId(instance.getFlowInstId()));
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());

        submitApprover(cFirst.getNodeInstId(), "u1", "agree", "同意", null);

        assertEquals(FlowInstance.FLOW_STATE_COMPLETE,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());

        // 复审整改（2026-08-31）：结果通知不落 FlowWarning——预警表语义是时限预警，
        // 结果通知不是预警且无消费方；审计归业务操作流水表（阶段5）
        List<FlowWarning> warnings = flowWarningDao.listFlowWarningByNodeInst(
                cFirst.getNodeInstId(), PageDesc.createNotPaging());
        assertTrue(warnings.isEmpty(), "结果通知不应落预警表");

        // 通知通道与超时预警一致：逐人 sendMessage、method=warning、tag=节点实例
        assertEquals(2, recorder.messages.size(), "发起人与审批人各一条");
        for (NoticeMessage message : recorder.messages) {
            assertEquals("workflow", message.getModuleId());
            assertEquals("warning", message.getOptMethod());
            assertEquals(cFirst.getNodeInstId(), message.getOptTag());
            assertTrue(message.getMsgSubject().contains("审批通过"));
            assertTrue(message.getMsgContent().contains("通过"));
        }
        assertTrue(recorder.receivers.contains("creator"));
        assertTrue(recorder.receivers.contains("u1"));
    }

    /** A5-1 否决收敛（end）：同样通知，文案含"否决" */
    @Test
    void resultNotice_rejectConverge_notifiesToo() {
        seedFlowDefine("L", "approverList", "end", null, "R", null);
        FlowInstance instance = createInstance(Map.of("approverList", "u1"));
        submitNode(firstNodeInstId(instance.getFlowInstId()));
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());

        submitApprover(cFirst.getNodeInstId(), "u1", "reject", "否决", null);

        assertEquals(FlowInstance.FLOW_STATE_FORCE,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
        List<FlowWarning> warnings = flowWarningDao.listFlowWarningByNodeInst(
                cFirst.getNodeInstId(), PageDesc.createNotPaging());
        assertTrue(warnings.isEmpty(), "否决通知同样不落预警表");
        assertEquals(2, recorder.messages.size());
        assertTrue(recorder.messages.get(0).getMsgSubject().contains("否决"));
        assertTrue(recorder.messages.get(0).getMsgContent().contains("否决"));
    }

    /** A5-1 未配 noticeType=R：收敛不通知、不落 A 记录（旁路可关） */
    @Test
    void resultNotice_notConfigured_silent() {
        seedFlowDefine("L", "approverList", "end", null, null, null);
        FlowInstance instance = createInstance(Map.of("approverList", "u1"));
        submitNode(firstNodeInstId(instance.getFlowInstId()));
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());

        submitApprover(cFirst.getNodeInstId(), "u1", "agree", "同意", null);

        assertEquals(FlowInstance.FLOW_STATE_COMPLETE,
                flowInstanceDao.getObjectById(instance.getFlowInstId()).getInstState());
        assertTrue(flowWarningDao.listFlowWarningByNodeInst(cFirst.getNodeInstId(), PageDesc.createNotPaging()).isEmpty(),
                "未配 R 不应落审批结果通知记录");
        assertTrue(recorder.messages.isEmpty(), "未配 R 不应发通知");
    }

    /** A5-2 催办成功：活动待办发提醒、落 type=W（与超时预警同概念），未配 dailyLimit 不限次 */
    @Test
    void urge_activeTask_sendsAndLandsWarningRecord() {
        seedFlowDefine("L", "approverList", "end", null, null, null);
        FlowInstance instance = createInstance(Map.of("approverList", "u1"));
        submitNode(firstNodeInstId(instance.getFlowInstId()));
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());

        // 发起人催办 2 次：未配 dailyLimit 均成功
        flowNodeMaintenanceService.urgeNodeTask(cFirst.getNodeInstId(), userInfo("creator"));
        flowNodeMaintenanceService.urgeNodeTask(cFirst.getNodeInstId(), userInfo("creator"));

        List<FlowWarning> warnings = flowWarningDao.listFlowWarningByNodeInst(
                cFirst.getNodeInstId(), PageDesc.createNotPaging());
        assertEquals(2, warnings.size(), "催办 2 次应落 2 条 W 记录");
        for (FlowWarning warning : warnings) {
            assertEquals("W", warning.getWarningType(), "催办与超时预警同一类型 W");
            assertEquals("N", warning.getObjType());
            assertEquals("u1", warning.getSendUsers(), "催办接收人为当前办理人");
            assertTrue(warning.getWarningMsg().contains("催办人：creator"), "文案区分触发来源");
        }
        // 通道与超时预警一致：sendMessage 逐人、method=warning、tag=节点实例
        assertEquals(2, recorder.messages.size());
        for (NoticeMessage message : recorder.messages) {
            assertEquals("warning", message.getOptMethod());
            assertEquals(cFirst.getNodeInstId(), message.getOptTag());
            assertTrue(message.getMsgContent().contains("被催办"));
        }
        assertTrue(recorder.receivers.contains("u1"));
    }

    /** A5-2 按日限次：dailyLimit=2 → 第 3 次抛 666，落表仍 2 条 */
    @Test
    void urge_dailyLimitExceeded_thirdCallRejected() {
        seedFlowDefine("L", "approverList", "end", null, null, 2);
        FlowInstance instance = createInstance(Map.of("approverList", "u1"));
        submitNode(firstNodeInstId(instance.getFlowInstId()));
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());

        flowNodeMaintenanceService.urgeNodeTask(cFirst.getNodeInstId(), userInfo("creator"));
        flowNodeMaintenanceService.urgeNodeTask(cFirst.getNodeInstId(), userInfo("creator"));
        com.centit.support.common.ObjectException thrown = assertThrows(
                com.centit.support.common.ObjectException.class,
                () -> flowNodeMaintenanceService.urgeNodeTask(cFirst.getNodeInstId(), userInfo("creator")));
        assertEquals(WorkflowException.UrgeDailyLimitExceed, thrown.getExceptionCode());

        assertEquals(2, flowWarningDao.listFlowWarningByNodeInst(cFirst.getNodeInstId(), PageDesc.createNotPaging()).size(),
                "超限的第 3 次不应再落记录");
        assertEquals(2, recorder.messages.size(), "超限的第 3 次不应再发通知");
    }

    /** A5-2 动态分配节点：待办未落具体人（userCode 空），催办直接拒绝 654 */
    @Test
    void urge_dynamicNodeWithoutHandler_rejected() {
        seedFlowDefine("L", "approverList", "end", null, null, null);
        FlowInstance instance = createInstance(Map.of("approverList", "u1"));

        // 创建后首环节 P 尚未提交：GW 动态未认领，userCode 为空
        NodeInstance pInst = nodeInstanceDao.getObjectById(firstNodeInstId(instance.getFlowInstId()));
        assertTrue(pInst.checkIsNotCompleted());
        com.centit.support.common.ObjectException thrown = assertThrows(
                com.centit.support.common.ObjectException.class,
                () -> flowNodeMaintenanceService.urgeNodeTask(pInst.getNodeInstId(), userInfo("creator")));
        assertEquals(WorkflowException.IncorrectNodeState, thrown.getExceptionCode());
        assertTrue(thrown.getMessage().contains("动态分配"));
        assertTrue(flowWarningDao.listFlowWarningByNodeInst(pInst.getNodeInstId(), PageDesc.createNotPaging()).isEmpty());
    }

    /** A5-2 非活动节点：已办结的审批实例不可催办（654） */
    @Test
    void urge_completedNode_rejected() {
        seedFlowDefine("L", "approverList", "end", null, null, null);
        FlowInstance instance = createInstance(Map.of("approverList", "u1"));
        submitNode(firstNodeInstId(instance.getFlowInstId()));
        NodeInstance cFirst = approveNodeInst(instance.getFlowInstId());
        submitApprover(cFirst.getNodeInstId(), "u1", "agree", "同意", null);

        com.centit.support.common.ObjectException thrown = assertThrows(
                com.centit.support.common.ObjectException.class,
                () -> flowNodeMaintenanceService.urgeNodeTask(cFirst.getNodeInstId(), userInfo("creator")));
        assertEquals(WorkflowException.IncorrectNodeState, thrown.getExceptionCode());
    }

    // ===================== 辅助方法 =====================

    private static UserInfo userInfo(String userCode) {
        UserInfo user = new UserInfo();
        user.setUserCode(userCode);
        return user;
    }

    private static class RecordingSender implements MessageSender {
        final List<String> receivers = new ArrayList<>();
        final List<NoticeMessage> messages = new ArrayList<>();

        @Override
        public ResponseData sendMessage(String sender, String receiver, NoticeMessage message) {
            receivers.add(receiver);
            messages.add(message);
            return ResponseData.makeSuccessResponse();
        }
    }

    private WorkflowExecutionContext buildContext() {
        LoginInfo loginInfo = new LoginInfo();
        loginInfo.setUserCode("approver");
        loginInfo.setLoginSource("WEB");
        loginInfo.setLoginIp("127.0.0.1");
        UserInfo operator = new UserInfo();
        operator.setUserCode("approver");
        return WorkflowExecutionContext.builder()
                .topUnit(TOP_UNIT)
                .applicationId(APPLICATION_ID)
                .operator(operator)
                .loginInfo(loginInfo)
                .build();
    }

    private FlowInstance createInstance(Map<String, Object> variables) {
        CreateFlowOptions options = CreateFlowOptions.create().flow(FLOW_CODE).version(FLOW_VERSION);
        options.setUserCode("creator");
        options.setUnitCode(UNIT_CODE);
        options.setFlowOptName("集成测试-通知催办");
        options.setFlowOptId("biz-notice-001");
        if (variables != null) {
            options.setVariables(new HashMap<>(variables));
        }
        FlowInstance instance = flowExecutionService.createInstance(options, buildContext());
        assertNotNull(instance);
        return instance;
    }

    /** 提交首环节 P（GW 动态，提交人即办理人），流转到审批节点 C */
    private void submitNode(String nodeInstId) {
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(nodeInstId);
        options.setUserCode("creator");
        options.setUnitCode(UNIT_CODE);
        flowExecutionService.submitOpt(options, buildContext());
    }

    /** 审批人提交审批意见 */
    private void submitApprover(String nodeInstId, String userCode, String result, String desc, String nextApprover) {
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst(nodeInstId);
        options.setUserCode(userCode);
        options.setUnitCode(UNIT_CODE);
        options.setNodeOptTag(result);
        options.setNodeOptDesc(desc);
        options.setNextApprover(nextApprover);
        flowExecutionService.submitOpt(options, buildContext());
    }

    /**
     * 播种 P(GW 动态) → C(审批，approve 规则 + noticeType + urge.dailyLimit) →
     * F(结束，通过线) / N2(业务，else 线)。
     */
    private void seedFlowDefine(String mode, String param, String reject,
                                Integer maxChainLength, String noticeType, Integer urgeDailyLimit) {
        FlowInfo flowInfo = new FlowInfo();
        flowInfo.setFlowCode(FLOW_CODE);
        flowInfo.setFlowVersion(FLOW_VERSION);
        flowInfo.setFlowName("集成测试-通知催办");
        flowInfo.setFlowClass(FlowInfo.FLOW_CLASS_REGULAR);
        flowInfo.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        flowInfo.setTopUnit(TOP_UNIT);
        flowInfo.setApplicationId(APPLICATION_ID);
        flowInfo.setModuleId(MODULE_ID);
        flowInfo.setFirstNodeId(NODE_P_ID);
        flowInfo.setFlowJsonDesc(new JSONObject());
        flowInfoDao.saveNewObject(flowInfo);

        seedNode(NODE_P_ID, "FIRST", "首环节", NodeInfo.NODE_TYPE_OPT, true);
        seedNode(NODE_F_ID, "END", "结束", NodeInfo.NODE_TYPE_END, false);
        seedNode(NODE_N2_ID, "N2", "否决后续", NodeInfo.NODE_TYPE_OPT, true);

        NodeInfo nodeC = new NodeInfo();
        nodeC.setNodeId(NODE_C_ID);
        nodeC.setFlowCode(FLOW_CODE);
        nodeC.setFlowVersion(FLOW_VERSION);
        nodeC.setNodeCode("APPROVE");
        nodeC.setNodeName("串行审批");
        nodeC.setNodeType(NodeInfo.NODE_TYPE_OPT);
        nodeC.setOptType(NodeInfo.OPT_RUN_TYPE_DYNAMIC);
        nodeC.setStageCode("S1");
        nodeC.setApplicationId(APPLICATION_ID);
        nodeC.setModuleId(MODULE_ID);
        if (noticeType != null) {
            nodeC.setNoticeType(noticeType);
        }
        JSONObject optParam = new JSONObject();
        JSONObject approve = new JSONObject();
        approve.put("mode", mode);
        approve.put("param", param);
        approve.put("reject", reject);
        if (maxChainLength != null) {
            approve.put("maxChainLength", maxChainLength);
        }
        if (urgeDailyLimit != null) {
            JSONObject urge = new JSONObject();
            urge.put("dailyLimit", urgeDailyLimit);
            approve.put("urge", urge);
        }
        optParam.put("approve", approve);
        nodeC.setOptParam(optParam);
        nodeInfoDao.saveNewObject(nodeC);

        seedTransition("trans-notice-p-c-0001", "首环节→审批", NODE_P_ID, NODE_C_ID, null);
        seedTransition("trans-notice-c-f-0002", "审批通过", NODE_C_ID, NODE_F_ID,
                "_approveResult == 'agree'");
        seedTransition("trans-notice-c-n2-003", "审批否决", NODE_C_ID, NODE_N2_ID, "else");
    }

    private void seedNode(String nodeId, String nodeCode, String nodeName, String nodeType, boolean gwDynamic) {
        NodeInfo node = new NodeInfo();
        node.setNodeId(nodeId);
        node.setFlowCode(FLOW_CODE);
        node.setFlowVersion(FLOW_VERSION);
        node.setNodeCode(nodeCode);
        node.setNodeName(nodeName);
        node.setNodeType(nodeType);
        if (gwDynamic) {
            node.setOptType(NodeInfo.OPT_RUN_TYPE_DYNAMIC);
            node.setRoleType("GW");
            node.setRoleCode("TEST_ROLE");
        }
        node.setStageCode("S1");
        node.setApplicationId(APPLICATION_ID);
        node.setModuleId(MODULE_ID);
        nodeInfoDao.saveNewObject(node);
    }

    private void seedTransition(String transId, String transName, String startNodeId, String endNodeId,
                                String condition) {
        FlowTransition trans = new FlowTransition();
        trans.setTransId(transId);
        trans.setFlowCode(FLOW_CODE);
        trans.setFlowVersion(FLOW_VERSION);
        trans.setTransName(transName);
        trans.setStartNodeId(startNodeId);
        trans.setEndNodeId(endNodeId);
        trans.setTransCondition(condition);
        flowTransitionDao.saveNewObject(trans);
    }

    private List<NodeInstance> listNodeInstances(String flowInstId) {
        return nodeInstanceDao.listObjectsByProperties(Map.of("flowInstId", flowInstId));
    }

    private String firstNodeInstId(String flowInstId) {
        for (NodeInstance ni : listNodeInstances(flowInstId)) {
            if (NODE_P_ID.equals(ni.getNodeId())) {
                return ni.getNodeInstId();
            }
        }
        throw new AssertionError("未找到首环节实例");
    }

    private NodeInstance approveNodeInst(String flowInstId) {
        NodeInstance found = null;
        for (NodeInstance ni : listNodeInstances(flowInstId)) {
            if (NODE_C_ID.equals(ni.getNodeId()) && NodeInstance.NODE_STATE_NORMAL.equals(ni.getNodeState())) {
                assertNull(found, "串行审批同节点同时只能有一个活动实例");
                found = ni;
            }
        }
        assertNotNull(found, "审批节点应有活动实例");
        return found;
    }
}
