package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogWriter;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowLogQueryService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Map;

@Service
@Transactional(readOnly = true)
public class FlowLogQueryServiceImpl implements FlowLogQueryService {

    @Autowired(required = false)
    private OperationLogWriter optLogManager;
    @Autowired
    private NodeInstanceDao nodeInstanceDao;
    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Override
    public List<? extends OperationLog> listFlowActionLogs(String flowInstId, String topUnit) {
        if (optLogManager == null) return Collections.emptyList();
        Map<String, Object> filter = CollectionsOpt.createHashMap("optTag", flowInstId, "moduleId", "workflow",
            "orderBy", "optTime desc");
        // The ES searcher requires a positive page size; keep this unpaged view bounded.
        return optLogManager.listOptLog(topUnit, filter, 1, 200);
    }

    @Override
    public List<? extends OperationLog> listNodeActionLogs(String flowInstId, String nodeInstId) {
        if (optLogManager == null) return Collections.emptyList();
        NodeInstance node = nodeInstanceDao.getObjectById(nodeInstId);
        if (node == null || !node.getFlowInstId().equals(flowInstId)) return Collections.emptyList();
        FlowInstance instance = flowInstanceDao.getObjectById(flowInstId);
        if (instance == null) return Collections.emptyList();
        Map<String, Object> filter = CollectionsOpt.createHashMap("optTag", flowInstId,
            "moduleId", "workflow", "orderBy", "optTime desc");
        List<OperationLog> matches = new ArrayList<>();
        // oldValue is analyzed text: its full-text search also matches unrelated log fields.
        // Scan flow-scoped pages and compare the stored scalar identity exactly. Do not stop
        // at the first 200 flow events when this node's receipts are on a later page.
        for (int page = 1; matches.size() < 200; page++) {
            List<OperationLog> logs = optLogManager.listOptLog(instance.getTopUnit(), filter, page, 200);
            for (OperationLog log : logs) {
                if (nodeInstId.equals(log.getOldValue())) matches.add(log);
                if (matches.size() == 200) break;
            }
            if (logs.size() < 200) break;
            // The writer rejects requests past its search window instead of returning
            // an incomplete result as if no older node receipts existed.
        }
        return matches;
    }

    @Override
    public List<? extends OperationLog> listNodeActionLogs(String nodeInstId) {
        NodeInstance nodeInst = nodeInstanceDao.getObjectById(nodeInstId);
        return nodeInst == null ? Collections.emptyList() : listNodeActionLogs(nodeInst.getFlowInstId(), nodeInstId);
    }

    @Override
    public List<? extends OperationLog> listUserActionLogs(String userCode, Date lastTime, PageDesc pageDesc) {
        if (optLogManager == null) return Collections.emptyList();
        Map<String, Object> filter = CollectionsOpt.createHashMap("userCode", userCode,
            "optTime_gt", lastTime, "orderBy", "optTime desc");
        List<? extends OperationLog> logs = optLogManager.listOptLog("workflow", filter,
            pageDesc.getRowStart(), pageDesc.getPageSize());
        pageDesc.setTotalRows(optLogManager.countOptLog("workflow", filter));
        return logs;
    }
}
