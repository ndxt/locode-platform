package net.locode.platform.dde.engine.bizopt.hub;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.JobOrchestrationService;
import net.locode.platform.framework.common.ResponseData;
import org.junit.jupiter.api.Test;

import java.util.Date;
import java.util.List;
import java.util.Locale;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class JobRunQueryOperationContractTest {

    @Test
    void returnsWhitelistedPageAndHidesProgressByDefault() throws Exception {
        JobOrchestrationService service = mock(JobOrchestrationService.class);
        JobRun run = new JobRun();
        run.setRunId("run-1");
        run.setOptApiId("api-a");
        run.setJobState("SUCCESS");
        run.setProgressJson("{\"secret\":true}");
        when(service.queryRuns(eq("tenant-a"), eq("app-a"), any(), any(PageDesc.class)))
            .thenAnswer(invocation -> new JobOrchestrationService.QueryResult(
                List.of(run), 1, false, 1, 200, false));

        BizModel model = new BizModel();
        ResponseData response = new JobRunQueryOperation(service)
            .runOpt(model, node(JSONObject.of("optApiId", "api-a", "jobState", "SUCCESS", "pageSize", 999)), context());

        assertEquals(ResponseData.RESULT_OK, response.getCode());
        JSONObject output = (JSONObject) model.getDataSet("job-run-query-node");
        assertEquals(1, output.getJSONArray("runs").size());
        assertFalse(output.getJSONArray("runs").getJSONObject(0).containsKey("progress"));
        assertEquals(200, output.getIntValue("pageSize"));
        verify(service).queryRuns(eq("tenant-a"), eq("app-a"),
            argThat(spec -> spec.jobStates().contains("SUCCESS") && !spec.includeProgress()), any(PageDesc.class));
    }

    @Test
    void exactCrossTenantRunIsNotFound() throws Exception {
        JobOrchestrationService service = mock(JobOrchestrationService.class);
        when(service.queryRuns(anyString(), anyString(), any(), any(PageDesc.class)))
            .thenReturn(new JobOrchestrationService.QueryResult(List.of(), 0, true, 1, 20, false));
        ResponseData response = new JobRunQueryOperation(service)
            .runOpt(new BizModel(), node(JSONObject.of("runId", "other-run")), context());
        assertNotEquals(ResponseData.RESULT_OK, response.getCode());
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
        node.put("id", "job-run-query-node");
        node.put("type", "jobRunQuery");
        node.put("callParams", params);
        return new OptNode(node);
    }
}
