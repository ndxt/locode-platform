package net.locode.platform.workflow.service;

import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.FlowInstance;

import java.util.List;

/**
 * 流程实例生命周期服务：状态流转（受控暂停/恢复/终止、强制状态变更、节点状态联动）
 * 与实例维护（删除级联编排、业务信息/机构/父流程/时限更新）的统一入口。
 *
 * <p>合并自原 {@code FlowStateService} 与 {@code FlowInstanceMaintenanceService}——两者调用方高度重叠
 * （FlowStatusOperation、FlowManagerController 均同时注入），事务语义一致，故归并为单一服务。
 * 删除级联实现仍由 {@link FlowInstanceCleanupService} 作为内部协作者承担。</p>
 */
public interface FlowInstanceLifecycleService {

    // ===== 状态流转（原 FlowStateService） =====

    int stopInstance(String flowInstId, UserInfo managerUser, String adminDesc);

    int suspendInstance(String flowInstId, UserInfo managerUser, String adminDesc);

    int activateInstance(String flowInstId, UserInfo managerUser, String adminDesc);

    void updateFlowState(String flowInstId, UserInfo managerUser, String instState, String desc);

    long suspendNodeInstance(String nodeInstId, UserInfo managerUser);

    long activizeNodeInstance(String nodeInstId, UserInfo managerUser);

    void updateNodeState(String nodeInstId, String newState, UserInfo managerUser);

    // ===== 实例维护（原 FlowInstanceMaintenanceService） =====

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
