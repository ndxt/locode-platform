package net.locode.platform.workflow.service;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.dto.UserTask;

import java.util.List;
import java.util.Map;

/**
 * 流程任务查询服务（从 FlowTaskManager 拆分）：节点操作人查询、用户待办/已办/单位待办等任务列表查询。
 */
public interface FlowTaskQueryService {

    /**
     * 获取节点的所有操作人员（静态分配直接返回，动态分配按角色+机构展开）。
     *
     * @param nodeInstId 节点实例id
     * @return 操作人员列表
     */
    List<UserTask> listNodeOperators(String nodeInstId);

    /**
     * 获取流程所有活动节点（正常状态）的任务列表。
     *
     * @param flowInstId 流程实例id
     * @return 操作人员列表
     */
    List<UserTask> listFlowActiveNodeOperators(String flowInstId);

    /**
     * 用户动态待办任务（按用户机构下的岗位/职务匹配）。
     */
    List<UserTask> listUserDynamicTask(Map<String, Object> searchColumn, PageDesc pageDesc);

    /**
     * 用户静态待办任务。
     */
    List<UserTask> listUserStaticTask(Map<String, Object> searchColumn, PageDesc pageDesc);

    /**
     * 用户被委派的待办任务（角色委托）。
     */
    List<UserTask> listUserGrantorTask(Map<String, Object> searchColumn, PageDesc pageDesc);

    /**
     * 用户静态 + 被委派的待办任务。
     */
    List<UserTask> listUserStaticAndGrantorTask(Map<String, Object> searchColumn, PageDesc pageDesc);

    /**
     * 用户全部待办任务（动态 + 静态 + 委派）。
     */
    List<UserTask> listUserAllTask(Map<String, Object> filterMap, PageDesc pageDesc);

    /**
     * 用户已办任务。
     */
    List<UserTask> listUserCompleteTasks(Map<String, Object> filterMap, PageDesc pageDesc);

    /**
     * 单位待办任务。
     */
    List<UserTask> listUnitTask(Map<String, Object> searchColumn, PageDesc pageDesc);
}
