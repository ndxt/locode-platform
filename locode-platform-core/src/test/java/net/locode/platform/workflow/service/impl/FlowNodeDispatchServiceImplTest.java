package net.locode.platform.workflow.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.foundation.service.WorkCalendarManager;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.FlowVariableDao;
import net.locode.platform.workflow.dao.NodeInfoDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowOrganizeService;
import net.locode.platform.workflow.service.FlowTeamService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Date;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * FlowNodeDispatchServiceImpl 关闭行为回归测试：disableOtherBranchNodes（置 F）与 resetFlowToThisNode（置 B）。
 *
 * <p>对应 P0-1 收敛目标：关闭/回退节点的「收集匹配节点 + 关闭」逻辑。disable/reset 的关闭动作收敛后
 * 委托 {@link FlowExecutionService#closeNodeInstanceInside}；本测试注入<b>真实</b> {@link FlowExecutionServiceImpl}
 * （仅依赖 nodeInstanceDao/flowInstanceDao）作为被委托方，使关闭动作对 DAO 的调用与收敛前内联一致，
 * 因此<b>收敛前后节点状态断言都成立</b>——这是收敛等价性的回归兜底。</p>
 *
 * <p>断言重点：哪些节点被关闭（按 token / 分支匹配）、W 等待子流程节点是否级联结束其子流程、
 * 不匹配分支与已完成节点保持原状。</p>
 */
@ExtendWith(MockitoExtension.class)
class FlowNodeDispatchServiceImplTest {

    @Mock
    private NodeInstanceDao nodeInstanceDao;
    @Mock
    private FlowInstanceDao flowInstanceDao;
    @Mock
    private NodeInfoDao nodeInfoDao;
    @Mock
    private FlowInfoDao flowInfoDao;
    @Mock
    private FlowVariableDao flowVariableDao;
    @Mock
    private FlowOrganizeService flowOrganizeService;
    @Mock
    private FlowTeamService flowTeamService;
    @Mock
    private WorkCalendarManager workCalendarManager;

    private FlowNodeDispatchServiceImpl dispatchService;

    @BeforeEach
    void setUp() {
        dispatchService = new FlowNodeDispatchServiceImpl();
        ReflectionTestUtils.setField(dispatchService, "nodeInstanceDao", nodeInstanceDao);
        ReflectionTestUtils.setField(dispatchService, "flowInstanceDao", flowInstanceDao);
        ReflectionTestUtils.setField(dispatchService, "nodeInfoDao", nodeInfoDao);
        ReflectionTestUtils.setField(dispatchService, "flowInfoDao", flowInfoDao);
        ReflectionTestUtils.setField(dispatchService, "flowVariableDao", flowVariableDao);
        ReflectionTestUtils.setField(dispatchService, "flowOrganizeService", flowOrganizeService);
        ReflectionTestUtils.setField(dispatchService, "flowTeamService", flowTeamService);
        ReflectionTestUtils.setField(dispatchService, "workCalendarManager", workCalendarManager);
        // 注入真实 FlowExecutionServiceImpl：收敛后 disable/reset 委托其 closeNodeInstanceInside，
        // 它只用到 nodeInstanceDao/flowInstanceDao，与收敛前内联对 DAO 的调用等价。
        FlowExecutionServiceImpl realExec = new FlowExecutionServiceImpl();
        ReflectionTestUtils.setField(realExec, "nodeInstanceDao", nodeInstanceDao);
        ReflectionTestUtils.setField(realExec, "flowInstanceDao", flowInstanceDao);
        ReflectionTestUtils.setField(dispatchService, "flowExecutionService", realExec);
    }

    // ==================== disableOtherBranchNodes（置 F） ====================

    @Test
    void disableOtherBranchNodes_forcesSameSuperTokenSiblings_endsSubFlow_leavesOthers() {
        FlowInstance flowInst = new FlowInstance();
        flowInst.setFlowInstId("flow-1");

        NodeInstance target = node("n-target", NodeInstance.NODE_STATE_NORMAL, "T.1");
        NodeInstance siblingN = node("n-sib-n", NodeInstance.NODE_STATE_NORMAL, "T.2");
        NodeInstance siblingW = node("n-sib-w", NodeInstance.NODE_STATE_WAITE_SUBPROCESS, "T.3");
        siblingW.setSubFlowInstId("sub-1");
        NodeInstance siblingP = node("n-sib-p", NodeInstance.NODE_STATE_PAUSE, "T.4");
        NodeInstance siblingS = node("n-sib-s", NodeInstance.NODE_STATE_SUSPEND, "T.5");
        NodeInstance siblingC = node("n-sib-c", NodeInstance.NODE_STATE_COMPLETE, "T.6");
        NodeInstance otherBranch = node("n-other", NodeInstance.NODE_STATE_NORMAL, "U.1");
        for (NodeInstance n : List.of(siblingN, siblingW, siblingP, siblingS, siblingC, otherBranch, target)) {
            flowInst.addNodeInstance(n);
        }

        FlowInstance subFlow = new FlowInstance();
        subFlow.setFlowInstId("sub-1");
        subFlow.setInstState(FlowInstance.FLOW_STATE_NORMAL);

        when(nodeInstanceDao.getObjectById("n-target")).thenReturn(target);
        when(flowInstanceDao.getObjectWithReferences("flow-1")).thenReturn(flowInst);
        when(flowInstanceDao.getObjectById("sub-1")).thenReturn(subFlow);

        dispatchService.disableOtherBranchNodes("n-target", "u-disable");

        // 同上层 token（superToken=T）的活动兄弟节点置 F
        assertEquals(NodeInstance.NODE_STATE_FORCE, siblingN.getNodeState(), "同分支 N 节点应置 F");
        assertEquals(NodeInstance.NODE_STATE_FORCE, siblingW.getNodeState(), "同分支 W 节点应置 F");
        assertEquals(NodeInstance.NODE_STATE_FORCE, siblingP.getNodeState(), "同分支 P 节点应置 F");
        assertEquals(NodeInstance.NODE_STATE_FORCE, siblingS.getNodeState(), "同分支 S 节点应置 F");
        // 同分支但已完成、不同分支、目标自身 不动
        assertEquals(NodeInstance.NODE_STATE_COMPLETE, siblingC.getNodeState(), "已完成节点不应被关闭");
        assertEquals(NodeInstance.NODE_STATE_NORMAL, otherBranch.getNodeState(), "不同分支节点不应被关闭");
        assertEquals(NodeInstance.NODE_STATE_NORMAL, target.getNodeState(), "目标节点自身不应被关闭");
        // W 节点的子流程被强制结束
        assertEquals(FlowInstance.FLOW_STATE_FORCE, subFlow.getInstState(), "W 节点的子流程应被强制结束");
        assertEquals("u-disable", subFlow.getLastUpdator(), "子流程结束人应为操作人");

        verify(nodeInstanceDao).updateObject(siblingN);
        verify(nodeInstanceDao).updateObject(siblingW);
        verify(flowInstanceDao).updateObject(subFlow);
        verify(flowInstanceDao).updateObject(flowInst);
    }

    @Test
    void disableOtherBranchNodes_skipsWhenNodeMissingOrNotNormal() {
        // 节点不存在：直接返回，不触碰流程
        dispatchService.disableOtherBranchNodes("missing", "u");
        verifyNoInteractions(flowInstanceDao);

        // 节点非正常态：直接返回，不关闭任何节点
        NodeInstance notNormal = node("n-x", NodeInstance.NODE_STATE_COMPLETE, "T.1");
        when(nodeInstanceDao.getObjectById("n-x")).thenReturn(notNormal);
        dispatchService.disableOtherBranchNodes("n-x", "u");
        verify(flowInstanceDao, never()).updateObject(any());
    }

    // ==================== resetFlowToThisNode（置 B）守卫 ====================

    @Test
    void resetFlowToThisNode_returnsNullWhenNodeMissing() {
        assertNull(dispatchService.resetFlowToThisNode("missing", "N", manager()));
    }

    @Test
    void resetFlowToThisNode_throwsWhenNodeInWaitingState() {
        NodeInstance thisNode = node("n-reset", NodeInstance.NODE_STATE_WAITE_SUBPROCESS, "T.1");
        thisNode.setNodeId("node-1");
        FlowInstance flowInst = new FlowInstance();
        flowInst.setFlowInstId("flow-1");
        when(nodeInstanceDao.getObjectWithReferences("n-reset")).thenReturn(thisNode);
        when(flowInstanceDao.getObjectWithReferences("flow-1")).thenReturn(flowInst);

        assertThrows(ObjectException.class,
            () -> dispatchService.resetFlowToThisNode("n-reset", "N", manager()));
    }

    // ==================== resetFlowToThisNode 关闭行为（置 B / ROLLBACK） ====================

    @Test
    void resetFlowToThisNode_rollBacksLowerNodesByToken_endsSubFlow() {
        NodeInstance thisNode = node("n-reset", NodeInstance.NODE_STATE_ROLLBACK, "T.1");
        thisNode.setNodeId("node-1");

        NodeInstance lowerN = node("n-lower-n", NodeInstance.NODE_STATE_NORMAL, "T.1.1");
        lowerN.setNodeId("node-2");
        NodeInstance lowerW = node("n-lower-w", NodeInstance.NODE_STATE_WAITE_SUBPROCESS, "T.1.2");
        lowerW.setSubFlowInstId("sub-1");
        lowerW.setNodeId("node-3");
        NodeInstance sameTokenP = node("n-same-p", NodeInstance.NODE_STATE_PAUSE, "T.1");
        sameTokenP.setNodeId("node-4");
        NodeInstance otherBranch = node("n-other", NodeInstance.NODE_STATE_NORMAL, "U.1");
        otherBranch.setNodeId("node-5");
        NodeInstance done = node("n-done", NodeInstance.NODE_STATE_COMPLETE, "T.1.3");
        done.setNodeId("node-6");

        FlowInstance flowInst = new FlowInstance();
        flowInst.setFlowInstId("flow-1");
        flowInst.setTopUnit("tenant-1");
        for (NodeInstance n : List.of(lowerN, lowerW, sameTokenP, otherBranch, done, thisNode)) {
            flowInst.addNodeInstance(n);
        }

        NodeInfo nodedef = new NodeInfo();
        nodedef.setNodeId("node-1");
        nodedef.setNodeType(NodeInfo.NODE_TYPE_OPT); // 非 start/end，可被重置
        FlowInstance subFlow = new FlowInstance();
        subFlow.setFlowInstId("sub-1");
        subFlow.setInstState(FlowInstance.FLOW_STATE_NORMAL);

        when(nodeInstanceDao.getObjectWithReferences("n-reset")).thenReturn(thisNode);
        when(flowInstanceDao.getObjectWithReferences("flow-1")).thenReturn(flowInst);
        when(nodeInfoDao.getObjectById("node-1")).thenReturn(nodedef);
        when(flowInstanceDao.getObjectById("sub-1")).thenReturn(subFlow);

        NodeInstance next = dispatchService.resetFlowToThisNode("n-reset", "N", manager());

        // token 匹配（T.1 及 T.1.*）的下层/同级 N/W/P 节点置 B
        assertEquals(NodeInstance.NODE_STATE_ROLLBACK, lowerN.getNodeState(), "下层 N 节点（T.1.*）应置 B");
        assertEquals(NodeInstance.NODE_STATE_ROLLBACK, lowerW.getNodeState(), "下层 W 节点应置 B");
        assertEquals(NodeInstance.NODE_STATE_ROLLBACK, sameTokenP.getNodeState(), "同 token 的 P 节点应置 B");
        // 不匹配分支、已完成节点不动
        assertEquals(NodeInstance.NODE_STATE_NORMAL, otherBranch.getNodeState(), "不同分支节点不应回退");
        assertEquals(NodeInstance.NODE_STATE_COMPLETE, done.getNodeState(), "已完成节点不应回退");
        // W 子流程被强制结束
        assertEquals(FlowInstance.FLOW_STATE_FORCE, subFlow.getInstState(), "W 节点的子流程应被强制结束");
        // 重置生成新的正常态节点实例
        assertEquals(NodeInstance.NODE_STATE_NORMAL, next.getNodeState(), "应创建新的正常态节点实例");
    }

    @Test
    void resetFlowToThisNode_closeTypeO_closesAllActiveBranches() {
        NodeInstance thisNode = node("n-reset", NodeInstance.NODE_STATE_ROLLBACK, "T.1");
        thisNode.setNodeId("node-1");

        NodeInstance otherBranch = node("n-other", NodeInstance.NODE_STATE_NORMAL, "U.1");
        otherBranch.setNodeId("node-2");
        NodeInstance lowerN = node("n-lower-n", NodeInstance.NODE_STATE_NORMAL, "T.1.1");
        lowerN.setNodeId("node-3");

        FlowInstance flowInst = new FlowInstance();
        flowInst.setFlowInstId("flow-1");
        flowInst.setTopUnit("tenant-1");
        flowInst.addNodeInstance(otherBranch);
        flowInst.addNodeInstance(lowerN);
        flowInst.addNodeInstance(thisNode);

        NodeInfo nodedef = new NodeInfo();
        nodedef.setNodeId("node-1");
        nodedef.setNodeType(NodeInfo.NODE_TYPE_OPT);

        when(nodeInstanceDao.getObjectWithReferences("n-reset")).thenReturn(thisNode);
        when(flowInstanceDao.getObjectWithReferences("flow-1")).thenReturn(flowInst);
        when(nodeInfoDao.getObjectById("node-1")).thenReturn(nodedef);

        dispatchService.resetFlowToThisNode("n-reset", "O", manager());

        // closeNodeType=O：不区分 token，所有活动节点（N/W/P/S）都回退
        assertEquals(NodeInstance.NODE_STATE_ROLLBACK, otherBranch.getNodeState(), "closeNodeType=O 时不同分支也应回退");
        assertEquals(NodeInstance.NODE_STATE_ROLLBACK, lowerN.getNodeState(), "下层节点应回退");
    }

    // ==================== fixtures ====================

    private static NodeInstance node(String id, String state, String token) {
        NodeInstance n = new NodeInstance();
        n.setNodeInstId(id);
        n.setNodeState(state);
        n.setRunToken(token);
        n.setNodeId("node-default");
        n.setFlowInstId("flow-1");
        n.setCreateTime(new Date()); // getFlowNodeInstances 按 createTime 排序，必须非 null
        return n;
    }

    private static UserInfo manager() {
        UserInfo u = new UserInfo();
        u.setUserCode("u-manager");
        return u;
    }
}
