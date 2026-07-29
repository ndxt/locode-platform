package net.locode.platform.workflow.dto;

import com.centit.support.common.ObjectException;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 任务迁移命令校验测试：来源/目标用户约束、模式与必填字段匹配。
 */
class TaskTransferCommandTest {

    @Test
    void validate_rejectsSameFromAndToUser() {
        TaskTransferCommand command = TaskTransferCommand.byApplication("t1", "app1", "u1", "u1", manager(), "d");
        ObjectException error = assertThrows(ObjectException.class, command::validate);
        assertTrue(error.getMessage().contains("相同"));
    }

    @Test
    void validate_rejectsBlankTopUnitForNonNodeIdsMode() {
        TaskTransferCommand command = TaskTransferCommand.byFilter("  ", null, "u1", "u2", manager(), "d");
        assertThrows(ObjectException.class, command::validate);
    }

    @Test
    void validate_rejectsBlankApplicationIdForApplicationMode() {
        TaskTransferCommand command = TaskTransferCommand.byApplication("t1", "  ", "u1", "u2", manager(), "d");
        assertThrows(ObjectException.class, command::validate);
    }

    @Test
    void validate_rejectsEmptyNodeInstIdsForNodeIdsMode() {
        TaskTransfer taskMove = new TaskTransfer();
        taskMove.setFromUser("u1");
        taskMove.setToUser("u2");
        TaskTransferCommand command = TaskTransferCommand.byNodeIds("app1", List.of(), taskMove, manager());
        assertThrows(ObjectException.class, command::validate);
    }

    @Test
    void validate_rejectsNullManager() {
        TaskTransferCommand command = TaskTransferCommand.byApplication("t1", "app1", "u1", "u2", null, "d");
        assertThrows(ObjectException.class, command::validate);
    }

    @Test
    void validate_passesForValidApplicationCommand() {
        TaskTransferCommand command = TaskTransferCommand.byApplication("t1", "app1", "u1", "u2", manager(), "d");
        assertDoesNotThrow(command::validate);
    }

    @Test
    void validate_passesForValidNodeIdsCommandWithoutTopUnit() {
        // BY_NODE_IDS 模式 topUnit 由节点归属派生，命令本身不要求预置
        TaskTransfer taskMove = new TaskTransfer();
        taskMove.setFromUser("u1");
        taskMove.setToUser("u2");
        TaskTransferCommand command = TaskTransferCommand.byNodeIds("app1", List.of("n1"), taskMove, manager());
        assertDoesNotThrow(command::validate);
    }

    private static UserInfo manager() {
        UserInfo user = new UserInfo();
        user.setUserCode("mgr");
        return user;
    }
}
