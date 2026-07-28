package net.locode.platform.workflow.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.workflow.commons.CreateFlowOptions;
import net.locode.platform.workflow.commons.SubmitOptOptions;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;

/**
 * FlowExecutionServiceImpl 写命令守卫测试（createInstance/submitOpt 的参数与租户一致性校验）。
 *
 * <p>覆盖不变式 2 的入口：topUnit 必须由可信上下文派生，且与流程定义租户一致；
 * 参数缺失/上下文缺失直接拒绝。</p>
 *
 * <p>说明：createInstance/submitOpt 的核心执行逻辑（路由/人员/节点）依赖跨模块 DAO
 * （resource/application）+ 外部服务（NotificationCenter/FlowEventManager/CallDdeApi），
 * 完整 DB 集成测试需在主应用模块 locode-background-apis 用 H2/Testcontainers 搭建；
 * 本类只覆盖入口守卫（mock 少、可测），为核心执行提供最小回归保护。</p>
 */
@ExtendWith(MockitoExtension.class)
class FlowExecutionServiceImplTest {

    @Mock
    private FlowInfoDao flowInfoDao;

    private FlowExecutionServiceImpl flowExecutionService;

    @BeforeEach
    void setUp() {
        flowExecutionService = new FlowExecutionServiceImpl();
        ReflectionTestUtils.setField(flowExecutionService, "flowInfoDao", flowInfoDao);
    }

    @Test
    void createInstanceRejectsBlankFlowCode() {
        CreateFlowOptions options = new CreateFlowOptions(); // flowCode 空
        WorkflowExecutionContext context = WorkflowExecutionContext.builder().topUnit("t1").build();

        ObjectException e = assertThrows(ObjectException.class,
            () -> flowExecutionService.createInstance(options, context));
        assertTrue(e.getMessage().contains("流程代码"));
    }

    @Test
    void createInstanceRejectsNullContext() {
        CreateFlowOptions options = new CreateFlowOptions();
        options.setFlowCode("f1");

        assertThrows(ObjectException.class,
            () -> flowExecutionService.createInstance(options, null));
    }

    /**
     * 不变式 2：可信上下文的 topUnit 必须与流程定义租户一致，否则拒绝创建。
     */
    @Test
    void createInstanceRejectsTenantMismatch() {
        CreateFlowOptions options = new CreateFlowOptions();
        options.setFlowCode("f1");
        WorkflowExecutionContext context = WorkflowExecutionContext.builder()
            .topUnit("t1").applicationId("a1").build();

        when(flowInfoDao.getLastVersion("f1")).thenReturn(1);
        FlowInfo flowInfo = new FlowInfo();
        flowInfo.setTopUnit("other-tenant"); // 与 context.topUnit 不一致
        when(flowInfoDao.getFlowDefineWithReferencesById("f1", 1)).thenReturn(flowInfo);

        ObjectException e = assertThrows(ObjectException.class,
            () -> flowExecutionService.createInstance(options, context));
        assertTrue(e.getMessage().contains("租户"));
    }

    @Test
    void submitOptRejectsNullOptions() {
        assertThrows(ObjectException.class,
            () -> flowExecutionService.submitOpt(null,
                WorkflowExecutionContext.builder().topUnit("t1").build()));
    }

    @Test
    void submitOptRejectsNullContext() {
        SubmitOptOptions options = new SubmitOptOptions();

        assertThrows(ObjectException.class,
            () -> flowExecutionService.submitOpt(options, null));
    }
}
