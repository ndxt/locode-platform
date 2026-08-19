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
 * 删除级联（依赖先于主表）在本服务内联完成。</p>
 */
public interface FlowInstanceLifecycleService {

    // ===== 状态流转（原 FlowStateService） =====
    // 语义约定：实例/节点不存在统一抛 DATA_NOT_FOUND；成功更新返回 1（与更新计数语义一致）；
    // 非法状态与非法转换抛 DATA_VALIDATE_ERROR。节点联动规则统一由 WorkflowStateTransitionPolicy 提供。

    /**
     * 终止流程实例（置 F），联动关闭 N/P/S 状态节点。
     *
     * @return 成功更新返回 1
     * @throws com.centit.support.common.ObjectException 实例不存在（DATA_NOT_FOUND）或已结束（DATA_VALIDATE_ERROR）
     */
    int stopInstance(String flowInstId, UserInfo managerUser, String adminDesc);

    int suspendInstance(String flowInstId, UserInfo managerUser, String adminDesc);

    int activateInstance(String flowInstId, UserInfo managerUser, String adminDesc);

    /**
     * 强制修改流程实例状态，按统一联动规则批量更新节点（DAO 批量路径）。
     *
     * @return 成功更新返回 1
     * @throws com.centit.support.common.ObjectException 实例不存在（DATA_NOT_FOUND）或已结束/非法状态（DATA_VALIDATE_ERROR）
     */
    int updateFlowState(String flowInstId, UserInfo managerUser, String instState, String desc);

    long suspendNodeInstance(String nodeInstId, UserInfo managerUser);

    long activizeNodeInstance(String nodeInstId, UserInfo managerUser);

    /**
     * 强制修改节点状态（经合法状态白名单校验）。
     *
     * @return 成功更新返回 1
     * @throws com.centit.support.common.ObjectException 节点不存在（DATA_NOT_FOUND）或非法状态（DATA_VALIDATE_ERROR）
     */
    long updateNodeState(String nodeInstId, String newState, UserInfo managerUser);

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
