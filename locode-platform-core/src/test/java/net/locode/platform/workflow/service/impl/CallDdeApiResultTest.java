package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.VariableTranslate;

import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.BizOptFlowExecutor;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.engine.impl.RunOptApiImpl;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.CallApiLogManager;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.userunitengine.UserUnitFilterCalcContext;
import net.locode.platform.workflow.commons.WorkflowException;
import net.locode.platform.workflow.dao.FlowInstanceDao;
import net.locode.platform.workflow.dao.FlowStageDao;
import net.locode.platform.workflow.dao.FlowStageDefineDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.dto.FlowOptParamOptions;
import net.locode.platform.workflow.dto.SubmitOptOptions;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowStageDefine;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.FlowAssigneeResolver;
import net.locode.platform.workflow.service.utils.FlowVariableTranslate;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Real workflow auto-node -> CallDdeApi -> RunOptApi result boundary; no business writes. */
class CallDdeApiResultTest {
    private static final String RESULT_ERROR_KEY = "workflow.704.auto_run_node_result_failed";
    private FlowExecutionServiceImpl execution;
    private CallDdeApiImpl caller;
    private RunOptApiImpl runner;
    private OptApiInfo api;
    private BizOptFlowExecutor engine;
    private NodeInstanceDao nodes;
    private FlowVariableTranslate variables;
    private NodeInfo autoNode;
    private FlowInstance instance;
    private FlowInfo definition;
    private FlowOptParamOptions options;

    @BeforeEach
    void setup() {
        engine = Mockito.mock(BizOptFlowExecutor.class);
        api = new OptApiInfo();
        api.setOptApiId("auto-api");
        api.setTopUnit("tenant");
        api.setTaskType(ConstantValue.TASK_TYPE_POST);
        api.setDataOptDescJson(JSONObject.of("test", true));
        OptApiInfoDao apiDao = Mockito.mock(OptApiInfoDao.class);
        Mockito.when(apiDao.getObjectById("auto-api")).thenReturn(api);
        runner = new RunOptApiImpl();
        ReflectionTestUtils.setField(runner, "optApiInfoDao", apiDao);
        ReflectionTestUtils.setField(runner, "bizOptFlow", engine);
        ReflectionTestUtils.setField(runner, "callApiLogManager", Mockito.mock(CallApiLogManager.class));
        caller = new CallDdeApiImpl();
        ReflectionTestUtils.setField(caller, "runOptApi", runner);

        execution = Mockito.spy(new FlowExecutionServiceImpl());
        ReflectionTestUtils.setField(execution, "callDdeApi", caller);
        ReflectionTestUtils.setField(execution, "flowInstanceDao", Mockito.mock(FlowInstanceDao.class));
        nodes = Mockito.mock(NodeInstanceDao.class);
        ReflectionTestUtils.setField(execution, "nodeInstanceDao", nodes);
        ReflectionTestUtils.setField(execution, "flowStageDao", Mockito.mock(FlowStageDao.class));
        FlowStageDefineDao stages = Mockito.mock(FlowStageDefineDao.class);
        FlowStageDefine stage = new FlowStageDefine();
        stage.setStageCode("S");
        Mockito.when(stages.getStageDefineById(Mockito.any(), Mockito.any())).thenReturn(stage);
        ReflectionTestUtils.setField(execution, "flowStageDefineDao", stages);
        FlowAssigneeResolver assignees = Mockito.mock(FlowAssigneeResolver.class);
        ReflectionTestUtils.setField(execution, "flowAssigneeResolver", assignees);
        UserUnitFilterCalcContext context = Mockito.mock(UserUnitFilterCalcContext.class);
        Mockito.when(assignees.createCalcUserUnitContext(Mockito.any(), Mockito.any(),
            Mockito.anyString(), Mockito.any(), Mockito.any(), Mockito.any())).thenReturn(context);
        Mockito.when(assignees.calcNodeUnitAndOperator(Mockito.eq(context), Mockito.any(),
            Mockito.anyString(), Mockito.any(), Mockito.any(), Mockito.any()))
            .thenReturn(new LeftRightPair<>(Set.of(), Set.of()));
        variables = Mockito.mock(FlowVariableTranslate.class);

        autoNode = new NodeInfo();
        autoNode.setNodeId("auto-node");
        autoNode.setNodeCode("auto-node");
        autoNode.setNodeType(NodeInfo.NODE_TYPE_AUTO);
        autoNode.setOptType(NodeInfo.AUTO_NODE_OPT_CODE_CALL);
        autoNode.setOptCode("auto-api");
        autoNode.setOptParam(JSONObject.of("literalInput", "preserved"));
        instance = new FlowInstance();
        instance.setFlowInstId("flow-instance");
        instance.setFlowCode("flow-code");
        instance.setFlowVersion(1);
        instance.setFlowOptId("business-key");
        instance.setInstState(FlowInstance.FLOW_STATE_NORMAL);
        instance.setTopUnit("tenant");
        definition = new FlowInfo();
        definition.setFlowCode("flow-code");
        definition.setFlowVersion(1);
        definition.setNodeList(new ArrayList<>());
        definition.setTransList(new ArrayList<>());
        options = FlowOptParamOptions.create().user("actor").tenant("tenant").unit("unit");
        options.setCorrelationId("original-correlation");
        Mockito.doReturn(List.of("next-node")).when(execution).submitOptInside(
            Mockito.any(SubmitOptOptions.class), Mockito.any(NodeInstance.class),
            Mockito.any(FlowInstance.class), Mockito.any(VariableTranslate.class),
            Mockito.anyBoolean(), Mockito.anyBoolean(), Mockito.anyBoolean());
    }

