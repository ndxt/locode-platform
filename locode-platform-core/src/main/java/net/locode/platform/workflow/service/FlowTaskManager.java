package net.locode.platform.workflow.service;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dto.TaskMove;
import net.locode.platform.workflow.dto.UserTask;
import net.locode.platform.workflow.po.RoleRelegate;

import java.util.List;
import java.util.Map;

/**
 * 任务委托、任务移交、（待办获取）
 * @author codefan@sina.com
 * created 2025-10-24 16:26
 */
public interface FlowTaskManager {

    //-------------------------用户待办接口---------------------------------------
    //任务类表查看

    /**
     * 获取节点的所有操作人员
     *
     * @param nodeInstId 节点实例id
     * @return 操作人员
     */
    List<UserTask> listNodeOperators(String nodeInstId);


    /**
     * 获取流程所有活动节点的任务列表
     *
     * @param flowInstId 流程实例id
     * @return 操作人员
     */
    List<UserTask> listFlowActiveNodeOperators(String flowInstId);

    /**
     * 获取动态待办
     *
     * @param searchColumn 查询参数，必须包括用户编号userCode
     * @param pageDesc     分页信息
     * @return 获取待办列表 这里指动态代办
     */
    List<UserTask> listUserDynamicTask(Map<String, Object> searchColumn, PageDesc pageDesc);


    /**
     * 根据条件查询用户静态待办，包括flowInstId，flowOptTag
     *
     * @param searchColumn 查询参数，必须包括用户编号userCode
     * @param pageDesc     分页信息
     * @return 获取待办列表 这里指静态待办
     */
    List<UserTask> listUserStaticTask(Map<String, Object> searchColumn, PageDesc pageDesc);


    /**
     * 根据条件查询用户被授权的代码
     *
     * @param searchColumn 查询参数，必须包括用户编号userCode
     * @param pageDesc     分页信息
     * @return 获取待办列表 这里指静态代办
     */
    List<UserTask> listUserGrantorTask(Map<String, Object> searchColumn, PageDesc pageDesc);
    /**
     * 根据条件查询静态待办和被授权的待办
     *
     * @param searchColumn 查询参数，必须包括用户编号userCode
     * @param pageDesc     分页信息
     * @return 获取待办列表 这里指静态待办
     */
    List<UserTask> listUserStaticAndGrantorTask(Map<String, Object> searchColumn, PageDesc pageDesc);


    /**
     * 查看某一个用户所有的待办，并且分页
     *
     * @param searchColumn 查询参数，必须包括用户编号userCode
     * @param pageDesc     分页信息
     * @return 用户任务列表
     */
    List<UserTask> listUserAllTask(Map<String, Object> searchColumn, PageDesc pageDesc);

    /**
     * 查看某一个用户所有的已办，并且分页
     *
     * @param filterMap 过滤条件
     * @param pageDesc  分页信息
     * @return 用户任务列表
     */
    List<UserTask> listUserCompleteTasks(Map<String, Object> filterMap, PageDesc pageDesc);

    /**
     * 查看机构下的待办，并且分页
     *
     * @param searchColumn 查询参数
     * @param pageDesc     分页信息
     * @return 机构待办列表
     */
    List<UserTask> listUnitTask(Map<String, Object> searchColumn, PageDesc pageDesc);

    // ---------节点任务委托--------------------
    /**
     * 保存角色委托信息
     * @param roleRelegate 角色委托对象，包含委托的相关信息
     */
    void saveRelegate(RoleRelegate roleRelegate);

    /**
     * 更新角色委托信息
     * @param roleRelegate 角色委托对象，包含需要更新的委托信息
     */
    void updateRelegate(RoleRelegate roleRelegate);

    /**
     * 根据用户条件查询委托列表
     * @param filterMap 过滤条件映射，包含查询所需的条件参数
     * @param pageDesc 分页描述对象，包含分页信息
     * @return 返回符合查询条件的委托信息列表的JSONArray格式
     */
    JSONArray listRelegateListByUser(Map<String, Object> filterMap, PageDesc pageDesc);

    /**
     * 查询角色委托列表
     * @param filterMap 过滤条件映射，包含查询所需的条件参数
     * @param pageDesc 分页描述对象，包含分页信息
     * @return 返回符合查询条件的角色委托对象列表
     */
    List<RoleRelegate> listRoleRelegates(Map<String, Object> filterMap, PageDesc pageDesc);

    /**
     * 删除角色委托
     * @param relegateNo 委托编号，用于唯一标识需要删除的委托记录
     */
    void deleteRoleRelegate(String relegateNo);

    /**
     * 更改委托有效性状态
     * @param roleRelegate 角色委托对象，包含需要更改状态的委托信息
     */
    void changeRelegateValid(RoleRelegate roleRelegate);

    /**
     * 按模块批量委托
     * @param roleRelegate 角色委托对象，包含委托的基本信息
     * @param relateType 关联类型，指定委托的类型或范围
     * @param moduleIds 模块ID列表，指定需要进行委托的模块集合
     */
    void batchRelegateByModule(RoleRelegate roleRelegate, String relateType, List<String> moduleIds);


    /**
     * @param relegateNo 委托编号
     * @return 角色委托信息
     */
    RoleRelegate getRoleRelegateById(String relegateNo);

    // ---------节点任务迁移--------------------

    /**
     * 将 fromUserCode 所有任务 迁移 给 toUserCode
     *
     * @param topUnit      所属租户
     * @param fromUserCode 任务属主
     * @param toUserCode   新的属主
     * @param moveDesc     迁移描述
     * @param managerUser  操作人员
     * @return 返回迁移的任务数
     */
    int moveUserTaskTo(String topUnit, String fromUserCode, String toUserCode,
                       UserInfo managerUser, String moveDesc);

    /**
     * 将 fromUserCode 所有任务 迁移 给 toUserCode
     *
     * @param applicationId         所属租户
     * @param fromUserCode 任务属主
     * @param toUserCode   新的属主
     * @param moveDesc     迁移描述
     * @param managerUser  操作人员
     * @return 返回迁移的任务数
     */
    int moveUserTaskToByOs(String applicationId, String fromUserCode, String toUserCode,
                           UserInfo managerUser, String moveDesc);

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
    int moveUserTaskTo(List<String> nodeInstIds, String fromUserCode, String toUserCode,
                       UserInfo managerUser, String moveDesc);

    /**
     * 将 fromUserCode 所有任务 迁移 给 toUserCode
     *
     * @param params       过滤条件
     * @param fromUserCode 任务属主
     * @param toUserCode   新的属主
     * @param moveDesc     迁移描述
     * @param managerUser  操作人员
     */
    void moveUserTaskTo(Map<String, Object> params, String fromUserCode, String toUserCode, UserInfo managerUser, String moveDesc);


    int moveUserTaskTo(TaskMove taskMove, UserInfo managerUser);

}
