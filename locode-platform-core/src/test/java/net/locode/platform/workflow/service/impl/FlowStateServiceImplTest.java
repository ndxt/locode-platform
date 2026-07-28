package net.locode.platform.workflow.service.impl;

import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * 状态服务迁移后的状态守卫和节点联动测试。
 */
@ExtendWith(MockitoExtension.class)
class FlowStateServiceImplTest {

    @Mock
    private FlowInstanceDao flowInstanceDao;
    @Mock
    private NodeInstanceDao nodeInstanceDao;

    private FlowStateServiceImpl stateService;

    @BeforeEach
    void setUp() {
        stateService = new FlowStateServiceImpl();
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
}
