package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.VariableTranslate;
import net.locode.platform.foundation.service.WorkCalendarManager;
import net.locode.platform.framework.notification.NotificationCenter;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dao.*;
import net.locode.platform.workflow.dto.CreateFlowOptions;
import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.*;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;
import org.apache.commons.lang3.tuple.ImmutableTriple;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.MessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * FlowExecutionServiceImpl 测试：
 *
 * <p>1）写命令守卫（createInstance/submitOpt 的参数与租户一致性校验）；
 * 2）核心流转分段行为（R3-1 拆分回归保护）——submitToNextOptNode 的角色分配/阶段/自动节点/
 * 子流程/同步节点，submitToNextRouterNode 的分支/并行/汇聚/多实例/游离五种路由展开。</p>
 *
 * <p>递归出口（submitOptInside 7 参版 / submitToNextNode / createInstanceInside）用 spy
 * doReturn 短路，保证用例聚焦被测分段本身；deep 链路（真库流转）由 background-apis 的
 * H2 集成测试（SubmitOptIntegrationTest 等）覆盖。</p>
 */
@ExtendWith(MockitoExtension.class)
class FlowExecutionServiceImplTest {

    @Test
    void recycledFlowCannotStartANewInstance() {
        FlowInfo definition = new FlowInfo();
        definition.setDeleted(true);
        when(flowInfoDao.getFlowDefineWithReferencesById("recycled", 1)).thenReturn(definition);
        CreateFlowOptions options = new CreateFlowOptions();
        options.setFlowCode("recycled");
        options.setFlowVersion(1);
        assertThrows(ObjectException.class, () -> flowExecutionService.createInstanceInside(options, null));
        verifyNoInteractions(flowInstanceDao, nodeInstanceDao);
    }

    @Mock
    private FlowInfoDao flowInfoDao;
    @Mock
    private FlowInstanceDao flowInstanceDao;
    @Mock
    private NodeInfoDao nodeInfoDao;
    @Mock
    private NodeInstanceDao nodeInstanceDao;
    @Mock
    private FlowStageDao flowStageDao;
    @Mock
    private FlowStageDefineDao flowStageDefineDao;
    @Mock
    private FlowTransitionDao flowTransitionDao;
    @Mock
    private FlowRoutingService flowRoutingService;
    @Mock
    private FlowAssigneeResolver flowAssigneeResolver;
    @Mock
    private FlowApproveService flowApproveService;
    @Mock
    private FlowVariableService flowVariableService;
    @Mock
    private FlowEventManager flowEventManager;
    @Mock
    private FlowScriptRuntime flowScriptRuntime;
    @Mock
    private CallDdeApi callDdeApi;
    @Mock
    private NotificationCenter notificationCenter;
    @Mock
    private WorkCalendarManager workCalendarManager;
    @Mock
    private MessageSource messageSource;
    @Mock
    private FlowVariableTranslate varTrans;

    private FlowExecutionServiceImpl flowExecutionService;

    @BeforeEach
    void setUp() {
        flowExecutionService = spy(new FlowExecutionServiceImpl());
        ReflectionTestUtils.setField(flowExecutionService, "flowInfoDao", flowInfoDao);
        ReflectionTestUtils.setField(flowExecutionService, "flowInstanceDao", flowInstanceDao);
        ReflectionTestUtils.setField(flowExecutionService, "nodeInfoDao", nodeInfoDao);
        ReflectionTestUtils.setField(flowExecutionService, "nodeInstanceDao", nodeInstanceDao);
        ReflectionTestUtils.setField(flowExecutionService, "flowStageDao", flowStageDao);
        ReflectionTestUtils.setField(flowExecutionService, "flowStageDefineDao", flowStageDefineDao);
        ReflectionTestUtils.setField(flowExecutionService, "flowTransitionDao", flowTransitionDao);
        ReflectionTestUtils.setField(flowExecutionService, "flowRoutingService", flowRoutingService);
        ReflectionTestUtils.setField(flowExecutionService, "flowAssigneeResolver", flowAssigneeResolver);
        ReflectionTestUtils.setField(flowExecutionService, "flowApproveService", flowApproveService);
        // 非审批节点（无 approve 规则）首人解析返回 null，走常规人员分配
        lenient().when(flowApproveService.resolveFirstApprover(any(), any(), any(), any())).thenReturn(null);
        ReflectionTestUtils.setField(flowExecutionService, "flowVariableService", flowVariableService);
        ReflectionTestUtils.setField(flowExecutionService, "flowEventManager", flowEventManager);
        ReflectionTestUtils.setField(flowExecutionService, "flowScriptRuntime", flowScriptRuntime);
        ReflectionTestUtils.setField(flowExecutionService, "callDdeApi", callDdeApi);
        ReflectionTestUtils.setField(flowExecutionService, "notificationCenter", notificationCenter);
        ReflectionTestUtils.setField(flowExecutionService, "workCalendarManager", workCalendarManager);
        ReflectionTestUtils.setField(flowExecutionService, "messageSource", messageSource);
        // i18n 消息对断言无意义，宽松兜底避免各用例重复 stub
        lenient().when(messageSource.getMessage(anyString(), any(Object[].class), any()))
            .thenReturn("err-msg");
        // stageCode 为空的节点走"新建阶段"分支：提供无时限的阶段定义，避免 NPE
        net.locode.platform.workflow.po.FlowStageDefine stageDefine =
            new net.locode.platform.workflow.po.FlowStageDefine();
        stageDefine.setStageCode("S");
        lenient().when(flowStageDefineDao.getStageDefineById(any(), any()))
            .thenReturn(stageDefine);
    }

    // ==== 1. 写命令守卫 ====

