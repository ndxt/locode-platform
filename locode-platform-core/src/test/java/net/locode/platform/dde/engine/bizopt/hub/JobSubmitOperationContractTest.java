package net.locode.platform.dde.engine.bizopt.hub;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.JobOrchestrationService;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.Test;

import java.util.Date;
import java.util.Locale;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class JobSubmitOperationContractTest {

    @Test
    void createsPendingAndReturnsImmediatelyShapedResult() throws Exception {
        JobOrchestrationService service = mock(JobOrchestrationService.class);
        JobRun run = new JobRun();
        run.setRunId("run-1");
        run.setOptApiId("api-b");
        run.setJobState("PENDING");
        run.setBusinessDate(new Date(1000L));
        run.setTriggerType("MANUAL");
        when(service.submitPending(eq("api-b"), eq("tenant-a"), eq("app-a"), isNull(), any()))
            .thenReturn(new JobOrchestrationService.Submission(run, false));

        OptApiInfo current = new OptApiInfo();
        current.setTopUnit("tenant-a");
        current.setApplicationId("app-a");
        DataOptContext context = new DataOptContext(Locale.CHINA);
        context.setOptApiInfo(current);
        JSONObject params = new JSONObject();
        params.put("optApiId", "api-b");
        params.put("businessDate", "2026-08-07");
        params.put("variables", JSONObject.of("batch", 1));

        BizModel model = new BizModel();
        ResponseData response = new JobSubmitOperation(service)
            .runOpt(model, node(params), context);

        assertEquals(ResponseData.RESULT_OK, response.getCode());
        JSONObject output = (JSONObject) model.getDataSet("job-submit-node");
        assertEquals("run-1", output.getString("runId"));
        assertEquals("PENDING", output.getString("jobState"));
        assertFalse(output.getBooleanValue("deduplicated"));
        verify(service).submitPending(eq("api-b"), eq("tenant-a"), eq("app-a"), isNull(),
            argThat(spec -> "MANUAL".equals(spec.triggerType())
                && spec.businessDate() != null
                && "1".equals(spec.variables().getString("batch"))));
    }

    @Test
    void rejectsMissingTenantBeforeWriting() throws Exception {
        JobOrchestrationService service = mock(JobOrchestrationService.class);
        DataOptContext context = new DataOptContext(Locale.CHINA);
        JSONObject params = JSONObject.of("optApiId", "api-b");

        ResponseData response = new JobSubmitOperation(service)
            .runOpt(new BizModel(), node(params), context);

        assertNotEquals(ResponseData.RESULT_OK, response.getCode());
        verifyNoInteractions(service);
    }

    private static OptNode node(JSONObject params) {
        JSONObject node = new JSONObject();
        node.put("id", "job-submit-node");
        node.put("type", "jobSubmit");
        node.put("callParams", params);
        return new OptNode(node);
    }
}
