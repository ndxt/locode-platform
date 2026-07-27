package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSON;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.dto.TaskMove;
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
 * 任务迁移服务实现：方法体原样迁移自 FlowTaskManagerImpl。
 */
@Service
@Slf4j
public class FlowTaskTransferServiceImpl implements FlowTaskTransferService {

    @Autowired
    FlowInstanceDao flowInstanceDao;
    @Autowired
    NodeInstanceDao nodeInstanceDao;

    /**
     *  1, 查出 所有的 fromUserCode 的待办， 可能在 wf_node_instance 也可能在 actiontask 表中
     *      但是不包括 委托的
     *  2, 每个任务 都需要在 actionlog 记录一条 任务转移的记录
     *
     * @param topUnit      所属租户
     * @param fromUserCode 任务属主
     * @param toUserCode   新的属主
     * @param managerUser  操作人员
     * @param moveDesc     迁移描述
     * @return 迁移的任务数量
     */
    @Override
    @Transactional
    public int moveUserTaskTo(String topUnit, String fromUserCode, String toUserCode,
                              UserInfo managerUser, String moveDesc) {
        Map<String, Object> filterMap = new HashMap<>();
        filterMap.put("taskAssigned", "S");
        filterMap.put("userCode", fromUserCode);
        filterMap.put("nodeState_in", new String[]{"N","P","W","S"});
        filterMap.put("topUnit", topUnit);
        List<NodeInstance> nodeInstances = nodeInstanceDao.listObjectsByProperties(filterMap);
        if(nodeInstances==null || nodeInstances.isEmpty()){
            return 0;
        }
        return innerMoveUserTaskTo(nodeInstances, fromUserCode, toUserCode, managerUser, moveDesc);
    }

