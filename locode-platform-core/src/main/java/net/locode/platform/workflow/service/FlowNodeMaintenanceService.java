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
}
