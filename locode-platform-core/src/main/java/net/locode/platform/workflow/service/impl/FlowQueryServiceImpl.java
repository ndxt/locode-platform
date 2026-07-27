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

    /** 单页最大条目数，防止恶意/失误的大页全表查询（§5.13）。 */
    private static final int MAX_PAGE_SIZE = 1000;

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Autowired
    private NodeInstanceDao nodeInstanceDao;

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
