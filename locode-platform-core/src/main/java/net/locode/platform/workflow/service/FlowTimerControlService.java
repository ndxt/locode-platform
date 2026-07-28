package net.locode.platform.workflow.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;

import java.util.List;

/**
 * 工作流计时服务（从 FlowInstManager 拆分）：流程实例 / 节点实例的计时暂停、恢复，
 * 以及暂停计时态的实例列表查询。
 */
public interface FlowTimerControlService {

    /**
     * 暂停节点实例计时（isTimer 置为 P，记录 pauseTime）。
     */
    int suspendNodeInstTimer(String nodeInstId, UserInfo managerUser);

    /**
     * 恢复节点实例计时（按节点 wf_node 计时类别重置状态，并按工作日历顺延 deadline/warning）。
     */
    int activizeNodeInstTimer(String nodeInstId, UserInfo managerUser);

    /**
     * 暂停流程实例计时（isTimer 置为 P，记录 pauseTime）。
     */
    int suspendFlowInstTimer(String flowInstId, UserInfo managerUser);

    /**
     * 恢复流程实例计时（重置状态为计时态，并按工作日历顺延 deadline/warning）。
     */
    int activizeFlowInstTimer(String flowInstId, UserInfo managerUser);

    /**
     * 列出指定用户下处于暂停计时态的节点实例。
     */
    List<NodeInstance> listPauseTimerNodeInst(String userCode, PageDesc pageDesc);

    /**
     * 列出指定用户下处于暂停计时态的流程实例。
     */
    List<FlowInstance> listPauseTimerFlowInst(String userCode, PageDesc pageDesc);
}
