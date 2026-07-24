package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.userunitengine.SysUserFilterEngine;
import net.locode.platform.framework.userunitengine.SystemUserUnitFilterCalcContext;
import net.locode.platform.framework.userunitengine.UserUnitFilterCalcContext;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.dao.RoleRelegateDao;
import net.locode.platform.workflow.dao.UserTaskListDao;
import net.locode.platform.workflow.dto.TaskMove;
import net.locode.platform.workflow.dto.UserTask;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.po.RoleRelegate;
import net.locode.platform.workflow.service.FlowTaskManager;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * @author codefan@sina.com
 * @description 角色委托、任务转移、待办和任务列表
 * @create 2021-05-24 16:27
 */
@Service
@Slf4j
public class FlowTaskManagerImpl implements FlowTaskManager {

    @Autowired
    private RoleRelegateDao roleRelegateDao;
    @Autowired
    FlowInstanceDao flowInstanceDao;
    @Autowired
    NodeInstanceDao nodeInstanceDao;
    @Autowired
    private UserTaskListDao userTaskListDao;
    /**
     * 获取节点的所有操作人员
     *
     * @param nodeInstId 节点实例id
     * @return 操作人员
     */
    @Override
    public List<UserTask> listNodeOperators(String nodeInstId) {
        UserTask userTask = userTaskListDao.getNodeTaskInfo(nodeInstId);
        if (userTask == null) {
            return Collections.emptyList();
        }
        //静态分配任务，或者已经完成的任务 直接返回
        if (NodeInstance.TASK_ASSIGN_TYPE_STATIC.equals(userTask.getTaskAssigned()) ||
                ! NodeInstance.NODE_STATE_NORMAL.equals(userTask.getInstState())) {
            return CollectionsOpt.createList(userTask);
        }
        //动态分配的任务
        FlowInstance flowInst = flowInstanceDao.getObjectById(userTask.getFlowInstId());
        if(flowInst == null) return CollectionsOpt.createList(userTask);
        UnitInfo ui;
        if(StringUtils.isBlank(userTask.getUnitCode())){
            ui = CodeRepositoryUtil.getUnitInfoByCode(flowInst.getTopUnit(), flowInst.getUnitCode());
        } else {
            //获取租户
            ui = CodeRepositoryUtil.getUnitInfoByCode(flowInst.getTopUnit(), userTask.getUnitCode());
        }
        if(ui == null) return CollectionsOpt.createList(userTask);
        UserUnitFilterCalcContext context = new SystemUserUnitFilterCalcContext(ui.getTopUnit());
        Set<String> optUsers = SysUserFilterEngine.getUsersByRoleAndUnit(context,
                SysUserFilterEngine.ROLE_TYPE_GW, userTask.getRoleCode(), userTask.getUnitCode());
        if (optUsers.isEmpty()) {
            return Collections.emptyList();
        }
        List<UserTask> userTaskList = new ArrayList<>(optUsers.size());
        for (String userCode : optUsers) {
            UserTask ut = new UserTask();
            ut.copy(userTask);
            ut.setUserCode(userCode);
            userTaskList.add(ut);
        }
        return userTaskList;
    }


    /**
     * 获取流程所有活动节点的任务列表
     *
     * @param flowInstId 流程实例id
     * @return 操作人员
     */
    @Override
    public List<UserTask> listFlowActiveNodeOperators(String flowInstId) {
        List<NodeInstance> nodeInsts = nodeInstanceDao.listNodeInstByState(flowInstId, NodeInstance.NODE_STATE_NORMAL);
        if (nodeInsts == null || nodeInsts.isEmpty()) {
            return Collections.emptyList();
        }
        List<UserTask> userTasks = new ArrayList<>(nodeInsts.size() * 4);
        for (NodeInstance ni : nodeInsts) {
            List<UserTask> uts = this.listNodeOperators(ni.getNodeInstId());
            if (uts != null) {
                userTasks.addAll(uts);
            }
        }
        return userTasks;
    }

    @Override
    public List<UserTask> listUserDynamicTask(Map<String, Object> searchColumn, PageDesc pageDesc) {
        String userCode = StringBaseOpt.castObjectToString(searchColumn.get("userCode"));
        if (StringUtils.isBlank(userCode)) {
            return Collections.emptyList();
        }
        String topUnit = StringBaseOpt.castObjectToString(searchColumn.get("topUnit"));
        UserUnitFilterCalcContext context = new SystemUserUnitFilterCalcContext(topUnit);
        //动态任务
        //1.找到用户所有机构下的岗位和职务
        List<UserUnit> iUserUnits = context.listUserUnits(userCode);
        List<UserTask> result = userTaskListDao.listUserDynamicTask(iUserUnits, searchColumn, pageDesc);
        return result == null ? Collections.emptyList() : result;
    }


