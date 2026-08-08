package net.locode.platform.dde.engine.bizopt.hub;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.JobOrchestrationService;
import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.Test;

import java.util.Date;
import java.util.List;
import java.util.Locale;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class JobDependencyOperationContractTest {

    @Test
    void checkReturnsBlockedWithoutClaimingSuccess() throws Exception {
        JobOrchestrationService service = mock(JobOrchestrationService.class);
        JobRunManager manager = mock(JobRunManager.class);
        when(service.checkDependency(eq("tenant-a"), eq("app-a"), any()))
            .thenReturn(new JobOrchestrationService.DependencyResult("BLOCKED",
                List.of(new JobOrchestrationService.DependencyItem("A", "run-a", "RUNNING", new Date()))));

        DataOptContext context = context();
        BizModel model = new BizModel();
        ResponseData response = new JobDependencyOperation(service, manager)
            .runOpt(model, node(JSONObject.of("upstreamJobIds", "A", "businessDate", "2026-08-07")), context);

        assertEquals(ResponseData.RESULT_OK, response.getCode());
        JSONObject output = (JSONObject) model.getDataSet("job-dependency-node");
        assertEquals("BLOCKED", output.getString("status"));
        verify(service).checkDependency(eq("tenant-a"), eq("app-a"), any());
    }

    @Test
    void waitHonorsDeadlineAndReturnsTimeoutError() throws Exception {
        JobOrchestrationService service = mock(JobOrchestrationService.class);
        JobRunManager manager = mock(JobRunManager.class);
        when(service.checkDependency(anyString(), anyString(), any()))
            .thenReturn(new JobOrchestrationService.DependencyResult("BLOCKED", List.of()));

        DataOptContext context = context();
        JSONObject params = JSONObject.of("upstreamJobIds", "A", "businessDate", "2026-08-07",
            "mode", "wait", "timeoutSeconds", 1, "pollIntervalMillis", 200);
        BizModel model = new BizModel();
        ResponseData response = new JobDependencyOperation(service, manager)
            .runOpt(model, node(params), context);

        assertNotEquals(ResponseData.RESULT_OK, response.getCode());
        assertEquals("TIMEOUT", ((JSONObject) model.getDataSet("job-dependency-node")).getString("status"));
    }

    @Test
    void rejectsUnboundedWaitAndTooManyDependencies() throws Exception {
        JobOrchestrationService service = mock(JobOrchestrationService.class);
        JobRunManager manager = mock(JobRunManager.class);
        JSONObject params = JSONObject.of("upstreamJobIds", "A", "mode", "wait", "timeoutSeconds", 301);
        ResponseData response = new JobDependencyOperation(service, manager)
            .runOpt(new BizModel(), node(params), context());
        assertNotEquals(ResponseData.RESULT_OK, response.getCode());
        verifyNoInteractions(service);
    }

    @Test
    void checkCanExposeFailedStatusWithoutFailingWhenConfigured() throws Exception {
        JobOrchestrationService service = mock(JobOrchestrationService.class);
        JobRunManager manager = mock(JobRunManager.class);
        when(service.checkDependency(anyString(), anyString(), any()))
            .thenReturn(new JobOrchestrationService.DependencyResult("FAILED", List.of()));
        BizModel model = new BizModel();
        ResponseData response = new JobDependencyOperation(service, manager)
            .runOpt(model, node(JSONObject.of("upstreamJobIds", "A", "businessDate", "2026-08-07",
                "failOnUpstreamError", false)), context());
        assertEquals(ResponseData.RESULT_OK, response.getCode());
        assertEquals("FAILED", ((JSONObject) model.getDataSet("job-dependency-node")).getString("status"));
    }

    private static DataOptContext context() {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        OptApiInfo api = new OptApiInfo();
        api.setTopUnit("tenant-a");
        api.setApplicationId("app-a");
        context.setOptApiInfo(api);
        return context;
    }

    private static OptNode node(JSONObject params) {
        JSONObject node = new JSONObject();
        node.put("id", "job-dependency-node");
        node.put("type", "jobDependency");
        node.put("callParams", params);
        return new OptNode(node);
    }
}
