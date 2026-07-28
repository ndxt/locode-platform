package net.locode.platform.workflow.service;

import net.locode.platform.system.po.UserInfo;

/**
 * 工作流节点及阶段维护服务：节点属性、期限、分支和任务分配。
 */
public interface FlowNodeMaintenanceService {

    long resetNodeTimelimt(String nodeInstId, String timeLimit, UserInfo managerUser, String topUnit);

    void updateNodeInstUnit(String nodeInstId, String unitCode, UserInfo managerUser);

    void updateNodeRoleInfo(String nodeInstId, String roleType, String roleCode, UserInfo managerUser);

    String forceDissociateRuning(String nodeInstId, UserInfo managerUser);

    long resetStageTimeLimit(String flowInstId, String stageId, String timeLimit,
                             UserInfo managerUser, String adminDesc);

    int assignNodeTask(String nodeInstId, String userCode, UserInfo managerUser, String authDesc);

    void updateNodeInstanceParam(String nodeInstId, String nodeParam);

    void lockNodeTask(String nodeInstId, String userCode);
}
