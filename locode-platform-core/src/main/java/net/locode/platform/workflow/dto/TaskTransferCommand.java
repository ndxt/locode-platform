package net.locode.platform.workflow.dto;

import com.centit.support.common.ObjectException;
import lombok.Data;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.service.FlowTaskTransferService;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;

import java.util.List;
import java.util.Map;

/**
 * 任务迁移统一命令：将 {@link FlowTaskTransferService} 三个历史重载
 * （按应用 / 按过滤 Map / 按节点 ID 列表）归并为单一核心算法的输入载体。
 *
 * <p>{@code topUnit} 为可信上下文派生字段，不接受请求参数覆盖：
 * {@link SelectionMode#BY_APPLICATION}/{@link SelectionMode#BY_FILTER} 必填；
 * {@link SelectionMode#BY_NODE_IDS} 由节点归属的流程实例派生（逐节点校验应用归属）。</p>
 *
 * <p>{@code taskAssigned} 为 {@code D}/{@code S} 时表示迁移同时覆写目标分配属性
 * （unitCode/roleType/roleCode）；为 {@code null} 时仅迁移静态分配节点的基础属主字段。</p>
 */
@Data
public class TaskTransferCommand {

    /** 候选节点选择模式。 */
    public enum SelectionMode {
        /** 按应用 + 租户加载该用户全部静态待办。 */
        BY_APPLICATION,
        /** 按调用方提供的白名单过滤 Map 加载（DDE 入口）。 */
        BY_FILTER,
        /** 按指定节点实例 ID 列表逐个加载并校验应用归属（Controller 入口）。 */
        BY_NODE_IDS
    }

    private String topUnit;
    private String applicationId;
    private SelectionMode selectionMode;
    /** BY_NODE_IDS 模式的节点实例 ID 列表。 */
    private List<String> nodeInstIds;
    /** BY_FILTER 模式的额外白名单过滤参数（不含 topUnit，由本命令提供）。 */
    private Map<String, Object> filterMap;

    private String fromUser;
    private String toUser;
    private UserInfo managerUser;
    private String moveDesc;

    /** 目标分配类型 D/S；null 表示仅迁移静态分配节点。 */
    private String taskAssigned;
    private String unitCode;
    private String roleType;
    private String roleCode;

    public static TaskTransferCommand byApplication(String topUnit, String applicationId,
                                                    String fromUser, String toUser,
                                                    UserInfo managerUser, String moveDesc) {
        TaskTransferCommand command = new TaskTransferCommand();
        command.selectionMode = SelectionMode.BY_APPLICATION;
        command.topUnit = topUnit;
        command.applicationId = applicationId;
        command.fromUser = fromUser;
        command.toUser = toUser;
        command.managerUser = managerUser;
        command.moveDesc = moveDesc;
        return command;
    }

    public static TaskTransferCommand byFilter(String topUnit, Map<String, Object> filterMap,
                                               String fromUser, String toUser,
                                               UserInfo managerUser, String moveDesc) {
        TaskTransferCommand command = new TaskTransferCommand();
        command.selectionMode = SelectionMode.BY_FILTER;
        command.topUnit = topUnit;
        command.filterMap = filterMap;
        command.fromUser = fromUser;
        command.toUser = toUser;
        command.managerUser = managerUser;
        command.moveDesc = moveDesc;
        return command;
    }

    public static TaskTransferCommand byNodeIds(String applicationId, List<String> nodeInstIds,
                                                TaskTransfer taskMove, UserInfo managerUser) {
        TaskTransferCommand command = new TaskTransferCommand();
        command.selectionMode = SelectionMode.BY_NODE_IDS;
        command.applicationId = applicationId;
        command.nodeInstIds = nodeInstIds;
        command.fromUser = taskMove.getFromUser();
        command.toUser = taskMove.getToUser();
        command.managerUser = managerUser;
        command.moveDesc = taskMove.getMoveDesc();
        command.taskAssigned = taskMove.getTaskAssigned();
        command.unitCode = taskMove.getUnitCode();
        command.roleType = taskMove.getRoleType();
        command.roleCode = taskMove.getRoleCode();
        return command;
    }

    /**
     * 校验命令完整性：用户非空、来源与目标不同、模式与必填字段匹配。
     * 校验失败抛 {@link ObjectException}，整批不更新（fail-fast）。
     */
    public void validate() {
        if (selectionMode == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.task_transfer_mode_required"));
        }
        if (StringUtils.isBlank(fromUser)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.task_transfer_from_user_required"));
        }
        if (StringUtils.isBlank(toUser)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.task_transfer_to_user_required"));
        }
        if (Strings.CS.equals(fromUser, toUser)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.task_transfer_same_user"));
        }
        if (managerUser == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.task_transfer_manager_required"));
        }
        if (selectionMode != SelectionMode.BY_NODE_IDS && StringUtils.isBlank(topUnit)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.task_transfer_topunit_required"));
        }
        if (selectionMode == SelectionMode.BY_APPLICATION && StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.task_transfer_application_required"));
        }
        if (selectionMode == SelectionMode.BY_NODE_IDS) {
            if (StringUtils.isBlank(applicationId)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("workflow.611.task_transfer_application_required"));
            }
            if (nodeInstIds == null || nodeInstIds.isEmpty()) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("workflow.611.task_transfer_node_list_required"));
            }
        }
    }
}
