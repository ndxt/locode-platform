package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.commons.WorkflowQueryType;
import net.locode.platform.workflow.commons.WorkflowStatsCondition;
import net.locode.platform.workflow.dao.FlowOrganizeDao;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.FlowWorkTeamDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowOrganize;
import net.locode.platform.workflow.po.FlowWorkTeam;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowQueryService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 工作流查询服务实现：toFilterMap 强制校验租户并按查询类型映射字段，DAO 返回 null 时归一为空数组。
 */
@Service
@Transactional(readOnly = true)
public class FlowQueryServiceImpl implements FlowQueryService {

    /** 单页最大条目数，防止恶意/失误的大页全表查询（§5.13）。 */
    private static final int MAX_PAGE_SIZE = 1000;

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Autowired
    private NodeInstanceDao nodeInstanceDao;

    @Autowired
    private FlowOrganizeDao flowOrganizeDao;

    @Autowired
    private FlowWorkTeamDao flowWorkTeamDao;

    @Override
    public List<NodeInstance> listNodeInstance(Map<String, Object> searchColumn, PageDesc pageDesc) {
        List<NodeInstance> result = nodeInstanceDao.listObjectsByProperties(searchColumn, pageDesc);
        return result == null ? new ArrayList<>() : result;
    }

    @Override
    public JSONArray listFlowInstDetailed(Map<String, Object> searchColumn, PageDesc pageDesc) {
        Object flowInstIds = searchColumn.get("flowInstIds");
        if (flowInstIds != null) searchColumn.put("flowInstIds", flowInstIds.toString().split(","));
        List<FlowInstance> flowInstances = flowInstanceDao.listObjectsByProperties(searchColumn, pageDesc);
        if (flowInstances == null || flowInstances.isEmpty()) return new JSONArray();
        String topUnit = flowInstances.get(0).getTopUnit();
        JSONArray flowInstArray = DictionaryMapUtils.objectsToJSONArray(topUnit, flowInstances);
        List<String> ids = new ArrayList<>();
        for (FlowInstance flowInstance : flowInstances) ids.add(flowInstance.getFlowInstId());
        JSONArray organizeArray = DictionaryMapUtils.objectsToJSONArray(topUnit, flowOrganizeDao.listFlowOrganize(ids));
        JSONArray workTeamArray = DictionaryMapUtils.objectsToJSONArray(topUnit, flowWorkTeamDao.listFlowWorkTeam(ids));
        Map<String, Map<String, String>> relationValues = new HashMap<>();
        if (organizeArray != null) {
            for (Object item : organizeArray) {
                JSONObject json = (JSONObject) item;
                appendDetailedRelation(relationValues, json.getString("flowInstId"), json.getString("roleCode"), json.getString("unitName"));
            }
        }
        if (workTeamArray != null) {
            for (Object item : workTeamArray) {
                JSONObject json = (JSONObject) item;
                appendDetailedRelation(relationValues, json.getString("flowInstId"), json.getString("roleCode"), json.getString("userName"));
            }
        }
        for (Object item : flowInstArray) {
            JSONObject flowJson = (JSONObject) item;
            Map<String, String> values = relationValues.get(flowJson.getString("flowInstId"));
            if (values != null) values.forEach(flowJson::putIfAbsent);
        }
        return flowInstArray;
    }

    private void appendDetailedRelation(Map<String, Map<String, String>> relationValues,
                                        String flowInstId, String roleCode, String value) {
        if (org.apache.commons.lang3.StringUtils.isBlank(flowInstId)
            || org.apache.commons.lang3.StringUtils.isBlank(roleCode)
            || org.apache.commons.lang3.StringUtils.isBlank(value)) return;
        relationValues.computeIfAbsent(flowInstId, key -> new HashMap<>())
            .merge(roleCode, value, (oldValue, newValue) -> oldValue + "," + newValue);
    }

    @Override
    public JSONArray listFlowInstance(WorkflowQueryCondition condition, PageDesc pageDesc) {
        sanitizePageDesc(pageDesc);
        // toFilterMap 内部强制校验 topUnit，并按查询类型映射 state / 时间字段
        Map<String, Object> filterMap = condition.toFilterMap(WorkflowQueryType.FLOW);
        JSONArray result = flowInstanceDao.listObjectsByPropertiesAsJson(filterMap, pageDesc);
        return result == null ? new JSONArray() : result;
    }

    @Override
    public JSONArray listFlowNodeInstances(WorkflowQueryCondition condition, PageDesc pageDesc) {
        sanitizePageDesc(pageDesc);
        Map<String, Object> filterMap = condition.toFilterMap(WorkflowQueryType.NODE);
        JSONArray result = nodeInstanceDao.listNodeInstances(filterMap, pageDesc);
        return result == null ? new JSONArray() : result;
    }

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

    /**
     * 分页参数兜底（§5.13）：pageNo/pageSize 下界与最大页限制。-1 为 {@link PageDesc#createNotPaging()}
     * 约定的不分页标记，保留；合法输入零变化。直接修正入参对象，保证 DAO 回写的 totalRows 仍落到调用方。
     */
    static void sanitizePageDesc(PageDesc pageDesc) {
        if (pageDesc == null) {
            return;
        }
        int pageNo = pageDesc.getPageNo();
        if (pageNo != -1 && pageNo < 1) {
            pageDesc.setPageNo(1);
        }
        int pageSize = pageDesc.getPageSize();
        if (pageSize != -1) {
            if (pageSize < 1) {
                pageDesc.setPageSize(20);
            } else if (pageSize > MAX_PAGE_SIZE) {
                pageDesc.setPageSize(MAX_PAGE_SIZE);
            }
        }
    }
}
