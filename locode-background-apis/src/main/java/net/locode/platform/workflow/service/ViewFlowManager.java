package net.locode.platform.workflow.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.common.ResponseData;

import java.util.Map;

public interface ViewFlowManager {

    /**
     * 获取流程实例的业务节点信息
     *
     * @param flowInstId
     * @return
     */
    JSONArray viewFlowNodes(String flowInstId);

    /**
     * 获取节点实例统计信息
     * @param searchColumn
     * @param pageDesc
     * @return
     */
    ResponseData statNodeInstance(Map<String, Object> searchColumn, PageDesc pageDesc);

}
