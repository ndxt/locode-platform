package net.locode.platform.workflow.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.commons.WorkflowStatsCondition;

/**
 * 工作流实例/节点的只读列表查询服务（从 FlowInstManager 拆分，无状态）。
 */
public interface FlowQueryService {

    JSONArray listFlowInstDetailed(java.util.Map<String, Object> searchColumn, PageDesc pageDesc);

    java.util.List<NodeInstance> listNodeInstance(java.util.Map<String, Object> searchColumn, PageDesc pageDesc);

    /**
     * 按条件查询流程实例列表。
     *
     * @param condition 类型化查询条件，topUnit 由可信上下文派生（不可由调用方注入）
     * @param pageDesc  分页描述
     * @return 流程实例 JSON 列表（空结果返回空数组，不返回 null）
     */
    JSONArray listFlowInstance(WorkflowQueryCondition condition, PageDesc pageDesc);

    /**
     * 按条件查询流程节点实例列表。
     *
     * @param condition 类型化查询条件
     * @param pageDesc  分页描述
     * @return 节点实例 JSON 列表（空结果返回空数组，不返回 null）
     */
    JSONArray listFlowNodeInstances(WorkflowQueryCondition condition, PageDesc pageDesc);

    // ===== 聚合统计（原 FlowStatsService 并入） =====

    /**
     * 流程实例分组统计（groupBy 白名单校验 + 强制租户派生）。
     */
    JSONArray statFlowInstances(WorkflowStatsCondition condition);

    /**
     * 节点实例分组统计。
     */
    JSONArray statFlowNodeInstances(WorkflowStatsCondition condition);
}
