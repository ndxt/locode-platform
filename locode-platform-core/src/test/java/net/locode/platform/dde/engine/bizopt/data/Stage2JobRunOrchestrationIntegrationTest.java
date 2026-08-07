package net.locode.platform.dde.engine.bizopt.data;

import com.centit.support.database.utils.DbcpConnectPools;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.dao.JobRunDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.BusinessDateResolver;
import net.locode.platform.dde.engine.JobRunState;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.JobOrchestrationService;
import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.dde.service.impl.JobOrchestrationServiceImpl;
import net.locode.platform.dde.service.impl.JobRunManagerImpl;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * M2 真实平台库跨进程协议证据：唯一 dedupe、状态 CAS、租户分页、最新实例查询，
 * 以及控制面 jobDependency/jobRunControl/jobRunQuery 在真实 F_DDE_JOB_RUN 上的端到端行为。
 *
 * <p>本测试覆盖 §8.3 的 DB 协议层（控制面写入 PENDING → 执行面 listPendingDue 命中 → markRunning CAS 抢占
 * → 状态流转）。agent 真实执行链（JobRunPoller/JobExecutor/scanCancellation）在 agent 模块的 E2E 测试中验收，
 * 不在此用 mock 冒充跨进程消费。</p>
 */
class Stage2JobRunOrchestrationIntegrationTest extends DdeMysqlIntegrationTestBase {

    private JobRunManager manager;
    private JobOrchestrationService service;
    private OptApiInfoDao optApiInfoDao;
    private BusinessDateResolver businessDateResolver;

    @BeforeEach
    void setUpJobRunManager() throws Exception {
        executeScript("../document/sql/p8_create_f_dde_job_run.sql");
        JobRunDao dao = new JobRunDao();
        dao.setDataSource(DbcpConnectPools.getDataSource(dataService()));
        JobRunManagerImpl managerImpl = new JobRunManagerImpl();
        ReflectionTestUtils.setField(managerImpl, "jobRunDao", dao);
        manager = managerImpl;

        // OptApiInfo 元数据走 stub（API 定义不是跨进程协议的重点）；JobRunManager 用真实 MySQL。
        optApiInfoDao = mock(OptApiInfoDao.class);
        businessDateResolver = mock(BusinessDateResolver.class);
        lenient().when(businessDateResolver.truncateToDay(any(Date.class)))
            .thenAnswer(invocation -> invocation.getArgument(0));

        JobOrchestrationServiceImpl svc = new JobOrchestrationServiceImpl();
        ReflectionTestUtils.setField(svc, "jobRunManager", managerImpl);
        ReflectionTestUtils.setField(svc, "optApiInfoDao", optApiInfoDao);
        ReflectionTestUtils.setField(svc, "businessDateResolver", businessDateResolver);
        service = svc;
    }

    @AfterEach
    void cleanupJobRunTable() {
        dropTableIfExists("f_dde_job_run");
    }

    @Test
    void duplicateSubmitKeepsOnePendingAndCasCancelIsTerminal() {
        Date date = java.sql.Date.valueOf("2026-08-07");
        JobRun first = manager.createJobRun("run-1", "api-a", "tenant-a", "app-a", date,
            "MANUAL", null, 0, null, "tenant-a|api-a|request=req-1", null);
        JobRun duplicate = manager.createJobRun("run-2", "api-a", "tenant-a", "app-a", date,
            "MANUAL", null, 0, null, "tenant-a|api-a|request=req-1", null);

        assertEquals("run-1", first.getRunId());
        assertEquals("run-1", duplicate.getRunId());
        assertEquals(1, countRows("f_dde_job_run"));
        assertTrue(manager.markRunning("run-1"));
        assertFalse(manager.markRunning("run-1"));
        manager.markCancelled("run-1");
        assertEquals(JobRunState.CANCELLED.name(), manager.getJobRun("run-1").getJobState());
    }

