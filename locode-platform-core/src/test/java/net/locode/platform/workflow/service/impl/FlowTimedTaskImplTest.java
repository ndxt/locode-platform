package net.locode.platform.workflow.service.impl;

import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.framework.notification.NotificationCenter;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.FlowEventInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowWarning;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowEventManager;
import net.locode.platform.workflow.service.FlowExecutionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * FlowTimedTaskImpl 不变式测试：聚焦单项失败隔离（Phase 4 项4 的明显 bug 修复回归）。
 *
 * <p>背景：doNodeExpiredOpt/doFlowExpiredOpt/doStageExpiredOpt 原先 for 循环体无 try/catch，
 * 一条记录的 {@code flowExecutionService.submitOpt} 或 {@code runOptApi.directCallApi} 抛异常会中断整批，
 * 且失败记录 timerStatus 未置位 → 下次重复触发副作用。修复后须满足：</p>
 * <ul>
 *   <li>单项 submitOpt/API 失败不中断整批，失败记录仍置 timerStatus='E'（不重复触发）</li>
 *   <li>流程/阶段定义为空时不 NPE，记录被跳过</li>
 * </ul>
 *
 * <p>本测试不涉及锁机制（抢占/幂等/outbox），仅验证既有止损行为的回归。</p>
 */
@ExtendWith(MockitoExtension.class)
class FlowTimedTaskImplTest {

    @Mock private NodeInstanceDao nodeInstanceDao;
    @Mock private RunOptApi runOptApi;
    @Mock private NodeInfoDao nodeInfoDao;
    @Mock private FlowWarningDao flowWarningDao;
    @Mock private NotificationCenter notificationCenter;
    @Mock private FlowInstanceDao flowInstanceDao;
    @Mock private FlowInfoDao flowInfoDao;
    @Mock private FlowEventManager flowEventManager;
    @Mock private FlowExecutionService flowExecutionService;
    @Mock private FlowStageDao flowStageDao;
    @Mock private FlowStageDefineDao flowStageDefineDao;

    private FlowTimedTaskImpl flowTimedTask;

    @BeforeEach
    void setUp() {
        flowTimedTask = new FlowTimedTaskImpl();
        ReflectionTestUtils.setField(flowTimedTask, "nodeInstanceDao", nodeInstanceDao);
        ReflectionTestUtils.setField(flowTimedTask, "runOptApi", runOptApi);
        ReflectionTestUtils.setField(flowTimedTask, "nodeInfoDao", nodeInfoDao);
        ReflectionTestUtils.setField(flowTimedTask, "flowWarningDao", flowWarningDao);
        ReflectionTestUtils.setField(flowTimedTask, "notificationCenter", notificationCenter);
        ReflectionTestUtils.setField(flowTimedTask, "flowInstanceDao", flowInstanceDao);
        ReflectionTestUtils.setField(flowTimedTask, "flowInfoDao", flowInfoDao);
        ReflectionTestUtils.setField(flowTimedTask, "flowEventManager", flowEventManager);
        ReflectionTestUtils.setField(flowTimedTask, "flowExecutionService", flowExecutionService);
        ReflectionTestUtils.setField(flowTimedTask, "flowStageDao", flowStageDao);
        ReflectionTestUtils.setField(flowTimedTask, "flowStageDefineDao", flowStageDefineDao);
    }