    @Override
    @Transactional
    public int moveUserTaskTo(Map<String, Object> params, String fromUserCode, String toUserCode, UserInfo managerUser, String moveDesc){
        params.put("taskAssigned", "S");
        params.put("userCode", fromUserCode);
        params.put("nodeState_in", new String[]{"N","P","W","S"});
        if (StringUtils.isBlank(StringBaseOpt.castObjectToString(params.get("topUnit")))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "任务迁移必须指定租户");
        }
        List<NodeInstance> nodeInstances = nodeInstanceDao.listObjectsByProperties(params);
        return innerMoveUserTaskTo(nodeInstances, fromUserCode, toUserCode, managerUser, moveDesc);
    }

    @Override
    @Transactional
    public int moveUserTaskToByApp(String applicationId, String fromUserCode, String toUserCode,
                                  UserInfo managerUser, String moveDesc) {
        FlowInstance sample = flowInstanceDao.getObjectByProperties(Map.of("applicationId", applicationId));
        if (sample == null || StringUtils.isBlank(sample.getTopUnit())) {
            return 0;
        }
        Map<String, Object> filterMap = new HashMap<>();
        filterMap.put("taskAssigned", "S");
        filterMap.put("userCode", fromUserCode);
        filterMap.put("nodeState_in", new String[]{"N","P","W","S"});
        filterMap.put("applicationId", applicationId);
        filterMap.put("topUnit", sample.getTopUnit());
        List<NodeInstance> nodeInstances = nodeInstanceDao.listObjectsByProperties(filterMap);
        return innerMoveUserTaskTo(nodeInstances, fromUserCode, toUserCode, managerUser, moveDesc);
    }

    private int innerMoveUserTaskTo(List<NodeInstance> nodeInstIds, String fromUserCode, String toUserCode,
                                     UserInfo managerUser, String moveDesc) {
        int movedCount = 0;
        if (nodeInstIds != null && !nodeInstIds.isEmpty()) {
            List<String> fields = CollectionsOpt.createList("userCode","lastUpdateTime","lastUpdator");
            for (NodeInstance nodeInstance : nodeInstIds) {
                //将userCode指向新用户
                if (Strings.CS.equals(fromUserCode, nodeInstance.getUserCode()) &&
                        NodeInstance.TASK_ASSIGN_TYPE_STATIC.equals(nodeInstance.getTaskAssigned())) {
                    nodeInstance.setUserCode(toUserCode);
                    nodeInstance.setLastUpdateTime(DatetimeOpt.currentUtilDate());
                    nodeInstance.setLastUpdator(managerUser.getUserCode());
                    nodeInstanceDao.updateObject(fields, nodeInstance);
                    movedCount++;
                    //日志
                    FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInstance.getFlowInstId());
                    if(flowInst == null) continue;
                    OperationLog wfactlog = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
                                    managerUser.getUserCode(), nodeInstance,
                                    "任务从 " + fromUserCode + " 转移到" + toUserCode + ":" + moveDesc, null)
                            .application(flowInst.getApplicationId())
                            .module("workflow").method("updateNodeTask");//.loginIp(managerUser.getLoginIp());
                    OperationLogCenter.log(wfactlog);
                }
            }
        }
        return movedCount;
    }

    /**
     * 将 fromUserCode 所有任务 迁移 给 toUserCode
     *
     * @param nodeInstIds  任务节点结合
     * @param fromUserCode 任务属主
     * @param toUserCode   新的属主
     * @param moveDesc     迁移描述
     * @param managerUser  操作人员
     * @return 返回迁移的任务数
     */
    @Override
    @Transactional
    public int moveUserTaskTo(TaskMove taskMove, UserInfo managerUser){
        if (taskMove == null || StringUtils.isBlank(taskMove.getApplicationId())
                || StringUtils.isBlank(taskMove.getFromUser()) || StringUtils.isBlank(taskMove.getToUser())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "任务迁移参数不完整");
        }
        List<NodeInstance> nodeInstanceList = new ArrayList<>();
        if (taskMove.getNodeInstIds() == null || taskMove.getNodeInstIds().isEmpty()) {
            return 0;
        }
        for (String id : taskMove.getNodeInstIds()) {
            NodeInstance nodeInstance = nodeInstanceDao.getObjectById(id);
            if (nodeInstance != null) {
                FlowInstance flowInstance = flowInstanceDao.getObjectById(nodeInstance.getFlowInstId());
                if (flowInstance == null || !StringUtils.equals(taskMove.getApplicationId(), flowInstance.getApplicationId())) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "任务节点不属于指定应用");
                }
                nodeInstanceList.add(nodeInstance);
            }
        }
        if (nodeInstanceList.isEmpty()) {
            return 0;
        }
        if(!Strings.CS.equalsAny(taskMove.getTaskAssigned(),"D","S")){
            return innerMoveUserTaskTo(nodeInstanceList, taskMove.getFromUser(), taskMove.getToUser(), managerUser, taskMove.getMoveDesc());
        }

        List<String> fields = CollectionsOpt.createList("userCode","lastUpdateTime","lastUpdator",
                "taskAssigned", "unitCode", "roleType", "roleCode");
        int movedCount = 0;
        for (NodeInstance nodeInstance : nodeInstanceList) {
            //将userCode指向新用户
            if (Strings.CS.equals(taskMove.getFromUser(), nodeInstance.getUserCode())) {
                nodeInstance.setUserCode(taskMove.getToUser());
                nodeInstance.setTaskAssigned(taskMove.getTaskAssigned());
                nodeInstance.setUnitCode(taskMove.getUnitCode());
                nodeInstance.setRoleType(taskMove.getRoleType());
                nodeInstance.setRoleCode(taskMove.getRoleCode());
                nodeInstance.setLastUpdateTime(DatetimeOpt.currentUtilDate());
                nodeInstance.setLastUpdator(managerUser.getUserCode());
                nodeInstanceDao.updateObject(fields, nodeInstance);
                movedCount++;
                //日志
                FlowInstance flowInst = flowInstanceDao.getObjectById(nodeInstance.getFlowInstId());
                if(flowInst == null) continue;
                OperationLog wfactlog = FlowOptUtils.createActionLog(flowInst.getTopUnit(),
                                managerUser.getUserCode(), nodeInstance,
                                "任务重新分配:" + JSON.toJSONString(taskMove), null)
                        .application(flowInst.getApplicationId())
                        .module("workflow").method("updateNodeTask");//.loginIp(managerUser.getLoginIp());
                OperationLogCenter.log(wfactlog);
            }
        }

        return movedCount;
    }
}
