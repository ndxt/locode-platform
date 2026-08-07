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

class JobRunControlOperationContractTest {

    @Test
    void cancelReturnsIdempotentTerminalResult() throws Exception {
        JobOrchestrationService service = mock(JobOrchestrationService.class);
        JobRun run = run("run-1", "SUCCESS");
        when(service.cancel("run-1", "tenant-a", "app-a"))
            .thenReturn(new JobOrchestrationService.ControlResult(run, true));

        BizModel model = new BizModel();
        ResponseData response = new JobRunControlOperation(service)
            .runOpt(model, node("cancel", "run-1"), context());

        assertEquals(ResponseData.RESULT_OK, response.getCode());
        JSONObject output = (JSONObject) model.getDataSet("job-run-control-node");
        assertTrue(output.getBooleanValue("alreadyTerminal"));
        assertEquals("SUCCESS", output.getString("jobState"));
    }

    @Test
    void pauseAndResumeAreNotExposedAsWorkingActions() throws Exception {
        JobOrchestrationService service = mock(JobOrchestrationService.class);
        ResponseData pause = new JobRunControlOperation(service)
            .runOpt(new BizModel(), node("pause", "run-1"), context());
        ResponseData resume = new JobRunControlOperation(service)
            .runOpt(new BizModel(), node("resume", "run-1"), context());
        assertNotEquals(ResponseData.RESULT_OK, pause.getCode());
        assertNotEquals(ResponseData.RESULT_OK, resume.getCode());
        verifyNoInteractions(service);
    }

    @Test
    void rerunReturnsNewPendingRun() throws Exception {
        JobOrchestrationService service = mock(JobOrchestrationService.class);
        JobRun run = run("run-2", "PENDING");
        when(service.rerun("run-1", "tenant-a", "app-a")).thenReturn(run);
        BizModel model = new BizModel();
        ResponseData response = new JobRunControlOperation(service)
            .runOpt(model, node("rerun", "run-1"), context());
        assertEquals(ResponseData.RESULT_OK, response.getCode());
        assertEquals("run-2", ((JSONObject) model.getDataSet("job-run-control-node")).getString("runId"));
        verify(service).rerun("run-1", "tenant-a", "app-a");
    }

    private static JobRun run(String id, String state) {
        JobRun run = new JobRun();
        run.setRunId(id);
        run.setOptApiId("api-a");
        run.setJobState(state);
        run.setBusinessDate(new Date());
        run.setTriggerType("MANUAL");
        return run;
    }

    private static DataOptContext context() {
        DataOptContext context = new DataOptContext(Locale.CHINA);
        OptApiInfo api = new OptApiInfo();
        api.setTopUnit("tenant-a");
        api.setApplicationId("app-a");
        context.setOptApiInfo(api);
        return context;
    }

    private static OptNode node(String action, String runId) {
        JSONObject node = new JSONObject();
        node.put("id", "job-run-control-node");
        node.put("type", "jobRunControl");
        node.put("callParams", JSONObject.of("action", action, "runId", runId));
        return new OptNode(node);
    }
}