    @Override
    public List<UserTask> listUserStaticTask(Map<String, Object> searchColumn, PageDesc pageDesc) {
        List<UserTask> result = userTaskListDao.listUserStaticTask(searchColumn, pageDesc);
        return result == null ? Collections.emptyList() : result;
    }

    @Override
    public List<UserTask> listUserGrantorTask(Map<String, Object> searchColumn, PageDesc pageDesc) {
        List<UserTask> result = userTaskListDao.listUserGrantorTask(searchColumn, pageDesc);
        return result == null ? Collections.emptyList() : result;
    }


    @Override
    public List<UserTask> listUserStaticAndGrantorTask(Map<String, Object> searchColumn, PageDesc pageDesc) {
        List<UserTask> result = userTaskListDao.listUserStaticAndGrantorTask(searchColumn, pageDesc);
        return result == null ? Collections.emptyList() : result;
    }


    @Override
    public List<UserTask> listUserAllTask(Map<String, Object> filterMap, PageDesc pageDesc) {
        String userCode = StringBaseOpt.castObjectToString(filterMap.get("userCode"));
        if (StringUtils.isBlank(userCode)) {
            return Collections.emptyList();
        }
        String topUnit = StringBaseOpt.castObjectToString(filterMap.get("topUnit"));
        UserUnitFilterCalcContext context = new SystemUserUnitFilterCalcContext(topUnit);
        //动态任务
        //1.找到用户所有机构下的岗位和职务
        List<UserUnit> iUserUnits = context.listUserUnits(userCode);
        int count = iUserUnits.size();
        for (int i = 0; i < count; i++) {
            UserUnit iUserUnit = iUserUnits.get(i);
            filterMap.put("userUnitCode" + i, iUserUnit.getUnitCode());
            filterMap.put("userStation" + i, iUserUnit.getUserStation());
        }
        List<UserTask> result = userTaskListDao.listUserAllTask(iUserUnits, filterMap, pageDesc);
        return result == null ? Collections.emptyList() : result;
    }

    @Override
    public List<UserTask> listUserCompleteTasks(Map<String, Object> filterMap, PageDesc pageDesc) {
        Object nodeCodes = filterMap.get("nodeCodes");
        if (nodeCodes != null) {
            filterMap.put("nodeCodes", nodeCodes.toString().split(","));
        }
        List<UserTask> result = userTaskListDao.listUserCompletedTask(filterMap, pageDesc);
        return result == null ? Collections.emptyList() : result;
    }

    @Override
    public List<UserTask> listUnitTask(Map<String, Object> searchColumn, PageDesc pageDesc) {
        List<UserTask> result = userTaskListDao.listUnitTask(searchColumn, pageDesc);
        return result == null ? Collections.emptyList() : result;
    }


    private void pretreatment(RoleRelegate roleRelegate) {
        if (roleRelegate.getRelegateTime() == null) {
            roleRelegate.setRelegateTime(DatetimeOpt.currentUtilDate());
        }
        if (StringUtils.isBlank(roleRelegate.getRoleType() )) {
            if(StringUtils.isBlank(roleRelegate.getModuleId())) {
                roleRelegate.setRoleType("XZ");
            } else {
                roleRelegate.setRoleType("OP");
                roleRelegate.setRoleCode(null);
                roleRelegate.setUnitCode(null);
            }
        } else {
            roleRelegate.setModuleId(null);
        }
        if (roleRelegate.getRelegateStatus() == null) {
            roleRelegate.setRelegateStatus("T");
        }
    }
    @Override
    @Transactional
    public void saveRelegate(RoleRelegate roleRelegate) {
        pretreatment(roleRelegate);
        roleRelegate.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        roleRelegateDao.saveObject(roleRelegate);
    }

    @Override
    @Transactional
    public void updateRelegate(RoleRelegate roleRelegate) {
        assertRelegateTenant(roleRelegate);
        pretreatment(roleRelegate);
        roleRelegate.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        roleRelegateDao.updateObject(new String[]{
            "grantor", "grantee", "relegateStatus", "roleType", "roleCode",
            "unitCode", "moduleId", "expireTime", "relegateTime", "grantDesc",
            "lastUpdator", "lastUpdateTime", "topUnit"
        }, roleRelegate);
    }

