package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.commons.WorkflowQueryType;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.service.FlowQueryService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Map;

/**
 * 工作流查询服务实现：toFilterMap 强制校验租户并按查询类型映射字段，DAO 返回 null 时归一为空数组。
 */
@Service
public class FlowQueryServiceImpl implements FlowQueryService {

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Autowired
    private NodeInstanceDao nodeInstanceDao;

    @Override
    public JSONArray listFlowInstance(WorkflowQueryCondition condition, PageDesc pageDesc) {
        // toFilterMap 内部强制校验 topUnit，并按查询类型映射 state / 时间字段
        Map<String, Object> filterMap = condition.toFilterMap(WorkflowQueryType.FLOW);
        JSONArray result = flowInstanceDao.listObjectsByPropertiesAsJson(filterMap, pageDesc);
        return result == null ? new JSONArray() : result;
    }

    @Override
    public JSONArray listFlowNodeInstances(WorkflowQueryCondition condition, PageDesc pageDesc) {
        Map<String, Object> filterMap = condition.toFilterMap(WorkflowQueryType.NODE);
        JSONArray result = nodeInstanceDao.listNodeInstances(filterMap, pageDesc);
        return result == null ? new JSONArray() : result;
    }
}
