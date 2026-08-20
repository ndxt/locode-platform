package net.locode.platform.workflow.service.impl;

import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 状态服务迁移后的状态守卫和节点联动测试。
 *
 * <p>覆盖 1C 统一状态联动矩阵：updateFlowState 按 target 选择节点联动源集合（与受控方法一致），
 * stopInstance 联动 N/P/S 节点，终态流程拒绝再次变更。</p>
 */
@ExtendWith(MockitoExtension.class)
class FlowInstanceLifecycleServiceImplTest {

    @Mock
    private FlowInstanceDao flowInstanceDao;
    @Mock
    private NodeInstanceDao nodeInstanceDao;

    private FlowInstanceLifecycleServiceImpl stateService;

    @BeforeEach
    void setUp() {
        stateService = new FlowInstanceLifecycleServiceImpl();
        ReflectionTestUtils.setField(stateService, "flowInstanceDao", flowInstanceDao);
        ReflectionTestUtils.setField(stateService, "nodeInstanceDao", nodeInstanceDao);
    }

    @Test
    void suspendInstance_updatesFlowAndActiveNodes() {
        FlowInstance flowInstance = new FlowInstance();
        flowInstance.setFlowInstId("flow-1");
        flowInstance.setInstState(FlowInstance.FLOW_STATE_NORMAL);
        flowInstance.setTopUnit("tenant-1");
        NodeInstance nodeInstance = new NodeInstance();
        nodeInstance.setNodeState(NodeInstance.NODE_STATE_NORMAL);
        flowInstance.addNodeInstance(nodeInstance);
        when(flowInstanceDao.getObjectWithReferences("flow-1")).thenReturn(flowInstance);

        UserInfo user = new UserInfo();
        user.setUserCode("user-1");
        stateService.suspendInstance("flow-1", user, "暂停");

        verify(nodeInstanceDao).updateObject(nodeInstance);
        verify(flowInstanceDao).updateObject(flowInstance);
    }

    @Test
    void updateFlowState_rejectsUnknownState() {
        assertThrows(RuntimeException.class,
            () -> stateService.updateFlowState("flow-1", null, "X", "invalid"));
    }

    @Test
    void stopInstance_rejectsAlreadyFinishedFlow() {
        FlowInstance flowInstance = new FlowInstance();
        flowInstance.setInstState(FlowInstance.FLOW_STATE_COMPLETE);
        when(flowInstanceDao.getObjectWithReferences("flow-1")).thenReturn(flowInstance);

        assertThrows(RuntimeException.class,
            () -> stateService.stopInstance("flow-1", null, "重复终止"));
    }

    // ---- 1C：updateFlowState 节点联动按 target 选择源集合 ----

    @Test
    void updateFlowState_forceCascadesNormalPauseSuspendNodes() {
        FlowInstance flowInstance = newFlowInstance(FlowInstance.FLOW_STATE_NORMAL);
        when(flowInstanceDao.getObjectById("flow-1")).thenReturn(flowInstance);

        stateService.updateFlowState("flow-1", null, FlowInstance.FLOW_STATE_FORCE, "终止");

        assertEquals(Set.of(NodeInstance.NODE_STATE_NORMAL, NodeInstance.NODE_STATE_PAUSE,
                NodeInstance.NODE_STATE_SUSPEND), captureCascadeSources(flowInstance),
            "终止应联动 N/P/S 节点，与 stopInstance 一致");
    }

    @Test
    void updateFlowState_pauseCascadesNormalNodesOnly() {
        FlowInstance flowInstance = newFlowInstance(FlowInstance.FLOW_STATE_NORMAL);
        when(flowInstanceDao.getObjectById("flow-1")).thenReturn(flowInstance);

        stateService.updateFlowState("flow-1", null, FlowInstance.FLOW_STATE_PAUSE, "暂停");

        assertEquals(Set.of(NodeInstance.NODE_STATE_NORMAL), captureCascadeSources(flowInstance),
            "暂停仅联动 N 节点");
    }

    @Test
    void updateFlowState_activateCascadesPauseNodesOnly() {
        FlowInstance flowInstance = newFlowInstance(FlowInstance.FLOW_STATE_PAUSE);
        when(flowInstanceDao.getObjectById("flow-1")).thenReturn(flowInstance);

        stateService.updateFlowState("flow-1", null, FlowInstance.FLOW_STATE_NORMAL, "恢复");

        assertEquals(Set.of(NodeInstance.NODE_STATE_PAUSE), captureCascadeSources(flowInstance),
            "恢复仅联动 P 节点，与 activateInstance 一致");
    }

