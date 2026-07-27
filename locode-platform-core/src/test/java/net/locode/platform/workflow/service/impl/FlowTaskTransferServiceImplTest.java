package net.locode.platform.workflow.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.dto.TaskMove;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * FlowTaskTransferService.moveUserTaskTo(TaskMove, UserInfo) 单元测试（从 FlowTaskManagerImplTest 迁移）。
 * 覆盖任务迁移核心逻辑：应用归属校验、按 userCode+STATIC 过滤、计数。
 */
@ExtendWith(MockitoExtension.class)
class FlowTaskTransferServiceImplTest {

    @Mock
    private NodeInstanceDao nodeInstanceDao;

    @Mock
    private FlowInstanceDao flowInstanceDao;

    private FlowTaskTransferServiceImpl flowTaskTransferService;

    @BeforeEach
    void setUp() {
        flowTaskTransferService = new FlowTaskTransferServiceImpl();
        ReflectionTestUtils.setField(flowTaskTransferService, "nodeInstanceDao", nodeInstanceDao);
        ReflectionTestUtils.setField(flowTaskTransferService, "flowInstanceDao", flowInstanceDao);
    }

    /**
     * 三个节点：n1/n2 的 userCode==fromUser 且为 STATIC 分配 → 迁移；
     * n3 的 userCode 为他人 → 不迁移。返回计数必须为 2，且 updateObject 仅被调用两次。
     * taskMove.taskAssigned 留空以走 innerMoveUserTaskTo 分支（仅迁移 STATIC 节点）。
     */
    @Test
    void transfersOnlyMatchingStaticNodesAndCountsAccurately() {
        NodeInstance n1 = nodeInst("n1", "flow-1", "u1", NodeInstance.TASK_ASSIGN_TYPE_STATIC);
        NodeInstance n2 = nodeInst("n2", "flow-1", "u1", NodeInstance.TASK_ASSIGN_TYPE_STATIC);
        NodeInstance n3 = nodeInst("n3", "flow-1", "otherUser", NodeInstance.TASK_ASSIGN_TYPE_STATIC);
        FlowInstance flowInst = flowInst("flow-1", "app-a", "t1");

        when(nodeInstanceDao.getObjectById("n1")).thenReturn(n1);
        when(nodeInstanceDao.getObjectById("n2")).thenReturn(n2);
        when(nodeInstanceDao.getObjectById("n3")).thenReturn(n3);
        when(flowInstanceDao.getObjectById("flow-1")).thenReturn(flowInst);

        TaskMove taskMove = taskMove("app-a", "u1", "u2",
            List.of("n1", "n2", "n3"));
        // taskAssigned 不为 D/S → 走 innerMoveUserTaskTo，仅迁移 STATIC 节点

        int moved = flowTaskTransferService.moveUserTaskTo(taskMove, user("manager01"));

        assertEquals(2, moved);

        ArgumentCaptor<NodeInstance> captor = ArgumentCaptor.forClass(NodeInstance.class);
        verify(nodeInstanceDao, times(2)).updateObject(anyList(), captor.capture());
        List<NodeInstance> updated = captor.getAllValues();
        // 被迁移的两个节点必须指向新用户、并由操作人登记
        assertEquals("n1", updated.get(0).getNodeInstId());
        assertEquals("n2", updated.get(1).getNodeInstId());
        assertEquals("u2", updated.get(0).getUserCode());
        assertEquals("u2", updated.get(1).getUserCode());
        assertEquals("manager01", updated.get(0).getLastUpdator());
        assertEquals("manager01", updated.get(1).getLastUpdator());
        // n3 不应出现在更新名单中
        assertTrue(updated.stream().noneMatch(n -> "n3".equals(n.getNodeInstId())));
    }

    /**
     * 节点对应的 flowInst.applicationId 与 taskMove.applicationId 不一致，
     * 必须抛 ObjectException 且不触发任何更新。
     */
    @Test
    void rejectsNodeFromOtherApplication() {
        NodeInstance n1 = nodeInst("n1", "flow-1", "u1", NodeInstance.TASK_ASSIGN_TYPE_STATIC);
        FlowInstance foreignFlow = flowInst("flow-1", "app-b", "t1");

        when(nodeInstanceDao.getObjectById("n1")).thenReturn(n1);
        when(flowInstanceDao.getObjectById("flow-1")).thenReturn(foreignFlow);

        TaskMove taskMove = taskMove("app-a", "u1", "u2", List.of("n1"));

        ObjectException error = assertThrows(ObjectException.class,
            () -> flowTaskTransferService.moveUserTaskTo(taskMove, user("manager01")));
        assertTrue(error.getMessage().contains("应用"));

        verify(nodeInstanceDao, never()).updateObject(anyList(), any());
    }

    /**
     * nodeInstIds 为空集合时直接返回 0，且不触达任何 DAO。
     */
    @Test
    void emptyNodeInstIdsReturnsZero() {
        TaskMove taskMove = taskMove("app-a", "u1", "u2", Collections.emptyList());

        int moved = flowTaskTransferService.moveUserTaskTo(taskMove, user("manager01"));

        assertEquals(0, moved);
        verify(nodeInstanceDao, never()).getObjectById(anyString());
        verify(nodeInstanceDao, never()).updateObject(anyList(), any());
        verify(flowInstanceDao, never()).getObjectById(anyString());
    }

    /**
     * 必填参数（applicationId / fromUser / toUser）缺失时拒绝执行。
     */
    @Test
    void rejectsIncompleteTaskMoveParameters() {
        TaskMove missingApp = taskMove(null, "u1", "u2", List.of("n1"));
        assertThrows(ObjectException.class,
            () -> flowTaskTransferService.moveUserTaskTo(missingApp, user("manager01")));

        TaskMove missingFromUser = taskMove("app-a", "  ", "u2", List.of("n1"));
        assertThrows(ObjectException.class,
            () -> flowTaskTransferService.moveUserTaskTo(missingFromUser, user("manager01")));

        TaskMove missingToUser = taskMove("app-a", "u1", null, List.of("n1"));
        assertThrows(ObjectException.class,
            () -> flowTaskTransferService.moveUserTaskTo(missingToUser, user("manager01")));

        verify(nodeInstanceDao, never()).getObjectById(anyString());
        verify(nodeInstanceDao, never()).updateObject(anyList(), any());
    }

    // ---- 私有构造助手 ----

    private static UserInfo user(String userCode) {
        UserInfo user = new UserInfo();
        user.setUserCode(userCode);
        return user;
    }

    private static NodeInstance nodeInst(String nodeInstId, String flowInstId,
                                         String userCode, String taskAssigned) {
        NodeInstance node = new NodeInstance();
        node.setNodeInstId(nodeInstId);
        node.setFlowInstId(flowInstId);
        node.setUserCode(userCode);
        node.setTaskAssigned(taskAssigned);
        return node;
    }

    private static FlowInstance flowInst(String flowInstId, String applicationId, String topUnit) {
        FlowInstance flow = new FlowInstance();
        flow.setFlowInstId(flowInstId);
        flow.setApplicationId(applicationId);
        flow.setTopUnit(topUnit);
        return flow;
    }

    private static TaskMove taskMove(String applicationId, String fromUser, String toUser,
                                     List<String> nodeInstIds) {
        TaskMove move = new TaskMove();
        move.setApplicationId(applicationId);
        move.setFromUser(fromUser);
        move.setToUser(toUser);
        move.setNodeInstIds(nodeInstIds);
        move.setMoveDesc("批量转移测试");
        return move;
    }
}