    @Test
    void createInstanceRejectsBlankFlowCode() {
        CreateFlowOptions options = new CreateFlowOptions(); // flowCode 空
        WorkflowExecutionContext context = WorkflowExecutionContext.builder().topUnit("t1").build();

        ObjectException e = assertThrows(ObjectException.class,
            () -> flowExecutionService.createInstance(options, context));
        assertTrue(e.getMessage().contains("flow_code_required"));
    }

    @Test
    void createInstanceRejectsNullContext() {
        CreateFlowOptions options = new CreateFlowOptions();
        options.setFlowCode("f1");

        assertThrows(ObjectException.class,
            () -> flowExecutionService.createInstance(options, null));
    }

    /**
     * 不变式 2：可信上下文的 topUnit 必须与流程定义租户一致，否则拒绝创建
     * （R3-7 后校验收敛在 createInstanceInside 内统一执行）。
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
        when(flowInfoDao.getFlowDefineById("f1", 1)).thenReturn(flowInfo);

        ObjectException e = assertThrows(ObjectException.class,
            () -> flowExecutionService.createInstance(options, context));
        assertTrue(e.getMessage().contains("flow_tenant_mismatch"));
    }

    @Test
    void createInstanceKeepsTaggedBusinessInstancesIndependent() {
        FlowInstance first = taggedBusinessInstance("fi-first", "request-first", "t1");
        List<FlowInstance> stored = new ArrayList<>(List.of(first));
        stubDuplicateLookup(stored);
        CreateFlowOptions options = taggedBusinessOptions("request-second");
        FlowInstance second = taggedBusinessInstance("fi-second", "request-second", "t1");
        doAnswer(invocation -> {
            stored.add(second);
            return second;
        }).when(flowExecutionService).createInstanceInside(eq(options), any(VariableTranslate.class));

        FlowInstance result = flowExecutionService.createInstance(options,
            trustedBusinessContext());

        assertSame(second, result);
        assertNotSame(first, result);
        assertEquals(List.of(first, second), stored);
        assertEquals("request-first", first.getFlowOptId());
        assertEquals("LEAVE", options.getFlowOptTag());
        verify(flowInstanceDao).getObjectByProperties(Map.of(
            "flowCode", "f1", "instState", "N", "topUnit", "t1",
            "flowOptTag", "LEAVE", "flowOptId", "request-second"));
        verify(flowExecutionService).createInstanceInside(eq(options), any(VariableTranslate.class));
    }

    @Test
    void createInstanceReusesTaggedInstanceOnlyForSameBusiness() {
        FlowInstance first = taggedBusinessInstance("fi-first", "request-first", "t1");
        FlowInstance second = taggedBusinessInstance("fi-second", "request-second", "t1");
        List<FlowInstance> stored = new ArrayList<>(List.of(first, second));
        stubDuplicateLookup(stored);
        CreateFlowOptions options = taggedBusinessOptions("request-second");

        FlowInstance result = flowExecutionService.createInstance(options,
            trustedBusinessContext());

        assertSame(second, result);
        assertEquals(2, stored.size());
        verify(flowExecutionService, never()).createInstanceInside(any(), any(VariableTranslate.class));
    }

    @Test
    void createInstanceDuplicateLookupUsesTrustedTenant() {
        FlowInstance otherTenant = taggedBusinessInstance("fi-other", "request-first", "other-tenant");
        FlowInstance trustedTenant = taggedBusinessInstance("fi-trusted", "request-first", "t1");
        stubDuplicateLookup(List.of(otherTenant, trustedTenant));
        CreateFlowOptions options = taggedBusinessOptions("request-first");
        options.setTopUnit("other-tenant");

        FlowInstance result = flowExecutionService.createInstance(options,
            trustedBusinessContext());

        assertSame(trustedTenant, result);
        assertEquals("t1", options.getTopUnit());
        verify(flowInstanceDao).getObjectByProperties(Map.of(
            "flowCode", "f1", "instState", "N", "topUnit", "t1",
            "flowOptTag", "LEAVE", "flowOptId", "request-first"));
        verify(flowExecutionService, never()).createInstanceInside(any(), any(VariableTranslate.class));
    }

    @Test
    void createInstanceDoesNotReuseExplicitInstanceForAnotherBusiness() {
        FlowInstance first = taggedBusinessInstance("fi-explicit", "request-first", "t1");
        stubDuplicateLookup(List.of(first));
        CreateFlowOptions options = taggedBusinessOptions("request-second");
        options.setFlowOptTag(null);
        options.setFlowInstId("fi-explicit");
        ObjectException occupied = new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
            "explicit instance ID is occupied in the creation fixture");
        // A mismatched explicit ID must reach normal creation validation, never return
        // the existing instance for another business object or replace the supplied ID.
        doThrow(occupied).when(flowExecutionService).createInstanceInside(eq(options), any(VariableTranslate.class));

        ObjectException rejected = assertThrows(ObjectException.class,
            () -> flowExecutionService.createInstance(options,
                trustedBusinessContext()));

        assertSame(occupied, rejected);
        assertEquals("fi-explicit", options.getFlowInstId());
        assertEquals("request-first", first.getFlowOptId());
        verify(flowInstanceDao).getObjectByProperties(Map.of(
            "flowCode", "f1", "instState", "N", "topUnit", "t1",
            "flowInstId", "fi-explicit", "flowOptId", "request-second"));
    }

    @Test
    void createInstanceBusinessIdAloneDoesNotTriggerDuplicateLookup() {
        CreateFlowOptions options = taggedBusinessOptions("request-first");
        options.setFlowOptTag(null);
        FlowInstance created = taggedBusinessInstance("fi-new", "request-first", "t1");
        doReturn(created).when(flowExecutionService).createInstanceInside(eq(options), any(VariableTranslate.class));

        FlowInstance result = flowExecutionService.createInstance(options,
            trustedBusinessContext());

        assertSame(created, result);
        verifyNoInteractions(flowInstanceDao);
    }

    @Test
    void createInstanceBlankBusinessIdKeepsTaggedLookupContract() {
        FlowInstance existing = taggedBusinessInstance("fi-existing", "request-first", "t1");
        stubDuplicateLookup(List.of(existing));
        CreateFlowOptions options = taggedBusinessOptions("  ");

        FlowInstance result = flowExecutionService.createInstance(options,
            trustedBusinessContext());

        assertSame(existing, result);
        verify(flowInstanceDao).getObjectByProperties(Map.of(
            "flowCode", "f1", "instState", "N", "topUnit", "t1", "flowOptTag", "LEAVE"));
        verify(flowExecutionService, never()).createInstanceInside(any(), any(VariableTranslate.class));
    }

    @Test
    void submitOptRejectsNullOptions() {
        assertThrows(ObjectException.class,
            () -> flowExecutionService.submitOpt(null,
                WorkflowExecutionContext.builder().topUnit("t1").build()));
    }

    /**
     * R-A：入口将可信上下文 correlationId 写入 options，贯穿 Inside 链路与操作日志。
     */
    @Test
    void submitOptWritesCorrelationIdIntoOptions() {
        SubmitOptOptions options = new SubmitOptOptions();
        options.setNodeInstId("n1");
        WorkflowExecutionContext context = WorkflowExecutionContext.builder()
            .topUnit("t1").operator(new net.locode.platform.system.po.UserInfo()).build();
        // 入口实际调用 4 参重载 submitOptInside(options, varTrans, true, true, false)
        doReturn(List.of()).when(flowExecutionService).submitOptInside(
            any(SubmitOptOptions.class), any(VariableTranslate.class), anyBoolean(), anyBoolean(), anyBoolean());

        flowExecutionService.submitOpt(options, context);

        assertEquals(context.getCorrelationId(), options.getCorrelationId(),
            "入口应将 context.correlationId 写入 options（R-A 贯穿链路）");
    }