    @Test
    void queryAndLatestRunRespectTenantAndApplicationScope() {
        Date date = java.sql.Date.valueOf("2026-08-07");
        manager.createJobRun("run-a", "api-a", "tenant-a", "app-a", date,
            "MANUAL", null, 0, null, "dedupe-a", null);
        manager.createJobRun("run-b", "api-a", "tenant-b", "app-b", date,
            "MANUAL", null, 0, null, "dedupe-b", null);
        manager.markRunning("run-a");
        manager.markSuccess("run-a");

        PageDesc page = new PageDesc(1, 20);
        Map<String, Object> filter = new HashMap<>();
        filter.put("topUnit", "tenant-a");
        filter.put("applicationId", "app-a");
        filter.put("jobState", List.of("SUCCESS", "FAILED"));
        List<JobRun> rows = manager.listJobRuns(filter, page);
        assertEquals(1, rows.size());
        assertEquals("run-a", rows.get(0).getRunId());
        assertEquals("run-a", manager.findLatestRun("api-a", date, "tenant-a", "app-a").getRunId());
        assertNull(manager.findLatestRun("api-a", date, "tenant-a", "app-b"));
    }

    @Test
    void pendingToRunningToSuccessProtocolChain() {
        // 跨进程 DB 协议：控制面写 PENDING → 执行面 listPendingDue 命中 → markRunning CAS 抢占 → 执行成功落 SUCCESS
        Date date = java.sql.Date.valueOf("2026-08-07");
        JobRun pending = manager.createJobRun("run-chain", "api-a", "tenant-a", "app-a", date,
            "MANUAL", null, 0, null, "dedupe-chain", null);
        assertEquals(JobRunState.PENDING.name(), pending.getJobState());

        List<JobRun> due = manager.listPendingDue();
        assertTrue(due.stream().anyMatch(r -> "run-chain".equals(r.getRunId())),
            "listPendingDue 应命中控制面写入的 PENDING");

        assertTrue(manager.markRunning("run-chain"),   // Poller 第一次抢占成功
            "首次 markRunning CAS 应成功");
        assertFalse(manager.markRunning("run-chain"),  // 第二个 Poller CAS 必须失败，保证只执行一次
            "重复 markRunning CAS 必须失败");
        manager.markSuccess("run-chain");
        assertEquals(JobRunState.SUCCESS.name(), manager.getJobRun("run-chain").getJobState());
    }

    @Test
    void dependencyEvaluatesAgainstRealJobRuns() {
        // 上游 api-A 在指定日期已 SUCCESS；api-B 指定日期未运行、但前一天已 SUCCESS
        Date day = java.sql.Date.valueOf("2026-08-07");
        Date otherDay = java.sql.Date.valueOf("2026-08-06");
        manager.createJobRun("run-a", "api-A", "tenant-a", "app-a", day,
            "MANUAL", null, 0, null, "dedupe-dep-a", null);
        manager.markRunning("run-a");
        manager.markSuccess("run-a");
        manager.createJobRun("run-b-other", "api-B", "tenant-a", "app-a", otherDay,
            "MANUAL", null, 0, null, "dedupe-dep-b", null);
        manager.markRunning("run-b-other");
        manager.markSuccess("run-b-other");

        when(optApiInfoDao.getObjectById("api-A")).thenReturn(api("api-A", "tenant-a", "app-a"));
        when(optApiInfoDao.getObjectById("api-B")).thenReturn(api("api-B", "tenant-a", "app-a"));

        // requireAll=true：A 当天就绪，B 当天未就绪但其它日期已运行 → BLOCKED（继续等待），不是 NOT_FOUND
        JobOrchestrationService.DependencyResult blocked = service.checkDependency("tenant-a", "app-a",
            new JobOrchestrationService.DependencySpec(List.of("api-A", "api-B"), day, true, true));
        assertEquals("BLOCKED", blocked.status());

        // 仅依赖已就绪的 api-A → READY
        JobOrchestrationService.DependencyResult ready = service.checkDependency("tenant-a", "app-a",
            new JobOrchestrationService.DependencySpec(List.of("api-A"), day, true, true));
        assertEquals("READY", ready.status());

        // 从未在任意日期运行过的 api-C → 才是 NOT_FOUND
        when(optApiInfoDao.getObjectById("api-C")).thenReturn(api("api-C", "tenant-a", "app-a"));
        JobOrchestrationService.DependencyResult notFound = service.checkDependency("tenant-a", "app-a",
            new JobOrchestrationService.DependencySpec(List.of("api-C"), day, true, true));
        assertEquals("NOT_FOUND", notFound.status());
    }

