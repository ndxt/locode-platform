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
     * 获取节点实例统计信息
     * @param searchColumn
     * @param pageDesc
     * @return
     */
    ResponseData queryNodeInstancesByType(Map<String, Object> searchColumn, PageDesc pageDesc);

}
