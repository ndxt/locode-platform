package net.locode.platform.workflow.commons;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;

import java.util.Set;

/**
 * 工作流状态转换策略：统一流程/节点状态服务的合法状态、终态拒绝和节点联动规则。
 *
 * <p>既被受控转换入口（{@code stopInstance/suspendInstance/activateInstance}、
 * {@code suspendNodeInstance/activizeNodeInstance}）使用，也被管理员强制设置入口
 * （{@code updateFlowState/updateNodeState}）使用。两类入口保持语义差异——受控入口校验
 * 状态转换合法性；强制入口允许写入任意合法目标状态——但共享合法状态集合、终态拒绝和
 * 节点联动规则，避免 {@code updateFlowState} 与受控方法产生不一致的节点联动结果。</p>
 */
public final class WorkflowStateTransitionPolicy {

    private WorkflowStateTransitionPolicy() {
    }

    /** 流程状态服务可管理 states（N/P/C/F）。 */
    public static final Set<String> MANAGED_FLOW_STATES = Set.of(
        FlowInstance.FLOW_STATE_NORMAL,
        FlowInstance.FLOW_STATE_PAUSE,
        FlowInstance.FLOW_STATE_COMPLETE,
        FlowInstance.FLOW_STATE_FORCE);

    /** 节点状态服务可管理的目标 states（N/P/C/F）。 */
    public static final Set<String> MANAGED_NODE_STATES = Set.of(
        NodeInstance.NODE_STATE_NORMAL,
        NodeInstance.NODE_STATE_PAUSE,
        NodeInstance.NODE_STATE_COMPLETE,
        NodeInstance.NODE_STATE_FORCE);

    /** 流程终态：已达终态的流程不可再变更状态。 */
    public static final Set<String> TERMINAL_FLOW_STATES = Set.of(
        FlowInstance.FLOW_STATE_COMPLETE,
        FlowInstance.FLOW_STATE_FORCE);

    /**
     * 校验受控流程状态转换（suspend: N→P / activate: P→N / stop: 非终态→F），
     * 合法则返回中文动作描述，非法转换抛 {@link ObjectException}。
     *
     * @param currentState 流程当前状态
     * @param targetState  流程目标状态
     * @return 动作描述（用于操作日志）
     */
    public static String controlledFlowTransitionDesc(String currentState, String targetState) {
        if (FlowInstance.FLOW_STATE_PAUSE.equals(targetState)
            && FlowInstance.FLOW_STATE_NORMAL.equals(currentState)) {
            return "挂起流程；";
        }
        if (FlowInstance.FLOW_STATE_FORCE.equals(targetState)
            && !TERMINAL_FLOW_STATES.contains(currentState)) {
            return "强制结束流程；";
        }
        if (FlowInstance.FLOW_STATE_NORMAL.equals(targetState)
            && FlowInstance.FLOW_STATE_PAUSE.equals(currentState)) {
            return "唤醒流程；";
        }
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
            I18nSupport.getMessage("workflow.654.state_transition_not_allowed", currentState, targetState));
    }

    /**
     * 给定流程目标状态，返回节点联动应匹配的源状态集合。
     *
     * <p>统一 {@code stopInstance/suspendInstance/activateInstance/updateFlowState} 的节点联动规则：</p>
     * <ul>
     *   <li>F（终止）：联动 N/P/S 节点一并强制结束；</li>
     *   <li>P（暂停）：仅暂停 N 节点；</li>
     *   <li>N（恢复）：仅恢复 P 节点；</li>
     *   <li>C（完成）：仅 N 节点联动（保持既有语义，完成态节点联动不扩大）。</li>
     * </ul>
     *
     * @param targetFlowState 流程目标状态（必须属于 {@link #MANAGED_FLOW_STATES}）
     * @return 应联动的节点源状态集合
     */
    public static Set<String> nodeCascadeSources(String targetFlowState) {
        if (FlowInstance.FLOW_STATE_FORCE.equals(targetFlowState)) {
            return Set.of(NodeInstance.NODE_STATE_NORMAL, NodeInstance.NODE_STATE_PAUSE, NodeInstance.NODE_STATE_SUSPEND);
        }
        if (FlowInstance.FLOW_STATE_PAUSE.equals(targetFlowState)) {
            return Set.of(NodeInstance.NODE_STATE_NORMAL);
        }
        if (FlowInstance.FLOW_STATE_NORMAL.equals(targetFlowState)) {
            return Set.of(NodeInstance.NODE_STATE_PAUSE);
        }
        if (FlowInstance.FLOW_STATE_COMPLETE.equals(targetFlowState)) {
            return Set.of(NodeInstance.NODE_STATE_NORMAL);
        }
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
            I18nSupport.getMessage("workflow.654.flow_state_invalid", targetFlowState));
    }

    /**
     * 校验受控节点状态转换（N→P / P|S→N / 非终态→F），
     * 合法则返回中文动作描述，非法转换抛 {@link ObjectException}。
     *
     * @param currentState 节点当前状态
     * @param newState     节点目标状态
     * @return 动作描述（用于操作日志）
     */
    public static String controlledNodeTransitionDesc(String currentState, String newState) {
        if (NodeInstance.NODE_STATE_PAUSE.equals(newState)
            && NodeInstance.NODE_STATE_NORMAL.equals(currentState)) {
            return "挂起节点。";
        }
        if (NodeInstance.NODE_STATE_FORCE.equals(newState)
            && !NodeInstance.NODE_STATE_COMPLETE.equals(currentState)
            && !NodeInstance.NODE_STATE_FORCE.equals(currentState)) {
            return "强制结束节点。";
        }
        if (NodeInstance.NODE_STATE_NORMAL.equals(newState)
            && (NodeInstance.NODE_STATE_SUSPEND.equals(currentState)
            || NodeInstance.NODE_STATE_PAUSE.equals(currentState))) {
            return "唤醒节点；";
        }
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
            I18nSupport.getMessage("workflow.654.node_state_transition_not_allowed", currentState, newState));
    }
}