    @Test
    void submitOptRejectsNullContext() {
        SubmitOptOptions options = new SubmitOptOptions();

        assertThrows(ObjectException.class,
            () -> flowExecutionService.submitOpt(options, null));
    }

    // ==== 1b. 审批语义参数收口（A1-2：approvalResult/approvalOpinion/nextApprover） ====

    private WorkflowExecutionContext approvalSubmitContext() {
        return WorkflowExecutionContext.builder()
            .topUnit("t1").operator(new net.locode.platform.system.po.UserInfo()).build();
    }

    private void shortCircuitSubmitInside() {
        doReturn(List.of()).when(flowExecutionService).submitOptInside(
            any(SubmitOptOptions.class), any(VariableTranslate.class), anyBoolean(), anyBoolean(), anyBoolean());
    }

    /** approvalResult=agree 映射 nodeOptTag；opinion 映射 nodeOptDesc（desc 为空时直接覆盖）。 */
    @Test
    void submitOptApprovalResultMapsToNodeOptTag() {
        SubmitOptOptions options = new SubmitOptOptions();
        options.setNodeInstId("n1");
        options.setApprovalResult(SubmitOptOptions.APPROVAL_RESULT_AGREE);
        options.setApprovalOpinion("同意报销");
        shortCircuitSubmitInside();

        flowExecutionService.submitOpt(options, approvalSubmitContext());

        assertEquals(SubmitOptOptions.APPROVAL_RESULT_AGREE, options.getNodeOptTag(),
            "approvalResult=agree 应映射 nodeOptTag");
        assertEquals("同意报销", options.getNodeOptDesc(),
            "approvalOpinion 应映射 nodeOptDesc（desc 为空时直接设置）");
    }

    /** approvalOpinion 与显式 nodeOptDesc 并存且不同：拼接不覆盖。 */
    @Test
    void submitOptOpinionAppendsToExistingDesc() {
        SubmitOptOptions options = new SubmitOptOptions();
        options.setNodeInstId("n1");
        options.setApprovalOpinion("补充意见");
        options.setNodeOptDesc("原描述");
        shortCircuitSubmitInside();

        flowExecutionService.submitOpt(options, approvalSubmitContext());

        assertEquals("原描述；补充意见", options.getNodeOptDesc(),
            "显式 desc 与意见并存且不同时应拼接");
    }

    /** 非法枚举值拒绝提交，保证 tag 字典可信（收敛判定/查询按 tag 聚合的前提）。 */
    @Test
    void submitOptInvalidApprovalResultRejected() {
        SubmitOptOptions options = new SubmitOptOptions();
        options.setNodeInstId("n1");
        options.setApprovalResult("xxx");

        ObjectException ex = assertThrows(ObjectException.class,
            () -> flowExecutionService.submitOpt(options, approvalSubmitContext()));
        assertEquals(ObjectException.DATA_VALIDATE_ERROR, ex.getExceptionCode());
    }

    /** 语义参数优先于显式 tag（agree 覆盖自约定 tag）；空白 nextApprover 规范化为 null。 */
    @Test
    void submitOptApprovalResultOverridesExplicitTagAndTrimsNextApprover() {
        SubmitOptOptions options = new SubmitOptOptions();
        options.setNodeInstId("n1");
        options.setApprovalResult(SubmitOptOptions.APPROVAL_RESULT_REJECT);
        options.setNodeOptTag("custom-tag");
        options.setNextApprover("  ");
        shortCircuitSubmitInside();

        flowExecutionService.submitOpt(options, approvalSubmitContext());

        assertEquals(SubmitOptOptions.APPROVAL_RESULT_REJECT, options.getNodeOptTag(),
            "approvalResult 非空时应覆盖显式 nodeOptTag");
        assertNull(options.getNextApprover(), "空白 nextApprover 应规范化为 null");
    }

    // ==== 2. submitToNextOptNode：交互节点角色分配 ====

