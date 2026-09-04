package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.dto.TaskTransfer;
import net.locode.platform.workflow.dto.TaskTransferCommand;
import net.locode.platform.workflow.dto.TaskTransferCommand.SelectionMode;
import net.locode.platform.workflow.dto.TaskTransferResult;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowTaskTransferService;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 任务迁移服务实现：三个历史重载归约为单一 {@link #transfer(TaskTransferCommand)} 核心算法。
 *
 * <p>核心算法在一个事务内完成加载、校验、更新、计数与日志：候选节点按来源属主与（静态模式下）
 * 分配类型过滤后更新，{@code movedCount} 只统计实际更新成功的节点；任一节点更新或日志失败整批回滚。</p>
 */
@Service
@Slf4j
public class FlowTaskTransferServiceImpl implements FlowTaskTransferService {

    @Autowired
    FlowInstanceDao flowInstanceDao;
    @Autowired
    NodeInstanceDao nodeInstanceDao;

    @Override
    @Transactional
    public int moveUserTaskToByApp(String applicationId, String fromUserCode, String toUserCode,
                                  UserInfo managerUser, String moveDesc) {
        FlowInstance sample = flowInstanceDao.getObjectByProperties(Map.of("applicationId", applicationId));
        if (sample == null || StringUtils.isBlank(sample.getTopUnit())) {
            return 0;
        }
        return transfer(TaskTransferCommand.byApplication(
            sample.getTopUnit(), applicationId, fromUserCode, toUserCode, managerUser, moveDesc)).getMovedCount();
    }

    @Override
    @Transactional
    public int moveUserTaskTo(Map<String, Object> params, String fromUserCode, String toUserCode,
                              UserInfo managerUser, String moveDesc) {
        String topUnit = StringBaseOpt.castObjectToString(params.get("topUnit"));
        return transfer(TaskTransferCommand.byFilter(
            topUnit, params, fromUserCode, toUserCode, managerUser, moveDesc)).getMovedCount();
    }

    @Override
    @Transactional
    public int moveUserTaskTo(TaskTransfer taskMove, UserInfo managerUser) {
        if (taskMove == null || StringUtils.isBlank(taskMove.getApplicationId())
                || StringUtils.isBlank(taskMove.getFromUser()) || StringUtils.isBlank(taskMove.getToUser())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.task_transfer_params_incomplete"));
        }
        if (taskMove.getNodeInstIds() == null || taskMove.getNodeInstIds().isEmpty()) {
            return 0;
        }
        return transfer(TaskTransferCommand.byNodeIds(
            taskMove.getApplicationId(), taskMove.getNodeInstIds(), taskMove, managerUser)).getMovedCount();
    }

    /**
     * 任务迁移唯一核心算法：校验命令 → 加载候选 → 按属主/分配类型更新 → 返回加载与实际更新计数。
     *
     * @param command 任务迁移命令
     * @return 迁移结果（含 loadCount 与 movedCount）
     */
    @Transactional
    public TaskTransferResult transfer(TaskTransferCommand command) {
        command.validate();
        List<NodeInstance> candidates = loadCandidates(command);
        int movedCount = applyTransfer(command, candidates);
        return new TaskTransferResult(candidates == null ? 0 : candidates.size(), movedCount);
    }

    private List<NodeInstance> loadCandidates(TaskTransferCommand command) {
        if (command.getSelectionMode() == SelectionMode.BY_NODE_IDS) {
            List<NodeInstance> list = new ArrayList<>();
            for (String id : command.getNodeInstIds()) {
                NodeInstance nodeInstance = nodeInstanceDao.getObjectById(id);
                if (nodeInstance == null) {
                    continue;
                }
                FlowInstance flowInstance = flowInstanceDao.getObjectById(nodeInstance.getFlowInstId());
                if (flowInstance == null
                    || !Strings.CS.equals(command.getApplicationId(), flowInstance.getApplicationId())) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("workflow.403.node_not_belong_to_app"));
                }
                list.add(nodeInstance);
            }
            return list;
        }
        // BY_APPLICATION / BY_FILTER：构造静态待办加载过滤，topUnit 由命令提供（可信）
        Map<String, Object> filter = new HashMap<>();
        if (command.getFilterMap() != null) {
            filter.putAll(command.getFilterMap());
        }
        filter.put("taskAssigned", "S");
        filter.put("userCode", command.getFromUser());
        filter.put("nodeState_in", new String[]{"N", "P", "W", "S"});
        filter.put("topUnit", command.getTopUnit());
        if (StringUtils.isNotBlank(command.getApplicationId())) {
            filter.put("applicationId", command.getApplicationId());
        }
        return nodeInstanceDao.listObjectsByProperties(filter);
    }

    private int applyTransfer(TaskTransferCommand command, List<NodeInstance> candidates) {
        if (candidates == null || candidates.isEmpty()) {
            return 0;
        }
        boolean overwriteAssigned = Strings.CS.equalsAny(command.getTaskAssigned(), "D", "S");
        List<String> fields = overwriteAssigned
            ? CollectionsOpt.createList("userCode", "lastUpdateTime", "lastUpdator",
                "taskAssigned", "unitCode", "roleType", "roleCode")
            : CollectionsOpt.createList("userCode", "lastUpdateTime", "lastUpdator");

        int movedCount = 0;
        for (NodeInstance nodeInstance : candidates) {
            // 仅迁移属主为来源用户的节点；静态模式下还要求节点为静态分配
            if (!Strings.CS.equals(command.getFromUser(), nodeInstance.getUserCode())) {
                continue;
            }
            if (!overwriteAssigned
                && !NodeInstance.TASK_ASSIGN_TYPE_STATIC.equals(nodeInstance.getTaskAssigned())) {
                continue;
            }
            nodeInstance.setUserCode(command.getToUser());
            if (overwriteAssigned) {
                nodeInstance.setTaskAssigned(command.getTaskAssigned());
                nodeInstance.setUnitCode(command.getUnitCode());
                nodeInstance.setRoleType(command.getRoleType());
                nodeInstance.setRoleCode(command.getRoleCode());
            }
            nodeInstance.setLastUpdateTime(DatetimeOpt.currentUtilDate());
            nodeInstance.setLastUpdator(command.getManagerUser().getUserCode());
            nodeInstanceDao.updateObject(fields, nodeInstance);
            movedCount++;
            logTransfer(command, nodeInstance, overwriteAssigned);
        }
        return movedCount;
    }

    private void logTransfer(TaskTransferCommand command, NodeInstance nodeInstance, boolean overwriteAssigned) {
        FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInstance.getFlowInstId());
        if (flowInst == null) {
            return;
        }
        String detail = overwriteAssigned
            ? "任务重新分配:" + command.getMoveDesc()
            : "任务从 " + command.getFromUser() + " 转移到" + command.getToUser() + ":" + command.getMoveDesc();
        OperationLog wfactlog = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
                command.getManagerUser().getUserCode(), nodeInstance, detail, null)
            .application(flowInst.getApplicationId())
            .module("workflow").method("updateNodeTask");
        OperationLogCenter.log(wfactlog);
    }
}
