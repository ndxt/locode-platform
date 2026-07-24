package net.locode.platform.workflow.service;

import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.workflow.commons.WorkflowStatsCondition;

/**
 * 工作流实例/节点的聚合统计服务（从 FlowInstManager 拆分，无状态）。
 */
public interface FlowStatsService {

    /**
     * 按条件与分组维度统计流程实例。
     *
     * @param condition 类型化统计条件及分组维度，topUnit 由可信上下文派生
     * @return 分组统计结果（空结果返回空数组，不返回 null）
     */
    JSONArray statFlowInstances(WorkflowStatsCondition condition);

    /**
     * 按条件与分组维度统计流程节点实例。
     *
     * @param condition 类型化统计条件及分组维度
     * @return 分组统计结果（空结果返回空数组，不返回 null）
     */
    JSONArray statFlowNodeInstances(WorkflowStatsCondition condition);
}
