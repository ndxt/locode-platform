package net.locode.platform.workflow.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.userunitengine.SysUserFilterEngine;
import net.locode.platform.framework.userunitengine.SystemUserUnitFilterCalcContext;
import net.locode.platform.framework.userunitengine.UserUnitFilterCalcContext;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.workflow.commons.FlowTaskQueryCondition;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.dao.UserTaskListDao;
import net.locode.platform.workflow.dto.UserTask;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowTaskQueryService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.*;

/**
 * 流程任务查询服务实现：节点操作人查询、用户待办/已办/单位待办等任务列表查询。
 *
 * <p>所有 Map 入口在 Service 边界统一经 {@link FlowTaskQueryCondition} 强制校验可信租户，
 * 空租户一律抛 {@code DATA_VALIDATE_ERROR}，不依赖调用方自觉注入。</p>
 */
@Service
public class FlowTaskQueryServiceImpl implements FlowTaskQueryService {

    @Autowired
    private UserTaskListDao userTaskListDao;

    @Autowired
    private FlowInstanceDao flowInstanceDao;

    @Autowired
    private NodeInstanceDao nodeInstanceDao;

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
        //动态分配的任务：从流程实例派生可信租户，实体不存在则返回原任务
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
        FlowTaskQueryCondition condition = FlowTaskQueryCondition.fromMap(searchColumn);
        String topUnit = condition.requireTopUnit();
        String userCode = condition.getUserCode();
        if (StringUtils.isBlank(userCode)) {
            return Collections.emptyList();
        }
        UserUnitFilterCalcContext context = new SystemUserUnitFilterCalcContext(topUnit);
        //动态任务
        //1.找到用户所有机构下的岗位和职务
        List<UserUnit> iUserUnits = context.listUserUnits(userCode);
        List<UserTask> result = userTaskListDao.listUserDynamicTask(iUserUnits, condition.toFilterMap(), pageDesc);
        return result == null ? Collections.emptyList() : result;
    }

    @Override
    public List<UserTask> listUserStaticTask(Map<String, Object> searchColumn, PageDesc pageDesc) {
        FlowTaskQueryCondition condition = FlowTaskQueryCondition.fromMap(searchColumn);
        condition.requireTopUnit();
        List<UserTask> result = userTaskListDao.listUserStaticTask(condition.toFilterMap(), pageDesc);
        return result == null ? Collections.emptyList() : result;
    }

    @Override
    public List<UserTask> listUserGrantorTask(Map<String, Object> searchColumn, PageDesc pageDesc) {
        FlowTaskQueryCondition condition = FlowTaskQueryCondition.fromMap(searchColumn);
        condition.requireTopUnit();
        List<UserTask> result = userTaskListDao.listUserGrantorTask(condition.toFilterMap(), pageDesc);
        return result == null ? Collections.emptyList() : result;
    }

    @Override
    public List<UserTask> listUserStaticAndGrantorTask(Map<String, Object> searchColumn, PageDesc pageDesc) {
        FlowTaskQueryCondition condition = FlowTaskQueryCondition.fromMap(searchColumn);
        condition.requireTopUnit();
        List<UserTask> result = userTaskListDao.listUserStaticAndGrantorTask(condition.toFilterMap(), pageDesc);
        return result == null ? Collections.emptyList() : result;
    }

    @Override
    public List<UserTask> listUserAllTask(Map<String, Object> filterMap, PageDesc pageDesc) {
        FlowTaskQueryCondition condition = FlowTaskQueryCondition.fromMap(filterMap);
        String topUnit = condition.requireTopUnit();
        String userCode = condition.getUserCode();
        if (StringUtils.isBlank(userCode)) {
            return Collections.emptyList();
        }
        UserUnitFilterCalcContext context = new SystemUserUnitFilterCalcContext(topUnit);
        //动态任务
        //1.找到用户所有机构下的岗位和职务
        List<UserUnit> iUserUnits = context.listUserUnits(userCode);
        //动态任务的机构/岗位匹配参数，由 Service 注入到过滤 Map（与 DAO 的 buildDynamicTaskSql 对应）
        Map<String, Object> filter = condition.toFilterMap();
        int count = iUserUnits.size();
        for (int i = 0; i < count; i++) {
            UserUnit iUserUnit = iUserUnits.get(i);
            filter.put("userUnitCode" + i, iUserUnit.getUnitCode());
            filter.put("userStation" + i, iUserUnit.getUserStation());
        }
        List<UserTask> result = userTaskListDao.listUserAllTask(iUserUnits, filter, pageDesc);
        return result == null ? Collections.emptyList() : result;
    }

    @Override
    public List<UserTask> listUserCompleteTasks(Map<String, Object> filterMap, PageDesc pageDesc) {
        FlowTaskQueryCondition condition = FlowTaskQueryCondition.fromMap(filterMap);
        condition.requireTopUnit();
        Map<String, Object> filter = condition.toFilterMap();
        // R-D2 归档口径（L1 修复）：默认排除归档实例；显式 includeArchived=true 时查全量（管理端查档）
        if (!"true".equalsIgnoreCase(String.valueOf(filter.get("includeArchived")))) {
            filter.put("excludeArchived", Boolean.TRUE);
        } else {
            filter.remove("includeArchived");
        }
        Object nodeCodes = filter.get("nodeCodes");
        if (nodeCodes != null) {
            filter.put("nodeCodes", nodeCodes.toString().split(","));
        }
        List<UserTask> result = userTaskListDao.listUserCompletedTask(filter, pageDesc);
        return result == null ? Collections.emptyList() : result;
    }

    @Override
    public List<UserTask> listUnitTask(Map<String, Object> searchColumn, PageDesc pageDesc) {
        FlowTaskQueryCondition condition = FlowTaskQueryCondition.fromMap(searchColumn);
        condition.requireTopUnit();
        List<UserTask> result = userTaskListDao.listUnitTask(condition.toFilterMap(), pageDesc);
        return result == null ? Collections.emptyList() : result;
    }
}