    /** C 节点 optType=A（静态指定）且解析出唯一人员：静态分配到人。 */
    @Test
    void optNodeSingleUserAssignedStatically() {
        FlowInstance flowInst = newFlowInstance();
        FlowInfo flowInfo = newFlowInfo();
        NodeInfo optNode = newNode("n-opt", NodeInfo.NODE_TYPE_OPT, NodeInfo.OPT_RUN_TYPE_NORMAL);
        stubAssigneeResolution(optNode, Set.of(), Set.of("u1"));

        List<String> result = flowExecutionService.submitToNextOptNode(
            optNode, "T", flowInst, flowInfo, null, "", null, baseOptions(), varTrans);

        assertEquals(1, result.size());
        ArgumentCaptor<NodeInstance> captor = ArgumentCaptor.forClass(NodeInstance.class);
        verify(nodeInstanceDao).saveNewObject(captor.capture());
        NodeInstance saved = captor.getValue();
        assertEquals(NodeInstance.TASK_ASSIGN_TYPE_STATIC, saved.getTaskAssigned());
        assertEquals("u1", saved.getUserCode());
        assertEquals("T", saved.getRunToken());
    }

    /** C 节点静态分配但解析不出人员：抛 NodeUserNotFound。 */
    @Test
    void optNodeNoUserThrows() {
        FlowInstance flowInst = newFlowInstance();
        NodeInfo optNode = newNode("n-opt", NodeInfo.NODE_TYPE_OPT, NodeInfo.OPT_RUN_TYPE_NORMAL);
        stubAssigneeResolution(optNode, Set.of(), new HashSet<>());

        assertThrows(ObjectException.class, () -> flowExecutionService.submitToNextOptNode(
            optNode, "T", flowInst, newFlowInfo(), null, "", null, baseOptions(), varTrans));
        verify(nodeInstanceDao, never()).saveNewObject(any(NodeInstance.class));
    }

    /** C 节点静态分配解析出多人：必须唯一人员，抛冲突。 */
    @Test
    void optNodeMultipleUsersThrowsConflict() {
        FlowInstance flowInst = newFlowInstance();
        NodeInfo optNode = newNode("n-opt", NodeInfo.NODE_TYPE_OPT, NodeInfo.OPT_RUN_TYPE_NORMAL);
        stubAssigneeResolution(optNode, Set.of(), Set.of("u1", "u2"));

        assertThrows(ObjectException.class, () -> flowExecutionService.submitToNextOptNode(
            optNode, "T", flowInst, newFlowInfo(), null, "", null, baseOptions(), varTrans));
    }

    /** C 节点 optType=B（动态）：标记动态分配，不校验人数。 */
    @Test
    void optNodeDynamicAssignKeepsDynamic() {
        FlowInstance flowInst = newFlowInstance();
        NodeInfo optNode = newNode("n-opt", NodeInfo.NODE_TYPE_OPT, NodeInfo.OPT_RUN_TYPE_DYNAMIC);
        stubAssigneeResolution(optNode, Set.of(), Set.of("u1", "u2"));

        flowExecutionService.submitToNextOptNode(
            optNode, "T", flowInst, newFlowInfo(), null, "", null, baseOptions(), varTrans);

        ArgumentCaptor<NodeInstance> captor = ArgumentCaptor.forClass(NodeInstance.class);
        verify(nodeInstanceDao).saveNewObject(captor.capture());
        assertEquals(NodeInstance.TASK_ASSIGN_TYPE_DYNAMIC, captor.getValue().getTaskAssigned());
    }

    // ==== 3. submitToNextOptNode：自动节点 / 子流程 / 同步节点 ====

    /** D 节点 optType=S（脚本）：执行脚本后自动提交（递归 submitOptInside）。 */
    @Test
    void autoScriptNodeRunsScriptAndAutoSubmits() {
        FlowInstance flowInst = newFlowInstance();
        NodeInfo autoNode = newNode("n-auto", NodeInfo.NODE_TYPE_AUTO, NodeInfo.AUTO_NODE_OPT_CODE_SCRIPT);
        autoNode.setOptParam(com.alibaba.fastjson2.JSONObject.of("script", "setValue(\"x\",1)"));
        stubAssigneeResolution(autoNode, Set.of(), Set.of());
        when(flowScriptRuntime.runFlowScript(eq("setValue(\"x\",1)"), eq(flowInst),
            any(NodeInstance.class), eq(varTrans), any(FlowOptParamOptions.class)))
            .thenReturn(Map.of("x", 1));
        doReturn(List.of("auto-next")).when(flowExecutionService).submitOptInside(
            any(SubmitOptOptions.class), any(NodeInstance.class), any(FlowInstance.class),
            any(VariableTranslate.class), anyBoolean(), anyBoolean(), anyBoolean());

        List<String> result = flowExecutionService.submitToNextOptNode(
            autoNode, "T", flowInst, newFlowInfo(), null, "", null, baseOptions(), varTrans);

        verify(flowScriptRuntime).runFlowScript(eq("setValue(\"x\",1)"), eq(flowInst),
            any(NodeInstance.class), eq(varTrans), any(FlowOptParamOptions.class));
        // 返回 = 自身节点 + 自动提交递归产生的后续节点
        assertEquals(2, result.size());
        assertTrue(result.contains("auto-next"));
    }