    @Override
    public JSONArray listRelegateListByUser(Map<String, Object> filterMap, PageDesc pageDesc) {
        String topUnit = filterMap == null ? null : StringBaseOpt.castObjectToString(filterMap.get("topUnit"));
        if (StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "委托查询必须指定租户");
        }
        JSONArray relegateList = roleRelegateDao.listRelegateListByUser(filterMap, pageDesc);
        if(relegateList!=null && !relegateList.isEmpty()){
            for(Object obj : relegateList){
                if(obj instanceof JSONObject jsonObject){
                    String unitCode = jsonObject.getString("unitCode");
                    if(StringUtils.isNotBlank(unitCode)){
                        jsonObject.put("unitName",
                            CodeRepositoryUtil.getValue(topUnit, CodeRepositoryUtil.UNIT_CODE_TAG, unitCode, "zh_CN"));
                    }

                    String roleCode = jsonObject.getString("roleCode");
                    if(StringUtils.isNotBlank(roleCode) && StringUtils.isNotBlank(topUnit)){
                        jsonObject.put("roleName",
                            CodeRepositoryUtil.getValue(topUnit,
                                    topUnit+"-RT", roleCode, "zh_CN"));
                    }
                }
            }
        }
        return relegateList == null ? new JSONArray() : relegateList;
    }

    //审批角色列表
    @Override
    public List<RoleRelegate> listRoleRelegates(Map<String, Object> filterMap, PageDesc pageDesc) {
        if (filterMap == null || StringUtils.isBlank(StringBaseOpt.castObjectToString(filterMap.get("topUnit")))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "委托查询必须指定租户");
        }
        List<RoleRelegate> result = roleRelegateDao.listObjectsByProperties(filterMap, pageDesc);
        return result == null ? Collections.emptyList() : result;
    }

    @Override
    public void deleteRoleRelegate(String topUnit, String relegateNo) {
        RoleRelegate roleRelegate = roleRelegateDao.getObjectById(relegateNo);
        if (roleRelegate == null) {
            return;
        }
        if (StringUtils.isBlank(topUnit) || !StringUtils.equals(topUnit, roleRelegate.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "委托记录不属于当前租户");
        }
        roleRelegateDao.deleteObjectById(relegateNo);
    }

    @Override
    public void changeRelegateValid(RoleRelegate roleRelegate) {
        String valid = roleRelegate.getRelegateStatus();
        RoleRelegate relegate = roleRelegateDao.getObjectById(roleRelegate.getRelegateId());
        if(relegate == null) return;
        if (StringUtils.isBlank(roleRelegate.getTopUnit())
                || !StringUtils.equals(roleRelegate.getTopUnit(), relegate.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "委托记录不属于当前租户");
        }
        String isValid = relegate.getRelegateStatus();
        if (!isValid.equalsIgnoreCase(valid)) {
            relegate.setRelegateStatus(valid);
            relegate.setLastUpdateTime(DatetimeOpt.currentUtilDate());
            roleRelegateDao.updateObject(new String[]{"relegateStatus", "lastUpdateTime"},relegate);
        }
    }

    @Override
    public void batchRelegateByModule(RoleRelegate roleRelegate, String relateType, List<String> moduleIds) {
        roleRelegateDao.deleteOptRelegate(roleRelegate.getTopUnit(),
            roleRelegate.getGrantor(), roleRelegate.getGrantee());
        if("all".equalsIgnoreCase(relateType)){
            roleRelegate.setModuleId(null);
            roleRelegate.setRelegateId(UuidOpt.getUuidAsString22());
            roleRelegateDao.saveObject(roleRelegate);
        } else {
            for(String moduleId : moduleIds){
                roleRelegate.setModuleId(moduleId);
                roleRelegate.setRelegateId(UuidOpt.getUuidAsString22());
                roleRelegateDao.saveObject(roleRelegate);
            }
        }
    }

    @Override
    public RoleRelegate getRoleRelegateById(String relegateNo) {
        return roleRelegateDao.getObjectById(relegateNo);
    }

    private void assertRelegateTenant(RoleRelegate roleRelegate) {
        if (roleRelegate == null || StringUtils.isBlank(roleRelegate.getRelegateId())
                || StringUtils.isBlank(roleRelegate.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "委托参数缺少租户或委托 ID");
        }
        RoleRelegate existing = roleRelegateDao.getObjectById(roleRelegate.getRelegateId());
        if (existing == null || !StringUtils.equals(roleRelegate.getTopUnit(), existing.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "委托记录不属于当前租户");
        }
    }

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
