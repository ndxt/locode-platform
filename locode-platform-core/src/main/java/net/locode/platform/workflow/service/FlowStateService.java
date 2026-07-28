package net.locode.platform.workflow.service;

import net.locode.platform.system.po.UserInfo;

/**
 * 流程和节点状态变更服务。
 * <p>负责受控暂停、恢复、终止及节点状态联动，不等同于任意状态强制写入。</p>
 */
public interface FlowStateService {

    int stopInstance(String flowInstId, UserInfo managerUser, String adminDesc);

    int suspendInstance(String flowInstId, UserInfo managerUser, String adminDesc);

    int activateInstance(String flowInstId, UserInfo managerUser, String adminDesc);

    void updateFlowState(String flowInstId, UserInfo managerUser, String instState, String desc);

    long suspendNodeInstance(String nodeInstId, UserInfo managerUser);

    long activizeNodeInstance(String nodeInstId, UserInfo managerUser);

    void updateNodeState(String nodeInstId, String newState, UserInfo managerUser);
}