    /** D 节点 optType=C（调 DDE API）：runAutoOperator 返回 false（失败/暂停）时不自动提交。 */
    @Test
    void autoApiNodeNeedSubmitFalseSkipsRecursion() {
        FlowInstance flowInst = newFlowInstance();
        NodeInfo autoNode = newNode("n-auto", NodeInfo.NODE_TYPE_AUTO, NodeInfo.AUTO_NODE_OPT_CODE_CALL);
        stubAssigneeResolution(autoNode, Set.of(), Set.of());
        when(callDdeApi.runAutoOperator(eq(varTrans), eq(flowInst), any(NodeInstance.class),
            eq(autoNode), anyString(), any())).thenReturn(false);

        List<String> result = flowExecutionService.submitToNextOptNode(
            autoNode, "T", flowInst, newFlowInfo(), null, "", null, baseOptions(), varTrans);

        verify(callDdeApi).runAutoOperator(eq(varTrans), eq(flowInst), any(NodeInstance.class),
            eq(autoNode), anyString(), any());
        assertEquals(1, result.size(), "API 失败时仅返回自身节点，不自动提交");
        verify(flowExecutionService, never()).submitOptInside(any(SubmitOptOptions.class),
            any(NodeInstance.class), any(FlowInstance.class), any(VariableTranslate.class),
            anyBoolean(), anyBoolean(), anyBoolean());
    }

    /** S 子流程节点：创建子流程实例并返回子流程首节点。 */
    @Test
    void subflowNodeStartsChildFlow() {
        FlowInstance flowInst = newFlowInstance();
        NodeInfo subNode = newNode("n-sub", NodeInfo.NODE_TYPE_SUBFLOW, null);
        subNode.setSubFlowCode("SUB_FLOW");
        stubAssigneeResolution(subNode, Set.of(), Set.of("owner"));

        FlowInstance childFlow = newFlowInstance();
        NodeInstance childFirst = new NodeInstance();
        childFirst.setNodeInstId("child-first");
        childFirst.setCreateTime(new Date());
        childFlow.addNodeInstance(childFirst);
        when(flowInfoDao.getLastVersion("SUB_FLOW")).thenReturn(3);
        doReturn(childFlow).when(flowExecutionService)
            .createInstanceInside(any(CreateFlowOptions.class), any(VariableTranslate.class));

        List<String> result = flowExecutionService.submitToNextOptNode(
            subNode, "T", flowInst, newFlowInfo(), null, "", null, baseOptions(), varTrans);

        ArgumentCaptor<CreateFlowOptions> optionsCaptor = ArgumentCaptor.forClass(CreateFlowOptions.class);
        verify(flowExecutionService).createInstanceInside(optionsCaptor.capture(), any(VariableTranslate.class));
        assertEquals("SUB_FLOW", optionsCaptor.getValue().getFlowCode());
        assertEquals(3, optionsCaptor.getValue().getFlowVersion());
        ArgumentCaptor<NodeInstance> savedCaptor = ArgumentCaptor.forClass(NodeInstance.class);
        verify(nodeInstanceDao).saveNewObject(savedCaptor.capture());
        assertEquals(NodeInstance.NODE_STATE_WAITE_SUBPROCESS, savedCaptor.getValue().getNodeState());
        assertEquals("owner", savedCaptor.getValue().getUserCode());
        assertTrue(result.contains("child-first"));
    }

    /** E 同步节点 optType=M（消息）：存在积压事件时直接消费并自动提交。 */
    @Test
    void syncMessageNodeConsumesBacklogEvent() {
        FlowInstance flowInst = newFlowInstance();
        NodeInfo syncNode = newNode("n-sync", NodeInfo.NODE_TYPE_SYNC, NodeInfo.SYNC_NODE_TYPE_MESSAGE);
        syncNode.setOptCode("evtName");
        stubAssigneeResolution(syncNode, Set.of(), Set.of());
        FlowEventInfo backlog = new FlowEventInfo();
        when(flowEventManager.getEventByFlowEvent("fi1", "evtName")).thenReturn(backlog);
        doReturn(List.of()).when(flowExecutionService).submitOptInside(
            any(SubmitOptOptions.class), any(NodeInstance.class), any(FlowInstance.class),
            any(VariableTranslate.class), anyBoolean(), anyBoolean(), anyBoolean());

        flowExecutionService.submitToNextOptNode(
            syncNode, "T", flowInst, newFlowInfo(), null, "", null, baseOptions(), varTrans);

        verify(flowEventManager).updateEvent(backlog);
        assertEquals(FlowEventInfo.OPT_STATE_SUCCESS, backlog.getOptState());
        verify(flowExecutionService).submitOptInside(any(SubmitOptOptions.class),
            any(NodeInstance.class), eq(flowInst), any(VariableTranslate.class),
            anyBoolean(), anyBoolean(), anyBoolean());
    }

    // ==== 4. submitToNextRouterNode：五种路由展开 ====

    /** D 分支路由：只走第一条命中的流转线。 */
    @Test
    void branchRouterSubmitsFirstMatched() {
        NodeInfo router = newNode("n-r", NodeInfo.NODE_TYPE_ROUTE, NodeInfo.ROUTER_TYPE_BRANCH);
        FlowTransition t1 = newTransition("t1", "n-next");
        when(flowRoutingService.selectTransitions(any(FlowInstance.class), any(),
            anyString(), eq(router), any(), eq(varTrans))).thenReturn(Set.of(t1));
        when(nodeInfoDao.getObjectById("n-next")).thenReturn(newNode("n-next", NodeInfo.NODE_TYPE_OPT, "A"));
        doReturn(List.of("branch-next")).when(flowExecutionService).submitToNextNode(
            any(NodeInfo.class), anyString(), any(FlowInstance.class), any(FlowInfo.class),
            any(), anyString(), any(FlowTransition.class), any(FlowOptParamOptions.class),
            any(FlowVariableTranslate.class));

        List<String> result = flowExecutionService.submitToNextRouterNode(
            router, "T", newFlowInstance(), newFlowInfo(), newPreNodeInst("T.1"),
            "", newTransition("t0", "n-r"), baseOptions(), varTrans);

        assertEquals(List.of("branch-next"), result);
        verify(flowExecutionService).submitToNextNode(any(NodeInfo.class), eq("T"),
            any(FlowInstance.class), any(FlowInfo.class), any(), anyString(),
            eq(t1), any(FlowOptParamOptions.class), any(FlowVariableTranslate.class));
    }

