package net.locode.platform.workflow.service.impl;

import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Date;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

/**
 * FlowScriptRuntimeImpl 关闭行为回归测试：closeNodes / closeAllIsolatedNodes / closeAllOtherNodes。
 *
 * <p>对应 P1-3 收敛目标：脚本运行时的三类关闭入口当前各自内联「置 F + 结束 W 子流程 + userCode=system」，
 * 收敛后将委托 {@link FlowExecutionService#closeNodeInstanceInside}。本测试锁定其关闭行为——
 * 目标节点置 {@link NodeInstance#NODE_STATE_FORCE}、lastUpdator 固定为 "system"、W 节点级联结束子流程、
 * 非目标节点保持原状——作为收敛等价性的回归兜底。</p>
 *
 * <p>closeAllIsolatedNodes 为 public 直测；closeNodes / closeAllOtherNodes 为 private，用反射调用。</p>
 */
@ExtendWith(MockitoExtension.class)
class FlowScriptRuntimeImplTest {

    @Mock
    private FlowInstanceDao flowInstanceDao;
    @Mock
    private NodeInstanceDao nodeInstanceDao;

    private FlowScriptRuntimeImpl scriptRuntime;

    @BeforeEach
    void setUp() {
        // R-B：W 态条件关闭默认命中（无并发）；返回 0 的防重分支由 FlowExecutionServiceImplTest 覆盖
        lenient().when(nodeInstanceDao.closeNodeInstIfStateIn(any(), any(), anyString(), any(), anyString()))
            .thenReturn(1);
        scriptRuntime = new FlowScriptRuntimeImpl();
        ReflectionTestUtils.setField(scriptRuntime, "flowInstanceDao", flowInstanceDao);
        ReflectionTestUtils.setField(scriptRuntime, "nodeInstanceDao", nodeInstanceDao);
        FlowExecutionServiceImpl realExec = new FlowExecutionServiceImpl();
        ReflectionTestUtils.setField(realExec, "flowInstanceDao", flowInstanceDao);
        ReflectionTestUtils.setField(realExec, "nodeInstanceDao", nodeInstanceDao);
        ReflectionTestUtils.setField(scriptRuntime, "flowExecutionService", realExec);
    }

    // ==================== closeAllIsolatedNodes（public） ====================

    @Test
    void closeAllIsolatedNodes_forcesIsolatedNodes_only() {
        FlowInstance flowInst = new FlowInstance();
        flowInst.setFlowInstId("flow-1");

        NodeInstance isolated = node("n-iso-1", NodeInstance.NODE_STATE_NORMAL, "R1");
        NodeInstance isolatedInPath = node("n-iso-2", NodeInstance.NODE_STATE_NORMAL, "T1.R2");
        NodeInstance isolatedW = node("n-iso-w", NodeInstance.NODE_STATE_WAITE_SUBPROCESS, "R3");
        isolatedW.setSubFlowInstId("sub-1");
        NodeInstance normal = node("n-norm", NodeInstance.NODE_STATE_NORMAL, "T1");
        flowInst.addNodeInstance(isolated);
        flowInst.addNodeInstance(isolatedInPath);
        flowInst.addNodeInstance(isolatedW);
        flowInst.addNodeInstance(normal);

        FlowInstance subFlow = new FlowInstance();
        subFlow.setFlowInstId("sub-1");
        subFlow.setInstState(FlowInstance.FLOW_STATE_NORMAL);
        when(flowInstanceDao.getObjectById("sub-1")).thenReturn(subFlow);

        scriptRuntime.closeAllIsolatedNodes(flowInst);

        // 令牌含游离标记 R 的节点置 F、userCode=system
        assertEquals(NodeInstance.NODE_STATE_FORCE, isolated.getNodeState(), "游离节点应置 F");
        assertEquals(NodeInstance.NODE_STATE_FORCE, isolatedInPath.getNodeState(), "路径中的游离节点应置 F");
        assertEquals(NodeInstance.NODE_STATE_FORCE, isolatedW.getNodeState(), "游离 W 节点应置 F");
        assertEquals("system", isolated.getLastUpdator(), "关闭人应为 system");
        // 非游离节点不动
        assertEquals(NodeInstance.NODE_STATE_NORMAL, normal.getNodeState(), "非游离节点不应被关闭");
        // 游离 W 节点的子流程被强制结束
        assertEquals(FlowInstance.FLOW_STATE_FORCE, subFlow.getInstState(), "游离 W 节点的子流程应被强制结束");

        verify(nodeInstanceDao).updateObject(isolated);
        verify(flowInstanceDao).updateObject(subFlow);
    }

