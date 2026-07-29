package net.locode.platform.workflow.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.dto.TaskTransfer;
import net.locode.platform.workflow.dto.TaskTransferCommand;
import net.locode.platform.workflow.dto.TaskTransferResult;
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
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 任务迁移服务测试：核心 transfer 算法的加载/计数/属性覆写，以及三个历史入口的适配行为。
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
     * taskMove.taskAssigned 留空以走静态迁移分支（仅迁移 STATIC 节点）。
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

        TaskTransfer taskMove = taskMove("app-a", "u1", "u2", List.of("n1", "n2", "n3"));

        int moved = flowTaskTransferService.moveUserTaskTo(taskMove, user("manager01"));

        assertEquals(2, moved);

        ArgumentCaptor<NodeInstance> captor = ArgumentCaptor.forClass(NodeInstance.class);
        verify(nodeInstanceDao, times(2)).updateObject(anyList(), captor.capture());
        List<NodeInstance> updated = captor.getAllValues();
        assertEquals("n1", updated.get(0).getNodeInstId());
        assertEquals("n2", updated.get(1).getNodeInstId());
        assertEquals("u2", updated.get(0).getUserCode());
        assertEquals("u2", updated.get(1).getUserCode());
        assertEquals("manager01", updated.get(0).getLastUpdator());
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

        TaskTransfer taskMove = taskMove("app-a", "u1", "u2", List.of("n1"));

        ObjectException error = assertThrows(ObjectException.class,
            () -> flowTaskTransferService.moveUserTaskTo(taskMove, user("manager01")));
        assertTrue(error.getMessage().contains("应用"));

        verify(nodeInstanceDao, never()).updateObject(anyList(), any());
    }

    @Test
    void emptyNodeInstIdsReturnsZero() {
        TaskTransfer taskMove = taskMove("app-a", "u1", "u2", Collections.emptyList());

        int moved = flowTaskTransferService.moveUserTaskTo(taskMove, user("manager01"));

        assertEquals(0, moved);
        verify(nodeInstanceDao, never()).getObjectById(anyString());
        verify(nodeInstanceDao, never()).updateObject(anyList(), any());
        verify(flowInstanceDao, never()).getObjectById(anyString());
    }

    @Test
    void rejectsIncompleteTaskMoveParameters() {
        TaskTransfer missingApp = taskMove(null, "u1", "u2", List.of("n1"));
        assertThrows(ObjectException.class,
            () -> flowTaskTransferService.moveUserTaskTo(missingApp, user("manager01")));

        TaskTransfer missingFromUser = taskMove("app-a", "  ", "u2", List.of("n1"));
        assertThrows(ObjectException.class,
            () -> flowTaskTransferService.moveUserTaskTo(missingFromUser, user("manager01")));

        TaskTransfer missingToUser = taskMove("app-a", "u1", null, List.of("n1"));
        assertThrows(ObjectException.class,
            () -> flowTaskTransferService.moveUserTaskTo(missingToUser, user("manager01")));

        verify(nodeInstanceDao, never()).getObjectById(anyString());
        verify(nodeInstanceDao, never()).updateObject(anyList(), any());
    }

    // ---- transfer 核心算法：BY_APPLICATION 加载与计数分离 ----

    /**
     * BY_APPLICATION 模式加载 3 个候选，但只有满足 fromUser+STATIC 的 n1 被迁移：
     * loadCount=3、movedCount=1，验证计数只统计实际更新数。
     */
    @Test
    void transfer_byApplication_countsLoadVersusMoved() {
        NodeInstance n1 = nodeInst("n1", "flow-1", "u1", NodeInstance.TASK_ASSIGN_TYPE_STATIC);
        NodeInstance n2 = nodeInst("n2", "flow-1", "otherUser", NodeInstance.TASK_ASSIGN_TYPE_STATIC);
        NodeInstance n3 = nodeInst("n3", "flow-1", "u1", "D");
        FlowInstance flowInst = flowInst("flow-1", "app-a", "t1");
        when(nodeInstanceDao.listObjectsByProperties(anyMap())).thenReturn(List.of(n1, n2, n3));
        when(flowInstanceDao.getObjectById("flow-1")).thenReturn(flowInst);

        TaskTransferCommand command = TaskTransferCommand.byApplication("t1", "app-a", "u1", "u2", user("mgr"), "迁移");
        TaskTransferResult result = flowTaskTransferService.transfer(command);

        assertEquals(3, result.getLoadCount(), "loadCount 应统计全部加载的候选");
        assertEquals(1, result.getMovedCount(), "movedCount 只统计满足条件的实际更新");
        verify(nodeInstanceDao, times(1)).updateObject(anyList(), any());
    }

    /**
     * TaskMove.taskAssigned=D 时迁移同时覆写目标分配属性（taskAssigned/unitCode/roleType/roleCode），
     * 且不限节点原分配类型（D 节点也迁移）。
     */
    @Test
    void moveUserTaskTo_overwritesAssignedFieldsWhenDS() {
        NodeInstance n1 = nodeInst("n1", "flow-1", "u1", "D");
        FlowInstance flowInst = flowInst("flow-1", "app-a", "t1");
        when(nodeInstanceDao.getObjectById("n1")).thenReturn(n1);
        when(flowInstanceDao.getObjectById("flow-1")).thenReturn(flowInst);

        TaskTransfer taskMove = taskMove("app-a", "u1", "u2", List.of("n1"));
        taskMove.setTaskAssigned("D");
        taskMove.setUnitCode("unitX");
        taskMove.setRoleType("GW");
        taskMove.setRoleCode("roleX");

        int moved = flowTaskTransferService.moveUserTaskTo(taskMove, user("mgr"));

        assertEquals(1, moved);
        ArgumentCaptor<NodeInstance> captor = ArgumentCaptor.forClass(NodeInstance.class);
        verify(nodeInstanceDao).updateObject(anyList(), captor.capture());
        NodeInstance updated = captor.getValue();
        assertEquals("u2", updated.getUserCode());
        assertEquals("D", updated.getTaskAssigned());
        assertEquals("unitX", updated.getUnitCode());
        assertEquals("roleX", updated.getRoleCode());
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

    private static TaskTransfer taskMove(String applicationId, String fromUser, String toUser,
                                         List<String> nodeInstIds) {
        TaskTransfer move = new TaskTransfer();
        move.setApplicationId(applicationId);
        move.setFromUser(fromUser);
        move.setToUser(toUser);
        move.setNodeInstIds(nodeInstIds);
        move.setMoveDesc("批量转移测试");
        return move;
    }
}