    /** H 并行路由：所有命中流转线以子令牌（T.1、T.2）展开。 */
    @Test
    void parallelRouterExpandsAllWithSubTokens() {
        NodeInfo router = newNode("n-r", NodeInfo.NODE_TYPE_ROUTE, NodeInfo.ROUTER_TYPE_PARALLEL);
        FlowTransition t1 = newTransition("t1", "n-next1");
        FlowTransition t2 = newTransition("t2", "n-next2");
        when(flowRoutingService.selectTransitions(any(FlowInstance.class), any(),
            anyString(), eq(router), any(), eq(varTrans))).thenReturn(Set.of(t1, t2));
        when(nodeInfoDao.getObjectById(anyString()))
            .thenReturn(newNode("n-next", NodeInfo.NODE_TYPE_OPT, "A"));
        doReturn(List.of("pn")).when(flowExecutionService).submitToNextNode(
            any(NodeInfo.class), anyString(), any(FlowInstance.class), any(FlowInfo.class),
            any(), anyString(), any(FlowTransition.class), any(FlowOptParamOptions.class),
            any(FlowVariableTranslate.class));

        List<String> result = flowExecutionService.submitToNextRouterNode(
            router, "T", newFlowInstance(), newFlowInfo(), newPreNodeInst("T.1"),
            "", null, baseOptions(), varTrans);

        assertEquals(2, result.size());
        ArgumentCaptor<String> tokenCaptor = ArgumentCaptor.forClass(String.class);
        verify(flowExecutionService, org.mockito.Mockito.times(2)).submitToNextNode(
            any(NodeInfo.class), tokenCaptor.capture(), any(FlowInstance.class), any(FlowInfo.class),
            any(), anyString(), any(FlowTransition.class), any(FlowOptParamOptions.class),
            any(FlowVariableTranslate.class));
        assertEquals(Set.of("T.1", "T.2"), Set.copyOf(tokenCaptor.getAllValues()));
    }

    /** 分支/并行无后续流转线：游离分支静默返回空，主干抛 NextNodeNotFound。 */
    @Test
    void routerWithoutTransitionIsolatedReturnsEmptyButTrunkThrows() {
        NodeInfo router = newNode("n-r", NodeInfo.NODE_TYPE_ROUTE, NodeInfo.ROUTER_TYPE_BRANCH);
        when(flowRoutingService.selectTransitions(any(FlowInstance.class), any(),
            anyString(), eq(router), any(), eq(varTrans))).thenReturn(Set.of());

        // 游离分支：静默返回空
        List<String> isolated = flowExecutionService.submitToNextRouterNode(
            router, "R.0001", newFlowInstance(), newFlowInfo(), newPreNodeInst("R.0001"),
            "", null, baseOptions(), varTrans);
        assertTrue(isolated.isEmpty());

        // 主干：抛 NextNodeNotFound
        assertThrows(ObjectException.class, () -> flowExecutionService.submitToNextRouterNode(
            router, "T", newFlowInstance(), newFlowInfo(), newPreNodeInst("T.1"),
            "", null, baseOptions(), varTrans));
    }

    /** E 汇聚路由：所有子分支已提交（left=0）时关闭兄弟节点并向后流转。 */
    @Test
    void collectRouterSubmitsWhenAllSubmitted() {
        NodeInfo router = newNode("n-r", NodeInfo.NODE_TYPE_ROUTE, NodeInfo.ROUTER_TYPE_COLLECT);
        router.setStageCode("S1"); // mock FlowInstance 下避开"新建阶段"分支（getFlowStageByCode 返回 null 即跳过）
        FlowInstance flowInst = mock(FlowInstance.class);
        NodeInstance preInst = newPreNodeInst("T.1");
        when(flowInst.calcSubmitSubNodeTokensByToken("T", preInst))
            .thenReturn(new ImmutableTriple<>(0, 2, new HashSet<>()));
        NodeInstance sibling = newPreNodeInst("T.2"); // 活动兄弟节点，应被强制关闭
        // 可变集合：生产代码会对返回值 removeIf，Set.of 不可变会抛 UnsupportedOperation
        when(flowInst.findAllActiveSubNodeInstByToken("T"))
            .thenReturn(new java.util.HashSet<>(Set.of(sibling)));
        FlowTransition outTran = newTransition("out", "n-after");
        when(flowRoutingService.selectOptNodeTransition(eq(router), any())).thenReturn(outTran);
        when(nodeInfoDao.getObjectById("n-after")).thenReturn(newNode("n-after", NodeInfo.NODE_TYPE_OPT, "A"));
        doReturn(List.of("collected")).when(flowExecutionService).submitToNextNode(
            any(NodeInfo.class), anyString(), any(FlowInstance.class), any(FlowInfo.class),
            any(), anyString(), any(FlowTransition.class), any(FlowOptParamOptions.class),
            any(FlowVariableTranslate.class));

        List<String> result = flowExecutionService.submitToNextRouterNode(
            router, "T.1", flowInst, newFlowInfo(), preInst, "", null, baseOptions(), varTrans);

        assertEquals(List.of("collected"), result);
        // 兄弟节点被强制关闭
        verify(nodeInstanceDao).updateObject(sibling);
        assertEquals(NodeInstance.NODE_STATE_FORCE, sibling.getNodeState());
    }

