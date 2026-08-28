package net.locode.platform.workflow.service;

import net.locode.platform.system.po.UserInfo;

/**
 * 工作流节点及阶段维护服务：节点属性、期限、分支和任务分配。
 */
public interface FlowNodeMaintenanceService {

    void updateNodeInstUnit(String nodeInstId, String unitCode, UserInfo managerUser);

    void updateNodeRoleInfo(String nodeInstId, String roleType, String roleCode, UserInfo managerUser);

    long resetStageTimeLimit(String flowInstId, String stageId, String timeLimit,
                             UserInfo managerUser, String adminDesc);

    int assignNodeTask(String nodeInstId, String userCode, UserInfo managerUser, String authDesc);

    void updateNodeInstanceParam(String nodeInstId, String nodeParam);

    void lockNodeTask(String nodeInstId, String userCode);

    /**
     * 节点计时状态置回 T（重新计时/重扫）——R-C 死信人工重触发入口，记审计日志。
     *
     * @param nodeInstId 节点实例 ID
     * @param managerUser 操作人
     * @return 实际更新行数（节点不存在返回 0）
     */
    int resetNodeTimerStatus(String nodeInstId, UserInfo managerUser);

    /**
     * 催办节点待办（A5-2，workflow-approve-mode-plan §4.7）：对指定活动待办发
     * NotificationCenter 提醒——催办与超时预警是同一概念，通道、方法、FlowWarning
     * 落表类型（"W"）完全一致，仅文案区分触发来源；催办人与时间记操作日志。
     * 频次：审批节点 approve.urge.dailyLimit 配置了按日限次，与系统超时预警
     * 合计计数（该待办每日最多提醒 N 次，超限抛 666），未配不限次（前端冷却控制，
     * §5.7-3）。动态分配节点（待办未落具体人）拒绝催办。
     *
     * @param nodeInstId 待办节点实例 ID
     * @param urgeUser   催办人
     * @throws com.centit.support.common.ObjectException 节点/流程不存在（651/652）、
     *         非活动待办或动态分配无办理人（654）、当日提醒超限（666）
     */
    void urgeNodeTask(String nodeInstId, UserInfo urgeUser);
}
