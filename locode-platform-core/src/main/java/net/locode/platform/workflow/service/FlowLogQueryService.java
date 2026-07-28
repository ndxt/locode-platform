package net.locode.platform.workflow.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.logbook.OperationLog;

import java.util.Date;
import java.util.List;

/** 工作流操作日志只读查询服务。 */
public interface FlowLogQueryService {

    List<? extends OperationLog> listNodeActionLogs(String flowInstId, String nodeInstId);

    List<? extends OperationLog> listNodeActionLogs(String nodeInstId);

    List<? extends OperationLog> listFlowActionLogs(String flowInstId, String topUnit);

    List<? extends OperationLog> listUserActionLogs(String userCode, Date lastTime, PageDesc pageDesc);
}