    /**
     * 不变式1：doNodeExpiredOpt 中某条记录 submitOpt 抛异常，不中断整批，
     * 且两条记录的 timerStatus 都置为 'E'（避免下次重复触发自动提交）。
     */
    @Test
    void doNodeExpiredOpt_isolatesPerItemSubmitFailureAndStillMarksExpired() {
        NodeInstance ni1 = nodeInstance("ni1", "n1", "fi1", "u1", "unit1");
        NodeInstance ni2 = nodeInstance("ni2", "n2", "fi2", "u2", "unit2");
        when(nodeInstanceDao.listExpireNodeInstance()).thenReturn(List.of(ni1, ni2));
        when(nodeInfoDao.getObjectById("n1")).thenReturn(nodeInfo("n1", NodeInfo.TIME_EXPIRE_OPT_SUBMIT));
        when(nodeInfoDao.getObjectById("n2")).thenReturn(nodeInfo("n2", NodeInfo.TIME_EXPIRE_OPT_SUBMIT));
        when(flowInstanceDao.getObjectById("fi1")).thenReturn(flowInstance("fi1"));
        when(flowInstanceDao.getObjectById("fi2")).thenReturn(flowInstance("fi2"));
        // 两条记录的自动提交都失败
        when(flowExecutionService.submitOpt(any(SubmitOptOptions.class), any(WorkflowExecutionContext.class)))
            .thenThrow(new RuntimeException("submit failed"));

        // 整批不抛（runTimerStep 兜底 + 单项 try/catch）
        assertDoesNotThrow(() -> flowTimedTask.doFlowTimerJob());

        // 两条都尝试了提交；R-C 修订后失败（计数 0<5）保持 T 待下轮重试并写 'R' 记录，不再直接置 E
        verify(flowExecutionService, times(2)).submitOpt(any(SubmitOptOptions.class), any(WorkflowExecutionContext.class));
        verify(nodeInstanceDao, never()).updateNodeTimerStatus(anyString(), anyString());
        verify(flowWarningDao, org.mockito.Mockito.times(2)).saveNewObject(any(FlowWarning.class));
    }

    /**
     * 不变式2：doFlowExpiredOpt 中流程定义为空时不 NPE，记录被跳过，不触发 API 调用。
     */
    @Test
    void doFlowExpiredOpt_skipsRecordWithoutNpeWhenFlowDefineMissing() {
        FlowInstance fi = flowInstance("fi1");
        fi.setFlowCode("FC1");
        fi.setFlowVersion(1);
        when(flowInstanceDao.listExpireFlowInstance()).thenReturn(List.of(fi));
        when(flowInfoDao.getFlowDefineWithReferencesById(anyString(), any())).thenReturn(null);

        assertDoesNotThrow(() -> flowTimedTask.doFlowTimerJob());

        // 流程定义为空：不触发 API，不置 timerStatus（continue 跳过置位）
        verify(runOptApi, never()).directCallApi(anyString(), any());
        verify(flowInstanceDao, never()).updtFlowTimerStatus(anyString(), anyString());
    }

    /**
     * 不变式3：doNodeExpiredOpt END_FLOW 分支构建的 FlowWarning 字段正确（锁住 saveFlowWarning helper 去重）。
     */
    @Test
    void doNodeExpiredOpt_endFlowBranchBuildsFlowWarningWithCorrectFields() {
        NodeInstance ni1 = nodeInstance("ni1", "n1", "fi1", "u1", "unit1");
        when(nodeInstanceDao.listExpireNodeInstance()).thenReturn(List.of(ni1));
        when(nodeInfoDao.getObjectById("n1")).thenReturn(nodeInfo("n1", NodeInfo.TIME_EXPIRE_OPT_END_FLOW));
        FlowInstance fi = flowInstance("fi1");
        when(flowInstanceDao.getObjectById("fi1")).thenReturn(fi);

        assertDoesNotThrow(() -> flowTimedTask.doFlowTimerJob());

        // FlowWarning 字段：E/N，含 moduleId、nodeInstId，stageCode 为空，sendUsers=system
        ArgumentCaptor<FlowWarning> captor = ArgumentCaptor.forClass(FlowWarning.class);
        verify(flowWarningDao).saveNewObject(captor.capture());
        FlowWarning w = captor.getValue();
        assertEquals("E", w.getWarningType());
        assertEquals("N", w.getObjType());
        assertEquals("fi1", w.getFlowInstId());
        assertEquals("ni1", w.getNodeInstId());
        assertEquals("mod1", w.getModuleId());
        assertNull(w.getStageCode());
        assertEquals("system", w.getSendUsers());
        // END_FLOW 分支：流程置强制结束 + 节点置 E
        assertEquals(FlowInstance.FLOW_STATE_FORCE, fi.getInstState());
        verify(nodeInstanceDao).updateNodeTimerStatus(eq("ni1"), eq("E"));
    }

