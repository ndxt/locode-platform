package net.locode.platform.workflow.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.common.ResponseData;

import java.util.Map;

public interface FlowViewService {

    /**
     * 获取流程实例的业务节点信息
     *
     * @param flowInstId
     * @return
     */
    JSONArray viewFlowNodes(String flowInstId);

    /**
     * 查看工作流程节点示例图
     *
     * @param flowInstId 流程 实例id
     * @return 工作流程节点示例图
     */
    JSONObject viewFlowNodeInstance(String flowInstId);

    /**
     * 按查询类型获取节点实例列表/视图/状态统计（queryType：C 已完成 / N 待办 / A 所有 / V 总揽 / S 状态统计）。
     * Service 层只返回数据，分页信息通过 pageDesc 回写（列表分支由 DAO 回写，视图/统计分支回写为结果条数），
     * 响应包装由 Controller 负责。
     *
     * @param searchColumn 查询条件（含 queryType、flowInstId/flowCode 等）
     * @param pageDesc     分页参数，同时承载 totalRows 回写
     * @return 节点实例 JSONArray
     */
    JSONArray queryNodeInstancesByType(Map<String, Object> searchColumn, PageDesc pageDesc);

}