    @Test
    void directInvocationInitializesTheNativeApiContextBeforeExecuting() throws Exception {
        DataOptResult successful = new DataOptResult();
        Mockito.when(engine.run(Mockito.eq(api), Mockito.any())).thenAnswer(invocation -> {
            DataOptContext context = invocation.getArgument(1);
            Assertions.assertSame(api, context.getOptApiInfo());
            Assertions.assertEquals("tenant", context.fetchTopUnit());
            return successful;
        });
        Assertions.assertSame(successful,
            runner.directCallApi("auto-api", Map.of(), "original-correlation"));
        Mockito.verify(engine).run(Mockito.eq(api), Mockito.any());
    }

    @Test
    void returnedEngineErrorDoesNotSubmitTheAutoNode() throws Exception {
        DataOptResult failed = DataOptResult.createExceptionResult(
            ResponseData.makeErrorMessage(ResponseData.ERROR_OPERATION, "private failure detail"));
        Mockito.when(engine.run(Mockito.any(), Mockito.any())).thenReturn(failed);
        assertResultFailure();
        Mockito.verify(engine).run(Mockito.any(), Mockito.any());
    }

    @Test
    void actualRunnerConvertsThrownEngineErrorAndCallerStillStops() throws Exception {
        Mockito.when(engine.run(Mockito.any(), Mockito.any())).thenThrow(
            new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "private failure detail"));
        assertResultFailure();
        Mockito.verify(engine).run(Mockito.any(), Mockito.any());
    }

    @Test
    void earlierErrorCannotBeHiddenByLaterSuccessfulData() throws Exception {
        DataOptResult failed = new DataOptResult();
        failed.setStepResponse("failed-step", ResponseData.makeErrorMessage(
            ResponseData.ERROR_OPERATION, "private failure detail"));
        failed.setStepResponse("last-step", ResponseData.makeResponseData("ok"));
        failed.setResultObject(Map.of("apparentSuccess", true));
        Mockito.when(engine.run(Mockito.any(), Mockito.any())).thenReturn(failed);
        assertResultFailure();
    }

    @Test
    void explicitFailureResponseWithoutStepErrorsStillStops() throws Exception {
        DataOptResult failed = new DataOptResult();
        failed.setResultObject(ResponseData.makeErrorMessage(
            ResponseData.ERROR_OPERATION, "private failure detail"));
        Assertions.assertFalse(failed.hasErrors());
        Mockito.when(engine.run(Mockito.any(), Mockito.any())).thenReturn(failed);
        assertResultFailure();
    }

    @Test
    void ordinaryBusinessDataAndOriginalCorrelationStillAdvanceExactlyOnce() throws Exception {
        DataOptResult successful = new DataOptResult();
        successful.setResultObject(Map.of("code", 503, "businessValue", "ordinary raw data"));
        Mockito.when(engine.run(Mockito.any(), Mockito.any())).thenAnswer(invocation -> {
            DataOptContext context = invocation.getArgument(1);
            Assertions.assertEquals("original-correlation", context.getRunId());
            Map<?, ?> parameters = (Map<?, ?>) context.getStackData(ConstantValue.REQUEST_PARAMS_TAG);
            Assertions.assertEquals("flow-instance", parameters.get("flowInstId"));
            Assertions.assertEquals("business-key", parameters.get("optId"));
            Assertions.assertEquals("preserved", parameters.get("literalInput"));
            return successful;
        });
        List<String> result = arrive();
        Assertions.assertTrue(result.contains("next-node"));
        assertSubmittedOnce();
        Mockito.verify(engine).run(Mockito.any(), Mockito.any());
    }

    @Test
    void explicitHttp200SuccessStillAdvances() throws Exception {
        DataOptResult successful = new DataOptResult();
        ResponseData response = ResponseData.makeErrorMessage(ResponseData.HTTP_OK, "ok");
        successful.setResultObject(response);
        Mockito.when(engine.run(Mockito.any(), Mockito.any())).thenReturn(successful);
        arrive();
        assertSubmittedOnce();
    }

    @Test
    void missingResultRemainsUnconfirmedAndIsNotRetried() {
        RunOptApi runner = Mockito.mock(RunOptApi.class);
        ReflectionTestUtils.setField(caller, "runOptApi", runner);
        assertResultFailure();
        Mockito.verify(runner).directCallApi(Mockito.eq("auto-api"), Mockito.anyMap(),
            Mockito.eq("original-correlation"));
    }

    @Test
    void thrownInvocationKeepsTheExistingControlledFailureAndDoesNotRetry() {
        RunOptApi runner = Mockito.mock(RunOptApi.class);
        Mockito.when(runner.directCallApi(Mockito.anyString(), Mockito.anyMap(), Mockito.any()))
            .thenThrow(new IllegalStateException("private transport detail"));
        ReflectionTestUtils.setField(caller, "runOptApi", runner);
        ObjectException error = Assertions.assertThrows(ObjectException.class, this::arrive);
        Assertions.assertEquals(WorkflowException.AutoRunNodeDubboError, error.getExceptionCode());
        Assertions.assertFalse(error.getMessage().contains("private transport detail"));
        assertNotSubmitted();
        Mockito.verify(runner).directCallApi(Mockito.anyString(), Mockito.anyMap(), Mockito.any());
    }

    private List<String> arrive() {
        return execution.submitToNextOptNode(autoNode, "T", instance, definition,
            null, "", null, options, variables);
    }

    private void assertResultFailure() {
        ObjectException error = Assertions.assertThrows(ObjectException.class, this::arrive);
        Assertions.assertEquals(WorkflowException.AutoRunNodeDubboError, error.getExceptionCode());
        Assertions.assertTrue(error.getMessage().contains(RESULT_ERROR_KEY));
        Assertions.assertFalse(error.getMessage().contains("private failure detail"));
        Assertions.assertEquals(FlowInstance.FLOW_STATE_NORMAL, instance.getInstState());
        assertNotSubmitted();
        Mockito.verify(nodes).saveNewObject(Mockito.argThat(node ->
            "auto-node".equals(node.getNodeId())
                && NodeInstance.NODE_STATE_NORMAL.equals(node.getNodeState())));
    }

    private void assertNotSubmitted() {
        Mockito.verify(execution, Mockito.never()).submitOptInside(
            Mockito.any(SubmitOptOptions.class), Mockito.any(NodeInstance.class),
            Mockito.any(FlowInstance.class), Mockito.any(VariableTranslate.class),
            Mockito.anyBoolean(), Mockito.anyBoolean(), Mockito.anyBoolean());
    }

    private void assertSubmittedOnce() {
        Mockito.verify(execution).submitOptInside(Mockito.any(SubmitOptOptions.class),
            Mockito.any(NodeInstance.class), Mockito.any(FlowInstance.class),
            Mockito.any(VariableTranslate.class), Mockito.eq(false), Mockito.eq(true), Mockito.eq(false));
    }
}