    /** G 多实例路由（U 人员型）：按人员逐个展开，锁定办理人并保存 cu_ 持久变量。 */
    @Test
    void multiInstUserRouterExpandsPerUserWithLock() {
        NodeInfo router = newNode("n-r", NodeInfo.NODE_TYPE_ROUTE, NodeInfo.ROUTER_TYPE_MULTI_INST);
        router.setMultiInstType(NodeInfo.ROUTER_MULTI_TYPE_USER);
        router.setNodeCode("review");
        FlowTransition outTran = newTransition("out", "n-task");
        when(flowRoutingService.selectOptNodeTransition(eq(router), any())).thenReturn(outTran);
        NodeInfo taskNode = newNode("n-task", NodeInfo.NODE_TYPE_OPT, "A");
        when(nodeInfoDao.getObjectById("n-task")).thenReturn(taskNode);
        NodeInstance preInst = newPreNodeInst("T");
        when(flowAssigneeResolver.calcNodeUnitAndOperator(any(FlowInstance.class), eq(preInst),
            eq("T"), eq(router), any(FlowOptParamOptions.class), eq(varTrans)))
            .thenReturn(new LeftRightPair<>(new HashSet<>(), Set.of("u1", "u2")));
        doReturn(List.of("mi")).when(flowExecutionService).submitToNextNode(
            any(NodeInfo.class), anyString(), any(FlowInstance.class), any(FlowInfo.class),
            any(), anyString(), any(FlowTransition.class), any(FlowOptParamOptions.class),
            any(FlowVariableTranslate.class));

        List<String> result = flowExecutionService.submitToNextRouterNode(
            router, "T", newFlowInstance(), newFlowInfo(), preInst, "", null, baseOptions(), varTrans);

        assertEquals(2, result.size());
        // 每个实例保存 cu_ 持久变量（Set 迭代顺序不定，按 token 断言）
        verify(flowVariableService, org.mockito.Mockito.times(2))
            .saveFlowNodeVariable(eq("fi1"), anyString(), eq("cu_review"), anyString());
        // 展开时锁定办理人
        ArgumentCaptor<FlowOptParamOptions> optionsCaptor = ArgumentCaptor.forClass(FlowOptParamOptions.class);
        verify(flowExecutionService, org.mockito.Mockito.times(2)).submitToNextNode(
            any(NodeInfo.class), anyString(), any(FlowInstance.class), any(FlowInfo.class),
            any(), anyString(), any(FlowTransition.class), optionsCaptor.capture(),
            any(FlowVariableTranslate.class));
        assertTrue(optionsCaptor.getAllValues().stream().allMatch(FlowOptParamOptions::isLockOptUser));
        assertEquals(Set.of("u1", "u2"),
            Set.copyOf(optionsCaptor.getAllValues().stream()
                .map(FlowOptParamOptions::getWorkUserCode).toList()));
    }

    // ==== R-B 并发收口 ====

    /** 主提交路径条件更新 0 行（节点已被并发提交）必须抛 IncorrectNodeState，报错携带库里真实节点状态。 */
    @Test
    void submitOptInside_conditionalUpdateZeroThrows() {
        FlowInstance flowInst = newFlowInstance();
        NodeInstance nodeInst = newPreNodeInst("T");
        nodeInst.setNodeId("n-opt");
        NodeInfo optNode = newNode("n-opt", NodeInfo.NODE_TYPE_OPT, "A");
        when(flowInfoDao.getFlowDefineWithReferencesById("f1", 1)).thenReturn(newFlowInfo());
        when(nodeInfoDao.getObjectById("n-opt")).thenReturn(optNode);
        when(flowAssigneeResolver.checkTaskGrantor(eq(nodeInst), anyString())).thenReturn("user0");
        SubmitOptOptions options = SubmitOptOptions.create().nodeInst("pre-T");
        options.user("user0").tenant("t1");
        when(flowRoutingService.selectOptNodeTransition(eq(optNode), any())).thenReturn(newTransition("t1", "n-next"));
        when(nodeInstanceDao.updateNodeInstWithStateCheck(any(NodeInstance.class))).thenReturn(0);
        // 冲突后 FOR UPDATE 读回的库里真实状态
        when(nodeInstanceDao.getNodeStateForUpdate("pre-T")).thenReturn("F");

        ObjectException ex = assertThrows(ObjectException.class, () -> flowExecutionService.submitOptInside(
            options, nodeInst, flowInst, varTrans, false, false, false));
        assertEquals(net.locode.platform.workflow.commons.WorkflowException.IncorrectNodeState,
            ex.getExceptionCode());

        // 报错文案带节点实例 ID 与真实状态（此前恒为 null）
        ArgumentCaptor<Object[]> argsCaptor = ArgumentCaptor.forClass(Object[].class);
        verify(messageSource).getMessage(eq("workflow.654.node_incorrect_state"),
            argsCaptor.capture(), any(), any());
        assertEquals("pre-T", argsCaptor.getValue()[2]);
        assertEquals("F", argsCaptor.getValue()[3]);
    }

    /** closeNodeInstanceInside 的 W 态防重：条件更新 0 行（已被并发关闭）不触发子流程结束。 */
    @Test
    void closeNode_WaitSubprocessZeroUpdateSkipsEndInstance() {
        NodeInstance wNode = newPreNodeInst("T");
        wNode.setNodeState(NodeInstance.NODE_STATE_WAITE_SUBPROCESS);
        wNode.setSubFlowInstId("sub-flow-1");
        when(nodeInstanceDao.closeNodeInstIfStateIn(eq(wNode), any(), anyString(), any(), anyString()))
            .thenReturn(0);

        flowExecutionService.closeNodeInstanceInside(List.of(wNode),
            new Date(), "user0", NodeInstance.NODE_STATE_FORCE);

        // 并发已关闭：不再级联结束子流程
        verify(flowInstanceDao, never()).getObjectById("sub-flow-1");
    }