    // ==================== closeNodes（private，按环节代码） ====================

    @Test
    void closeNodes_forcesNodesByCode_only() {
        FlowInstance flowInst = new FlowInstance();
        flowInst.setFlowInstId("flow-1");

        NodeInstance approve = activeNodeWithCode("n-approve", "approve", "T1");
        NodeInstance review = activeNodeWithCode("n-review", "review", "T2");
        flowInst.addNodeInstance(approve);
        flowInst.addNodeInstance(review);

        ReflectionTestUtils.invokeMethod(scriptRuntime, "closeNodes", "approve", flowInst);

        assertEquals(NodeInstance.NODE_STATE_FORCE, approve.getNodeState(), "环节代码匹配的节点应置 F");
        assertEquals("system", approve.getLastUpdator(), "关闭人应为 system");
        assertEquals(NodeInstance.NODE_STATE_NORMAL, review.getNodeState(), "环节代码不匹配的节点不应被关闭");
        verify(nodeInstanceDao).updateObject(approve);
    }

    // ==================== closeAllOtherNodes（private，关闭其它 token） ====================

    @Test
    void closeAllOtherNodes_forcesDifferentTokenNodes_only() {
        FlowInstance flowInst = new FlowInstance();
        flowInst.setFlowInstId("flow-1");

        NodeInstance ref = node("n-ref", NodeInstance.NODE_STATE_NORMAL, "T1");
        NodeInstance sameToken = node("n-same", NodeInstance.NODE_STATE_NORMAL, "T1");
        NodeInstance other = node("n-other", NodeInstance.NODE_STATE_NORMAL, "T2");
        NodeInstance otherW = node("n-other-w", NodeInstance.NODE_STATE_WAITE_SUBPROCESS, "T3");
        otherW.setSubFlowInstId("sub-2");
        flowInst.addNodeInstance(ref);
        flowInst.addNodeInstance(sameToken);
        flowInst.addNodeInstance(other);
        flowInst.addNodeInstance(otherW);

        FlowInstance subFlow = new FlowInstance();
        subFlow.setFlowInstId("sub-2");
        subFlow.setInstState(FlowInstance.FLOW_STATE_NORMAL);
        when(flowInstanceDao.getObjectById("sub-2")).thenReturn(subFlow);

        ReflectionTestUtils.invokeMethod(scriptRuntime, "closeAllOtherNodes", flowInst, ref);

        // token 与参考节点不同的活动节点置 F
        assertEquals(NodeInstance.NODE_STATE_FORCE, other.getNodeState(), "不同 token 节点应置 F");
        assertEquals(NodeInstance.NODE_STATE_FORCE, otherW.getNodeState(), "不同 token 的 W 节点应置 F");
        assertEquals("system", other.getLastUpdator(), "关闭人应为 system");
        // 同 token 节点不动
        assertEquals(NodeInstance.NODE_STATE_NORMAL, sameToken.getNodeState(), "同 token 节点不应被关闭");
        // W 节点的子流程被强制结束
        assertEquals(FlowInstance.FLOW_STATE_FORCE, subFlow.getInstState(), "不同 token W 节点的子流程应被强制结束");
        verify(nodeInstanceDao).updateObject(other);
        verify(flowInstanceDao).updateObject(subFlow);
    }

    // ==================== fixtures ====================

    private static NodeInstance node(String id, String state, String token) {
        NodeInstance n = new NodeInstance();
        n.setNodeInstId(id);
        n.setNodeState(state);
        n.setRunToken(token);
        n.setFlowInstId("flow-1");
        n.setCreateTime(new Date()); // getFlowNodeInstances 按 createTime 排序，必须非 null
        return n;
    }

    /** 构造一个挂载了 NodeInfo（带 nodeCode）的活动节点，供 closeNodes 按 nodeCode 匹配。 */
    private static NodeInstance activeNodeWithCode(String id, String nodeCode, String token) {
        NodeInstance n = node(id, NodeInstance.NODE_STATE_NORMAL, token);
        NodeInfo info = new NodeInfo();
        info.setNodeCode(nodeCode);
        n.setNode(info);
        return n;
    }
}
