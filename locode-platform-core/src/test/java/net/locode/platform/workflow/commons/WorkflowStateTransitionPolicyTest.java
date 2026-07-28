package net.locode.platform.workflow.commons;

import com.centit.support.common.ObjectException;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import org.junit.jupiter.api.Test;

import java.util.Set;

import static net.locode.platform.workflow.commons.WorkflowStateTransitionPolicy.controlledFlowTransitionDesc;
import static net.locode.platform.workflow.commons.WorkflowStateTransitionPolicy.controlledNodeTransitionDesc;
import static net.locode.platform.workflow.commons.WorkflowStateTransitionPolicy.nodeCascadeSources;
import static org.junit.jupiter.api.Assertions.*;

/**
 * 状态转换策略不变式测试：受控转换合法性、节点联动矩阵、终态拒绝。
 */
class WorkflowStateTransitionPolicyTest {

    @Test
    void controlledFlowTransitionAllowsLegalConversionsAndRejectsOthers() {
        assertEquals("挂起流程；", controlledFlowTransitionDesc(
            FlowInstance.FLOW_STATE_NORMAL, FlowInstance.FLOW_STATE_PAUSE));
        assertEquals("唤醒流程；", controlledFlowTransitionDesc(
            FlowInstance.FLOW_STATE_PAUSE, FlowInstance.FLOW_STATE_NORMAL));
        assertEquals("强制结束流程；", controlledFlowTransitionDesc(
            FlowInstance.FLOW_STATE_NORMAL, FlowInstance.FLOW_STATE_FORCE));
        assertEquals("强制结束流程；", controlledFlowTransitionDesc(
            FlowInstance.FLOW_STATE_PAUSE, FlowInstance.FLOW_STATE_FORCE));

        // 终态源拒绝终止
        assertThrows(ObjectException.class, () -> controlledFlowTransitionDesc(
            FlowInstance.FLOW_STATE_COMPLETE, FlowInstance.FLOW_STATE_FORCE));
        assertThrows(ObjectException.class, () -> controlledFlowTransitionDesc(
            FlowInstance.FLOW_STATE_FORCE, FlowInstance.FLOW_STATE_FORCE));
        // 非法转换
        assertThrows(ObjectException.class, () -> controlledFlowTransitionDesc(
            FlowInstance.FLOW_STATE_NORMAL, FlowInstance.FLOW_STATE_NORMAL));
        assertThrows(ObjectException.class, () -> controlledFlowTransitionDesc(
            FlowInstance.FLOW_STATE_NORMAL, FlowInstance.FLOW_STATE_COMPLETE));
    }

    @Test
    void nodeCascadeSourcesMatchUnifiedMatrix() {
        // 终止：联动 N/P/S（与 stopInstance 一致）
        assertEquals(Set.of(
            NodeInstance.NODE_STATE_NORMAL,
            NodeInstance.NODE_STATE_PAUSE,
            NodeInstance.NODE_STATE_SUSPEND), nodeCascadeSources(FlowInstance.FLOW_STATE_FORCE));
        // 暂停：仅 N
        assertEquals(Set.of(NodeInstance.NODE_STATE_NORMAL), nodeCascadeSources(FlowInstance.FLOW_STATE_PAUSE));
        // 恢复：仅 P
        assertEquals(Set.of(NodeInstance.NODE_STATE_PAUSE), nodeCascadeSources(FlowInstance.FLOW_STATE_NORMAL));
        // 完成：仅 N（保持既有语义）
        assertEquals(Set.of(NodeInstance.NODE_STATE_NORMAL), nodeCascadeSources(FlowInstance.FLOW_STATE_COMPLETE));

        assertThrows(ObjectException.class, () -> nodeCascadeSources("X"));
    }

    @Test
    void controlledNodeTransitionAllowsLegalConversionsAndRejectsOthers() {
        assertEquals("挂起节点。", controlledNodeTransitionDesc(
            NodeInstance.NODE_STATE_NORMAL, NodeInstance.NODE_STATE_PAUSE));
        assertEquals("唤醒节点；", controlledNodeTransitionDesc(
            NodeInstance.NODE_STATE_PAUSE, NodeInstance.NODE_STATE_NORMAL));
        assertEquals("唤醒节点；", controlledNodeTransitionDesc(
            NodeInstance.NODE_STATE_SUSPEND, NodeInstance.NODE_STATE_NORMAL));
        assertEquals("强制结束节点。", controlledNodeTransitionDesc(
            NodeInstance.NODE_STATE_NORMAL, NodeInstance.NODE_STATE_FORCE));
        assertEquals("强制结束节点。", controlledNodeTransitionDesc(
            NodeInstance.NODE_STATE_PAUSE, NodeInstance.NODE_STATE_FORCE));

        // 终态节点拒绝强制结束
        assertThrows(ObjectException.class, () -> controlledNodeTransitionDesc(
            NodeInstance.NODE_STATE_COMPLETE, NodeInstance.NODE_STATE_FORCE));
        // C 不在节点受控白名单
        assertThrows(ObjectException.class, () -> controlledNodeTransitionDesc(
            NodeInstance.NODE_STATE_NORMAL, NodeInstance.NODE_STATE_COMPLETE));
    }
}