    /** closeNodeInstanceInside 的 W 态命中（1 行）才结束子流程。 */
    @Test
    void closeNode_WaitSubprocessHitEndsSubFlow() {
        NodeInstance wNode = newPreNodeInst("T");
        wNode.setNodeState(NodeInstance.NODE_STATE_WAITE_SUBPROCESS);
        wNode.setSubFlowInstId("sub-flow-1");
        when(nodeInstanceDao.closeNodeInstIfStateIn(eq(wNode), any(), anyString(), any(), anyString()))
            .thenReturn(1);
        FlowInstance subFlow = newFlowInstance();
        subFlow.setFlowInstId("sub-flow-1");
        when(flowInstanceDao.getObjectById("sub-flow-1")).thenReturn(subFlow);

        flowExecutionService.closeNodeInstanceInside(List.of(wNode),
            new Date(), "user0", NodeInstance.NODE_STATE_FORCE);

        verify(flowInstanceDao).getObjectById("sub-flow-1");
        verify(flowInstanceDao).updateObject(subFlow);
    }

    /** endFlowInstance 防重：条件置 C 返回 0 行（另一并发已终结）时跳过结束节点创建。 */
    @Test
    void endFlowInstance_zeroUpdateSkipsEndNode() {
        FlowInstance flowInst = newFlowInstance();
        when(flowInstanceDao.updateInstStateIfIn(eq("fi1"), any(), eq("C"), anyString())).thenReturn(0);

        flowExecutionService.endFlowInstance(flowInst, newFlowInfo(), newNode("n-end", "F", null),
            "", null, "pre-1", "user0", "unit1", varTrans);

        verify(nodeInstanceDao, never()).saveNewObject(any(NodeInstance.class));
    }

    // ==== 构造助手 ====

    /** Selects fixture rows by every supplied PO property, instead of returning a
     * duplicate unconditionally. Missing business or tenant conditions alter behavior. */
    private void stubDuplicateLookup(List<FlowInstance> stored) {
        when(flowInstanceDao.getObjectByProperties(anyMap())).thenAnswer(invocation -> {
            Map<String, Object> conditions = invocation.getArgument(0);
            for (FlowInstance instance : stored) {
                JSONObject fields = JSONObject.from(instance);
                if (conditions.entrySet().stream().allMatch(entry ->
                    Objects.equals(fields.get(entry.getKey()), entry.getValue()))) {
                    return instance;
                }
            }
            return null;
        });
    }

    private WorkflowExecutionContext trustedBusinessContext() {
        FlowInfo definition = newFlowInfo();
        definition.setApplicationId("a1");
        definition.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        definition.setDeleted(false);
        when(flowInfoDao.getFlowDefineById("f1", 1)).thenReturn(definition);
        return WorkflowExecutionContext.builder().topUnit("t1").applicationId("a1").build();
    }

    private static CreateFlowOptions taggedBusinessOptions(String businessId) {
        CreateFlowOptions options = new CreateFlowOptions();
        options.setFlowCode("f1");
        options.setFlowVersion(1);
        options.setFlowOptId(businessId);
        options.setFlowOptTag("LEAVE");
        return options;
    }

    private static FlowInstance taggedBusinessInstance(String instanceId, String businessId, String tenant) {
        FlowInstance instance = newFlowInstance();
        instance.setApplicationId("a1");
        instance.setFlowInstId(instanceId);
        instance.setFlowOptId(businessId);
        instance.setFlowOptTag("LEAVE");
        instance.setTopUnit(tenant);
        return instance;
    }

    private static FlowInstance newFlowInstance() {
        FlowInstance flowInst = new FlowInstance();
        flowInst.setFlowInstId("fi1");
        flowInst.setFlowCode("f1");
        flowInst.setFlowVersion(1);
        flowInst.setInstState(FlowInstance.FLOW_STATE_NORMAL);
        flowInst.setTopUnit("t1");
        return flowInst;
    }

    private static FlowInfo newFlowInfo() {
        FlowInfo flowInfo = new FlowInfo();
        flowInfo.setFlowCode("f1");
        flowInfo.setFlowVersion(1);
        flowInfo.setTopUnit("t1");
        flowInfo.setTransList(new java.util.ArrayList<>());
        flowInfo.setNodeList(new java.util.ArrayList<>());
        return flowInfo;
    }

    private static NodeInfo newNode(String nodeId, String nodeType, String optType) {
        NodeInfo node = new NodeInfo();
        node.setNodeId(nodeId);
        node.setNodeCode(nodeId);
        node.setNodeType(nodeType);
        node.setOptType(optType);
        return node;
    }

    private static NodeInstance newPreNodeInst(String runToken) {
        NodeInstance preInst = new NodeInstance();
        preInst.setNodeInstId("pre-" + runToken);
        preInst.setFlowInstId("fi1");
        preInst.setRunToken(runToken);
        preInst.setNodeState(NodeInstance.NODE_STATE_NORMAL);
        preInst.setCreateTime(DatetimeOpt.currentUtilDate());
        return preInst;
    }

    private static FlowTransition newTransition(String transId, String endNodeId) {
        FlowTransition tran = new FlowTransition();
        tran.setTransId(transId);
        tran.setEndNodeId(endNodeId);
        return tran;
    }

    private static FlowOptParamOptions baseOptions() {
        FlowOptParamOptions options = FlowOptParamOptions.create();
        options.user("user0").tenant("t1").unit("unit1");
        return options;
    }

    /** 为 submitToNextOptNode 的角色解析段统一打桩（context + 7 参解析重载）。 */
    private void stubAssigneeResolution(NodeInfo node, Set<String> units, Set<String> users) {
        when(flowAssigneeResolver.createCalcUserUnitContext(any(FlowInstance.class), any(),
            anyString(), eq(node), any(FlowOptParamOptions.class), eq(varTrans)))
            .thenReturn(mock(net.locode.platform.framework.userunitengine.UserUnitFilterCalcContext.class));
        when(flowAssigneeResolver.calcNodeUnitAndOperator(any(),
            any(FlowInstance.class), anyString(), eq(node), any(FlowOptParamOptions.class), eq(varTrans)))
            .thenReturn(new LeftRightPair<>(units, users));
    }
}