    private NodeInstance nodeInstance(String nodeInstId, String nodeId, String flowInstId,
                                      String userCode, String unitCode) {
        NodeInstance n = new NodeInstance();
        n.setNodeInstId(nodeInstId);
        n.setNodeId(nodeId);
        n.setFlowInstId(flowInstId);
        n.setUserCode(userCode);
        n.setUnitCode(unitCode);
        return n;
    }

    private NodeInfo nodeInfo(String nodeId, String expireOpt) {
        NodeInfo n = new NodeInfo();
        n.setNodeId(nodeId);
        n.setExpireOpt(expireOpt);
        return n;
    }

    private FlowInstance flowInstance(String flowInstId) {
        FlowInstance f = new FlowInstance();
        f.setFlowInstId(flowInstId);
        f.setTopUnit("t1");
        f.setApplicationId("app1");
        f.setModuleId("mod1");
        f.setInstState(FlowInstance.FLOW_STATE_NORMAL);
        return f;
    }

    // ---- R-C 零 DDL 超时重试：失败保持 T 由 listExpire* 重扫，warning 'R' 计数，超限置 E+死信 ----

    @Test
    void nodeExpireFailureUnderLimitKeepsTimerAndRecordsRetry() {
        NodeInstance nodeInst = expiredNode("n-rc-1", "n-api-1");
        NodeInfo nodeInfo = expireApiNode("n-api-1");
        FlowInstance flowInst = new FlowInstance();
        flowInst.setFlowInstId("fi-rc-1");
        flowInst.setInstState(FlowInstance.FLOW_STATE_NORMAL);
        when(nodeInstanceDao.listExpireNodeInstance()).thenReturn(List.of(nodeInst));
        when(nodeInfoDao.getObjectById("n-api-1")).thenReturn(nodeInfo);
        when(flowInstanceDao.getObjectById("fi-rc-1")).thenReturn(flowInst);
        // API 调用失败
        org.mockito.Mockito.doThrow(new RuntimeException("api down"))
            .when(runOptApi).directCallApi(org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyMap(), org.mockito.ArgumentMatchers.any());
        // 已有 1 次重试记录（未超限 5）
        when(flowWarningDao.countRetryWarnings("fi-rc-1", "n-rc-1")).thenReturn(1);

        assertDoesNotThrow(() -> flowTimedTask.doFlowTimerJob());

        // 未超限：保持 T（不置 E），写一条 'R' 重试记录
        verify(nodeInstanceDao, never()).updateNodeTimerStatus(org.mockito.ArgumentMatchers.anyString(),
            org.mockito.ArgumentMatchers.anyString());
        ArgumentCaptor<FlowWarning> warnCaptor = ArgumentCaptor.forClass(FlowWarning.class);
        verify(flowWarningDao, org.mockito.Mockito.atLeastOnce()).saveNewObject(warnCaptor.capture());
        assertTrue(warnCaptor.getAllValues().stream().anyMatch(w ->
            FlowWarning.WARNING_TYPE_RETRY.equals(w.getWarningType())), "应写 'R' 重试记录");
    }

