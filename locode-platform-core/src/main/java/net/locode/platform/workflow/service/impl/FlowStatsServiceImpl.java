package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.workflow.commons.WorkflowQueryType;
import net.locode.platform.workflow.commons.WorkflowStatsCondition;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.service.FlowStatsService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

/**
 * 工作流统计服务实现：分组字段经白名单校验，过滤条件强制租户派生。
 */
@Service
@Transactional(readOnly = true)
public class FlowStatsServiceImpl implements FlowStatsService {

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Autowired
    private NodeInstanceDao nodeInstanceDao;

    @Override
    public JSONArray statFlowInstances(WorkflowStatsCondition condition) {
        Map<String, Object> filterMap = condition.getQuery().toFilterMap(WorkflowQueryType.FLOW);
        List<String> groupBy = condition.normalizedGroupBy(WorkflowQueryType.FLOW);
        JSONArray result = flowInstanceDao.statFlowInstances(filterMap, groupBy);
        return result == null ? new JSONArray() : result;
    }

    @Override
    public JSONArray statFlowNodeInstances(WorkflowStatsCondition condition) {
        Map<String, Object> filterMap = condition.getQuery().toFilterMap(WorkflowQueryType.NODE);
        List<String> groupBy = condition.normalizedGroupBy(WorkflowQueryType.NODE);
        JSONArray result = nodeInstanceDao.statNodeInstances(filterMap, groupBy);
        return result == null ? new JSONArray() : result;
    }
}
