package net.locode.platform.dde.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.BusinessDateResolver;
import net.locode.platform.dde.engine.JobRunState;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.JobOrchestrationService;
import net.locode.platform.dde.service.JobRunManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Date;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class JobOrchestrationServiceTest {

    @Mock
    private JobRunManager jobRunManager;
    @Mock
    private OptApiInfoDao optApiInfoDao;
    @Mock
    private BusinessDateResolver businessDateResolver;

    private JobOrchestrationServiceImpl service;

    @BeforeEach
    void setUp() {
        service = new JobOrchestrationServiceImpl();
        ReflectionTestUtils.setField(service, "jobRunManager", jobRunManager);
        ReflectionTestUtils.setField(service, "optApiInfoDao", optApiInfoDao);
        ReflectionTestUtils.setField(service, "businessDateResolver", businessDateResolver);
        lenient().when(businessDateResolver.truncateToDay(any(Date.class)))
            .thenAnswer(invocation -> invocation.getArgument(0));
        lenient().when(businessDateResolver.resolve(any(), any(Date.class))).thenReturn(new Date(1000L));
    }

    @Test
    void submitPendingUsesScopeVariablesAndReportsDedupe() {
        OptApiInfo api = api("api-a", "tenant-a", "app-a");
        when(optApiInfoDao.getObjectById("api-a")).thenReturn(api);
        JobRun existing = run("existing", "api-a", "tenant-a", "app-a", JobRunState.PENDING.name());
        when(jobRunManager.createJobRun(anyString(), eq("api-a"), eq("tenant-a"), eq("app-a"),
            any(Date.class), eq("MANUAL"), isNull(), eq(0), isNull(), anyString(), any(JSONObject.class)))
            .thenReturn(existing);

        JSONObject variables = new JSONObject();
        variables.put("batch", 3);
        JobOrchestrationService.Submission result = service.submitPending("api-a", "tenant-a", "app-a", null,
            new JobOrchestrationService.SubmitSpec(new Date(2000L), "MANUAL", variables, "req-1"));

        assertTrue(result.deduplicated());
        assertEquals("existing", result.run().getRunId());
        verify(jobRunManager).createJobRun(anyString(), eq("api-a"), eq("tenant-a"), eq("app-a"),
            eq(new Date(2000L)), eq("MANUAL"), isNull(), eq(0), isNull(), contains("tenant-a|api-a"),
            argThat(progress -> "3".equals(progress.getJSONObject("variables").getString("batch"))));
    }

    @Test
    void submitPendingRejectsCrossTenantApi() {
        OptApiInfo api = api("api-a", "tenant-b", "app-a");
        when(optApiInfoDao.getObjectById("api-a")).thenReturn(api);

        assertThrows(RuntimeException.class, () -> service.submitPending("api-a", "tenant-a", "app-a", null,
            new JobOrchestrationService.SubmitSpec(new Date(), "MANUAL", null, null)));
        verifyNoInteractions(jobRunManager);
    }

    @Test
    void queryCapsPageAndHidesProgressByDefault() {
        JobRun row = run("run-1", "api-a", "tenant-a", "app-a", JobRunState.SUCCESS.name());
        row.setProgressJson("{\"secret\":\"not-for-default\"}");
        when(jobRunManager.listJobRuns(anyMap(), any(PageDesc.class))).thenAnswer(invocation -> {
            PageDesc page = invocation.getArgument(1);
            page.setTotalRows(401);
            return List.of(row);
        });

        PageDesc page = new PageDesc(0, 9999);
        JobOrchestrationService.QueryResult result = service.queryRuns("tenant-a", "app-a",
            new JobOrchestrationService.QuerySpec(null, "api-a", null,
                List.of("SUCCESS"), List.of("MANUAL"), false), page);

        assertEquals(1, page.getPageNo());
        assertEquals(200, page.getPageSize());
        assertEquals(401, result.count());
        assertTrue(result.hasMore());
        assertNull(result.runs().get(0).getProgressJson());
        verify(jobRunManager).listJobRuns(argThat(filter ->
            "tenant-a".equals(filter.get("topUnit"))
                && "app-a".equals(filter.get("applicationId"))
                && filter.get("jobState") instanceof List<?>), eq(page));
    }

    @Test
    void dependencyRequiresAllUpstreamsToBeSuccessful() {
        OptApiInfo a = api("A", "tenant-a", "app-a");
        OptApiInfo b = api("B", "tenant-a", "app-a");
        when(optApiInfoDao.getObjectById("A")).thenReturn(a);
        when(optApiInfoDao.getObjectById("B")).thenReturn(b);
        Date day = new Date(10_000L);
        when(jobRunManager.findLatestRun(eq("A"), eq(day), eq("tenant-a"), eq("app-a")))
            .thenReturn(run("run-a", "A", "tenant-a", "app-a", JobRunState.SUCCESS.name()));
        when(jobRunManager.findLatestRun(eq("B"), eq(day), eq("tenant-a"), eq("app-a")))
            .thenReturn(run("run-b", "B", "tenant-a", "app-a", JobRunState.RUNNING.name()));

        JobOrchestrationService.DependencyResult result = service.checkDependency("tenant-a", "app-a",
            new JobOrchestrationService.DependencySpec(List.of("A", "B"), day, true, true));

        assertEquals("BLOCKED", result.status());
        assertEquals(2, result.upstreams().size());
    }

    @Test
    void dependencyReportsBlockedWhenUpstreamRanOnAnotherDate() {
        OptApiInfo a = api("A", "tenant-a", "app-a");
        when(optApiInfoDao.getObjectById("A")).thenReturn(a);
        Date day = new Date(10_000L);
        // 指定业务日期当天没有实例（返回 null）……
        when(jobRunManager.findLatestRun(eq("A"), eq(day), eq("tenant-a"), eq("app-a"))).thenReturn(null);
        // ……但其它日期已经运行过：此时应判 BLOCKED（继续等待），而不是 NOT_FOUND。
        JobRun otherDay = run("run-other", "A", "tenant-a", "app-a", JobRunState.SUCCESS.name());
        otherDay.setBusinessDate(new Date(20_000L));
        when(jobRunManager.findLatestRun(eq("A"), isNull(), eq("tenant-a"), eq("app-a"))).thenReturn(otherDay);

        JobOrchestrationService.DependencyResult result = service.checkDependency("tenant-a", "app-a",
            new JobOrchestrationService.DependencySpec(List.of("A"), day, true, true));

        assertEquals("BLOCKED", result.status());
        assertEquals(1, result.upstreams().size());
        assertEquals("run-other", result.upstreams().get(0).latestRunId());
    }

    @Test
    void cancelTerminalIsIdempotentAndRerunCreatesNewRun() {
        JobRun original = run("run-1", "api-a", "tenant-a", "app-a", JobRunState.SUCCESS.name());
        when(jobRunManager.getJobRun("run-1")).thenReturn(original);
        JobOrchestrationService.ControlResult cancelled = service.cancel("run-1", "tenant-a", "app-a");
        assertTrue(cancelled.alreadyTerminal());
        verify(jobRunManager, never()).markCancelled(anyString());

        OptApiInfo api = api("api-a", "tenant-a", "app-a");
        when(optApiInfoDao.getObjectById("api-a")).thenReturn(api);
        JobRun rerun = run("run-2", "api-a", "tenant-a", "app-a", JobRunState.PENDING.name());
        when(jobRunManager.createRerunIfNoActive(eq("api-a"), eq("tenant-a"), eq("app-a"),
            any(Date.class), eq("run-1"), anyString(), anyString())).thenReturn(rerun);

        assertEquals("run-2", service.rerun("run-1", "tenant-a", "app-a").getRunId());
        verify(jobRunManager).createRerunIfNoActive(eq("api-a"), eq("tenant-a"), eq("app-a"),
            any(Date.class), eq("run-1"), anyString(), anyString());
    }

    @Test
    void rerunRejectsWhenAnotherActiveRunExists() {
        JobRun original = run("run-1", "api-a", "tenant-a", "app-a", JobRunState.FAILED.name());
        when(jobRunManager.getJobRun("run-1")).thenReturn(original);
        when(optApiInfoDao.getObjectById("api-a")).thenReturn(api("api-a", "tenant-a", "app-a"));
        when(jobRunManager.createRerunIfNoActive(eq("api-a"), eq("tenant-a"), eq("app-a"),
            any(Date.class), eq("run-1"), anyString(), anyString())).thenReturn(null);

        assertThrows(RuntimeException.class, () -> service.rerun("run-1", "tenant-a", "app-a"));
        verify(jobRunManager).createRerunIfNoActive(eq("api-a"), eq("tenant-a"), eq("app-a"),
            any(Date.class), eq("run-1"), anyString(), anyString());
    }

    private static OptApiInfo api(String id, String topUnit, String applicationId) {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId(id);
        api.setTopUnit(topUnit);
        api.setApplicationId(applicationId);
        api.setOptStatus("N");
        api.setDeleted(false);
        return api;
    }

    private static JobRun run(String id, String apiId, String topUnit, String applicationId, String state) {
        JobRun run = new JobRun();
        run.setRunId(id);
        run.setOptApiId(apiId);
        run.setTopUnit(topUnit);
        run.setApplicationId(applicationId);
        run.setBusinessDate(new Date(10_000L));
        run.setJobState(state);
        return run;
    }
}