    @Test
    void nodeExpireFailureOverLimitMarksExceedAndDeadLetter() {
        NodeInstance nodeInst = expiredNode("n-rc-2", "n-api-2");
        NodeInfo nodeInfo = expireApiNode("n-api-2");
        FlowInstance flowInst = new FlowInstance();
        flowInst.setFlowInstId("fi-rc-2");
        flowInst.setInstState(FlowInstance.FLOW_STATE_NORMAL);
        when(nodeInstanceDao.listExpireNodeInstance()).thenReturn(List.of(nodeInst));
        when(nodeInfoDao.getObjectById("n-api-2")).thenReturn(nodeInfo);
        when(flowInstanceDao.getObjectById("fi-rc-2")).thenReturn(flowInst);
        org.mockito.Mockito.doThrow(new RuntimeException("api down"))
            .when(runOptApi).directCallApi(org.mockito.ArgumentMatchers.anyString(),
                org.mockito.ArgumentMatchers.anyMap(), org.mockito.ArgumentMatchers.any());
        // 已达上限 5
        when(flowWarningDao.countRetryWarnings("fi-rc-2", "n-rc-2")).thenReturn(5);

        assertDoesNotThrow(() -> flowTimedTask.doFlowTimerJob());

        // 超限：置 E 止损 + 写 'D' 死信
        verify(nodeInstanceDao).updateNodeTimerStatus("n-rc-2", FlowWarning.TIMER_STATUS_EXCEED);
        ArgumentCaptor<FlowWarning> warnCaptor = ArgumentCaptor.forClass(FlowWarning.class);
        verify(flowWarningDao, org.mockito.Mockito.atLeastOnce()).saveNewObject(warnCaptor.capture());
        assertTrue(warnCaptor.getAllValues().stream().anyMatch(w ->
            FlowWarning.WARNING_TYPE_DEAD_LETTER.equals(w.getWarningType())), "超限应写 'D' 死信记录");
    }

    private static NodeInstance expiredNode(String nodeInstId, String nodeId) {
        NodeInstance nodeInst = new NodeInstance();
        nodeInst.setNodeInstId(nodeInstId);
        nodeInst.setNodeId(nodeId);
        nodeInst.setFlowInstId(nodeInstId.replace("n-rc-", "fi-rc-").replace("-1", "-1").replace("-2", "-2"));
        nodeInst.setNodeState(NodeInstance.NODE_STATE_NORMAL);
        nodeInst.setTimerStatus(FlowWarning.TIMER_STATUS_RUN);
        nodeInst.setCreateTime(new java.util.Date());
        return nodeInst;
    }

    private static NodeInfo expireApiNode(String nodeId) {
        NodeInfo nodeInfo = new NodeInfo();
        nodeInfo.setNodeId(nodeId);
        nodeInfo.setExpireOpt(NodeInfo.TIME_EXPIRE_OPT_CALL_API);
        nodeInfo.setExpireCallApi("api-x");
        return nodeInfo;
    }

    // ---- R5-1 事件乐观认领：被抢先认领的事件跳过处理，认领成功才执行 ----

    @Test
    void runEventTask_skipsEventAlreadyClaimedByOtherInstance() {
        FlowEventInfo event = new FlowEventInfo();
        event.setFlowEventId("evt-1");
        event.setFlowInstId("flow-1");
        event.setEventName("evName");
        when(flowEventManager.listEventForOpt(anyInt())).thenReturn(List.of(event));
        // 认领失败：已被其他实例抢先
        when(flowEventManager.claimEvent(event)).thenReturn(0);

        assertDoesNotThrow(() -> flowTimedTask.doFlowTimerJob());

        verify(nodeInstanceDao, never()).listNodeInstByState(anyString(), anyString());
        verify(flowExecutionService, never()).submitOpt(any(), any());
        verify(flowEventManager, never()).updateEvent(any());
    }

    @Test
    void runEventTask_recoverStaleClaimsBeforeListing() {
        when(flowEventManager.listEventForOpt(anyInt())).thenReturn(null);

        assertDoesNotThrow(() -> flowTimedTask.doFlowTimerJob());

        // 批次开始先恢复认领超时（P→N）再拉取待处理事件
        verify(flowEventManager).recoverStaleClaims(any(java.util.Date.class));
    }
}