    @Test
    void updateFlowState_rejectsAlreadyFinishedFlow() {
        FlowInstance flowInstance = newFlowInstance(FlowInstance.FLOW_STATE_COMPLETE);
        when(flowInstanceDao.getObjectById("flow-1")).thenReturn(flowInstance);

        assertThrows(RuntimeException.class,
            () -> stateService.updateFlowState("flow-1", null, FlowInstance.FLOW_STATE_NORMAL, "唤醒"));
    }

    // ---- 状态入口"实例不存在"统一抛 DATA_NOT_FOUND（R2-1 语义收敛） ----

    @Test
    void updateFlowState_notFound_throwsInsteadOfSilentReturn() {
        when(flowInstanceDao.getObjectById("flow-404")).thenReturn(null);
        assertThrows(RuntimeException.class,
            () -> stateService.updateFlowState("flow-404", null, FlowInstance.FLOW_STATE_PAUSE, "暂停"));
    }

    @Test
    void stopInstance_notFound_throwsInsteadOfReturningZero() {
        when(flowInstanceDao.getObjectWithReferences("flow-404")).thenReturn(null);
        assertThrows(RuntimeException.class,
            () -> stateService.stopInstance("flow-404", null, "终止"));
    }

    @Test
    void updateNodeState_notFound_throws() {
        when(nodeInstanceDao.getObjectById("node-404")).thenReturn(null);
        assertThrows(RuntimeException.class,
            () -> stateService.updateNodeState("node-404", NodeInstance.NODE_STATE_PAUSE, null));
    }

    // ---- 1C：stopInstance 内存遍历联动 N/P/S 节点 ----

    @Test
    void stopInstance_forcesNormalPauseSuspendNodesButLeavesOthers() {
        FlowInstance flowInstance = newFlowInstance(FlowInstance.FLOW_STATE_NORMAL);
        NodeInstance nNode = newNode(NodeInstance.NODE_STATE_NORMAL);
        NodeInstance pNode = newNode(NodeInstance.NODE_STATE_PAUSE);
        NodeInstance sNode = newNode(NodeInstance.NODE_STATE_SUSPEND);
        NodeInstance cNode = newNode(NodeInstance.NODE_STATE_COMPLETE);
        flowInstance.addNodeInstance(nNode);
        flowInstance.addNodeInstance(pNode);
        flowInstance.addNodeInstance(sNode);
        flowInstance.addNodeInstance(cNode);
        when(flowInstanceDao.getObjectWithReferences("flow-1")).thenReturn(flowInstance);

        stateService.stopInstance("flow-1", null, "终止");

        assertEquals(NodeInstance.NODE_STATE_FORCE, nNode.getNodeState());
        assertEquals(NodeInstance.NODE_STATE_FORCE, pNode.getNodeState());
        assertEquals(NodeInstance.NODE_STATE_FORCE, sNode.getNodeState());
        assertEquals(NodeInstance.NODE_STATE_COMPLETE, cNode.getNodeState(), "已完成节点不应被联动");
        verify(flowInstanceDao).updtFlowInstInfo(flowInstance);
    }

    private Set<String> captureCascadeSources(FlowInstance flowInstance) {
        ArgumentCaptor<Set<String>> captor = ArgumentCaptor.forClass(Set.class);
        verify(nodeInstanceDao).updateNodeStateById(eq(flowInstance), captor.capture());
        return captor.getValue();
    }

    private static FlowInstance newFlowInstance(String state) {
        FlowInstance flowInstance = new FlowInstance();
        flowInstance.setFlowInstId("flow-1");
        flowInstance.setInstState(state);
        flowInstance.setTopUnit("tenant-1");
        flowInstance.setApplicationId("app-1");
        return flowInstance;
    }

    private static NodeInstance newNode(String state) {
        NodeInstance nodeInstance = new NodeInstance();
        nodeInstance.setNodeState(state);
        // FlowInstance.getFlowNodeInstances() 按 createTime 排序，必须非 null
        nodeInstance.setCreateTime(new java.util.Date());
        return nodeInstance;
    }
}
