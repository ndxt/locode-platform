package net.locode.platform.workflow.service;

/**
 * 工作流流程实例清理服务：从 FlowInstManagerImpl 拆出的级联删除逻辑。
 * <p>删除流程实例时，先按 flowInstId 清理所有依赖数据（事件/预警/变量/机构/工作组/阶段/节点实例），
 * 再删除主表，避免遗留孤儿数据或触发外键约束。Phase 1 已验证删除依赖清单完整。
 */
public interface FlowInstanceCleanupService {

    /**
     * 级联删除流程实例及其所有依赖数据。
     *
     * @param flowInstId 流程实例编号
     */
    void cleanupFlowInstance(String flowInstId);
}
