package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import lombok.extern.slf4j.Slf4j;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dto.TaskMove;
import net.locode.platform.workflow.dto.UserTask;
import net.locode.platform.workflow.po.RoleRelegate;
import net.locode.platform.workflow.service.FlowTaskDelegationService;
import net.locode.platform.workflow.service.FlowTaskManager;
import net.locode.platform.workflow.service.FlowTaskQueryService;
import net.locode.platform.workflow.service.FlowTaskTransferService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

/**
 * @author codefan@sina.com
 * @description 角色委托、任务转移、待办和任务列表 —— Facade，具体实现已拆分至：
 *              {@link FlowTaskQueryService}（查询）、
 *              {@link FlowTaskDelegationService}（角色委托）、
 *              {@link FlowTaskTransferService}（任务迁移）。
 * @create 2021-05-24 16:27
 */
@Service
@Slf4j
public class FlowTaskManagerImpl implements FlowTaskManager {

    @Autowired
    private FlowTaskQueryService flowTaskQueryService;
    @Autowired
    private FlowTaskDelegationService flowTaskDelegationService;
    @Autowired
    private FlowTaskTransferService flowTaskTransferService;

    /**
     * 获取节点的所有操作人员
     *
     * @param nodeInstId 节点实例id
     * @return 操作人员
     */
    @Override
    public List<UserTask> listNodeOperators(String nodeInstId) {
        return flowTaskQueryService.listNodeOperators(nodeInstId);
    }


    /**
     * 获取流程所有活动节点的任务列表
     *
     * @param flowInstId 流程实例id
     * @return 操作人员
     */
    @Override
    public List<UserTask> listFlowActiveNodeOperators(String flowInstId) {
        return flowTaskQueryService.listFlowActiveNodeOperators(flowInstId);
    }

    @Override
    public List<UserTask> listUserDynamicTask(Map<String, Object> searchColumn, PageDesc pageDesc) {
        return flowTaskQueryService.listUserDynamicTask(searchColumn, pageDesc);
    }


    @Override
    public List<UserTask> listUserStaticTask(Map<String, Object> searchColumn, PageDesc pageDesc) {
        return flowTaskQueryService.listUserStaticTask(searchColumn, pageDesc);
    }

    @Override
    public List<UserTask> listUserGrantorTask(Map<String, Object> searchColumn, PageDesc pageDesc) {
        return flowTaskQueryService.listUserGrantorTask(searchColumn, pageDesc);
    }


    @Override
    public List<UserTask> listUserStaticAndGrantorTask(Map<String, Object> searchColumn, PageDesc pageDesc) {
        return flowTaskQueryService.listUserStaticAndGrantorTask(searchColumn, pageDesc);
    }


    @Override
    public List<UserTask> listUserAllTask(Map<String, Object> filterMap, PageDesc pageDesc) {
        return flowTaskQueryService.listUserAllTask(filterMap, pageDesc);
    }

    @Override
    public List<UserTask> listUserCompleteTasks(Map<String, Object> filterMap, PageDesc pageDesc) {
        return flowTaskQueryService.listUserCompleteTasks(filterMap, pageDesc);
    }

    @Override
    public List<UserTask> listUnitTask(Map<String, Object> searchColumn, PageDesc pageDesc) {
        return flowTaskQueryService.listUnitTask(searchColumn, pageDesc);
    }

    @Override
    @Transactional
    public void saveRelegate(RoleRelegate roleRelegate) {
        flowTaskDelegationService.saveRelegate(roleRelegate);
    }

    @Override
    @Transactional
    public void updateRelegate(RoleRelegate roleRelegate) {
        flowTaskDelegationService.updateRelegate(roleRelegate);
    }

    @Override
    public JSONArray listRelegateListByUser(Map<String, Object> filterMap, PageDesc pageDesc) {
        return flowTaskDelegationService.listRelegateListByUser(filterMap, pageDesc);
    }

    //审批角色列表
    @Override
    public List<RoleRelegate> listRoleRelegates(Map<String, Object> filterMap, PageDesc pageDesc) {
        return flowTaskDelegationService.listRoleRelegates(filterMap, pageDesc);
    }

    @Override
    public void deleteRoleRelegate(String topUnit, String relegateNo) {
        flowTaskDelegationService.deleteRoleRelegate(topUnit, relegateNo);
    }

    @Override
    public void changeRelegateValid(RoleRelegate roleRelegate) {
        flowTaskDelegationService.changeRelegateValid(roleRelegate);
    }

    @Override
    public void batchRelegateByModule(RoleRelegate roleRelegate, String relateType, List<String> moduleIds) {
        flowTaskDelegationService.batchRelegateByModule(roleRelegate, relateType, moduleIds);
    }

    @Override
    public RoleRelegate getRoleRelegateById(String relegateNo) {
        return flowTaskDelegationService.getRoleRelegateById(relegateNo);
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
        return flowTaskTransferService.moveUserTaskTo(topUnit, fromUserCode, toUserCode, managerUser, moveDesc);
    }

    @Override
    @Transactional
    public int moveUserTaskTo(Map<String, Object> params, String fromUserCode, String toUserCode, UserInfo managerUser, String moveDesc){
        return flowTaskTransferService.moveUserTaskTo(params, fromUserCode, toUserCode, managerUser, moveDesc);
    }

    @Override
    @Transactional
    public int moveUserTaskToByApp(String applicationId, String fromUserCode, String toUserCode,
                                  UserInfo managerUser, String moveDesc) {
        return flowTaskTransferService.moveUserTaskToByApp(applicationId, fromUserCode, toUserCode, managerUser, moveDesc);
    }

    /**
     * 将 fromUserCode 所有任务 迁移 给 toUserCode
     *
     * @param taskMove     任务迁移描述
     * @param managerUser  操作人员
     * @return 返回迁移的任务数
     */
    @Override
    @Transactional
    public int moveUserTaskTo(TaskMove taskMove, UserInfo managerUser){
        return flowTaskTransferService.moveUserTaskTo(taskMove, managerUser);
    }
}
