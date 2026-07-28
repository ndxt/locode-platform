package net.locode.platform.workflow.service;

import java.util.List;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.FlowInstance;

/**
 * 流程实例维护服务：删除流程实例及其级联数据。
 */
public interface FlowInstanceMaintenanceService {

    boolean deleteFlowInstById(String flowInstId, String userCode);

    void deleteFlowInstByIds(List<String> flowInstIds);

    void updateFlowInstModuleInfoAndUser(String flowInstId, String flowOptName, String flowOptTag,
                                         String userCode, String unitCode);

    void updateFlowInstUnit(String flowInstId, String unitCode, UserInfo managerUser);

    void updateFlow(FlowInstance flowInstance);

    long resetFlowTimeLimit(String flowInstId, String timeLimit, UserInfo managerUser, String adminDesc);

    void updateFlowInstModuleInfo(String flowInstId, String flowOptName, String flowOptTag);

    void updateFlowInstParentNode(String flowInstId, String parentFlowInstId, String parentNodeInstId);
}
