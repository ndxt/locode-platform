package net.locode.platform.workflow.service;

import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dto.TaskMove;

import java.util.Map;

/**
 * 任务迁移服务（从 FlowTaskManager 拆分）：将用户待办任务批量迁移给另一个用户。
 */
public interface FlowTaskTransferService {

    /**
     * 按租户迁移指定用户的全部静态分配待办任务。
     *
     * @param topUnit      所属租户
     * @param fromUserCode 任务属主
     * @param toUserCode   新的属主
     * @param managerUser  操作人员
     * @param moveDesc     迁移描述
     * @return 迁移的任务数量
     */
    int moveUserTaskTo(String topUnit, String fromUserCode, String toUserCode,
                       UserInfo managerUser, String moveDesc);

    /**
     * 按应用迁移指定用户的全部静态分配待办任务；租户由应用对应的流程实例推断。
     *
     * @param applicationId 应用 ID
     * @param fromUserCode  任务属主
     * @param toUserCode    新的属主
     * @param managerUser   操作人员
     * @param moveDesc      迁移描述
     * @return 迁移的任务数量
     */
    int moveUserTaskToByApp(String applicationId, String fromUserCode, String toUserCode,
                            UserInfo managerUser, String moveDesc);

    /**
     * 按自定义查询参数迁移指定用户的静态分配待办任务；参数中必须指定 topUnit。
     *
     * @param params       查询参数（至少包含 topUnit）
     * @param fromUserCode 任务属主
     * @param toUserCode   新的属主
     * @param managerUser  操作人员
     * @param moveDesc     迁移描述
     * @return 迁移的任务数量
     */
    int moveUserTaskTo(Map<String, Object> params, String fromUserCode, String toUserCode,
                       UserInfo managerUser, String moveDesc);

    /**
     * 按 TaskMove 描述迁移一组任务节点，支持静态/动态分配属性的覆写。
     *
     * @param taskMove    任务迁移描述
     * @param managerUser 操作人员
     * @return 迁移的任务数量
     */
    int moveUserTaskTo(TaskMove taskMove, UserInfo managerUser);
}