    @Test
    void rerunCreatesNewInstanceAndRejectsWhenActive() {
        Date day = java.sql.Date.valueOf("2026-08-07");
        manager.createJobRun("run-done", "api-a", "tenant-a", "app-a", day,
            "MANUAL", null, 0, null, "dedupe-done", null);
        manager.markRunning("run-done");
        manager.markSuccess("run-done");

        when(optApiInfoDao.getObjectById("api-a")).thenReturn(api("api-a", "tenant-a", "app-a"));

        // 终态实例允许重跑，新建一个独立 PENDING，不覆盖旧 runId
        JobRun rerun = service.rerun("run-done", "tenant-a", "app-a");
        assertNotEquals("run-done", rerun.getRunId());
        assertEquals(JobRunState.PENDING.name(), rerun.getJobState());
        assertEquals("SUCCESS", manager.getJobRun("run-done").getJobState(),
            "重跑不得覆盖原终态实例");

        // 已有活动实例（刚创建的 PENDING）→ 拒绝再次重跑
        assertThrows(RuntimeException.class, () -> service.rerun("run-done", "tenant-a", "app-a"));
    }

    @Test
    void cancelTransitionsPendingToCancelled() {
        Date day = java.sql.Date.valueOf("2026-08-07");
        manager.createJobRun("run-c", "api-a", "tenant-a", "app-a", day,
            "MANUAL", null, 0, null, "dedupe-cancel", null);

        JobOrchestrationService.ControlResult result = service.cancel("run-c", "tenant-a", "app-a");

        assertEquals(JobRunState.CANCELLED.name(), manager.getJobRun("run-c").getJobState());
        assertFalse(result.alreadyTerminal(), "PENDING 取消应落在新建终态而非已终态");
    }

    @Test
    void queryRunsIsolatesByTenant() {
        Date day = java.sql.Date.valueOf("2026-08-07");
        manager.createJobRun("run-x", "api-a", "tenant-a", "app-a", day,
            "MANUAL", null, 0, null, "dedupe-q", null);

        JobOrchestrationService.QuerySpec spec = new JobOrchestrationService.QuerySpec(
            null, "api-a", null, List.of(), List.of(), false);

        // tenant-b 查不到 tenant-a 的实例
        JobOrchestrationService.QueryResult other = service.queryRuns("tenant-b", null, spec, new PageDesc(1, 20));
        assertTrue(other.runs().isEmpty());

        // tenant-a 可查到
        JobOrchestrationService.QueryResult own = service.queryRuns("tenant-a", null, spec, new PageDesc(1, 20));
        assertEquals(1, own.runs().size());
        assertEquals("run-x", own.runs().get(0).getRunId());
    }

    private static OptApiInfo api(String id, String topUnit, String applicationId) {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId(id);
        api.setOptName(id);
        api.setTopUnit(topUnit);
        api.setApplicationId(applicationId);
        api.setOptStatus("N");
        api.setDeleted(false);
        return api;
    }

    private void executeScript(String path) throws Exception {
        String content = java.nio.file.Files.readString(java.nio.file.Path.of(path));
        StringBuilder statement = new StringBuilder();
        try (java.sql.Connection conn = net.locode.platform.resource.transaction.AbstractDBConnectPools
            .getDbcpConnect(dataService());
             java.sql.Statement sql = conn.createStatement()) {
            for (String line : content.split("\\R")) {
                String trimmed = line.trim();
                if (trimmed.isEmpty() || trimmed.startsWith("--")) {
                    continue;
                }
                statement.append(line).append('\n');
                if (trimmed.endsWith(";")) {
                    sql.execute(statement.substring(0, statement.length() - 1));
                    statement.setLength(0);
                }
            }
            conn.commit();
        }
    }
}
