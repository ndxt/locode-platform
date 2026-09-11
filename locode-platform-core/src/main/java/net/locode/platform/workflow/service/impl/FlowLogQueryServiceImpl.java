package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogWriter;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowLogQueryService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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
        return optLogManager.listOptLog("workflow", CollectionsOpt.createHashMap("optTag", flowInstId,
            "oldValue", nodeInstId, "orderBy", "optTime desc"), -1, -1);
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
