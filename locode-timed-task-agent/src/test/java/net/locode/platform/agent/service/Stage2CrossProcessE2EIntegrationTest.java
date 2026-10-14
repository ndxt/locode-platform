package net.locode.platform.agent.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.DbcpConnectPools;
import net.locode.platform.agent.config.AgentConfig;
import net.locode.platform.dde.dao.JobRunDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.*;
import net.locode.platform.dde.model.DataOptCancellationToken;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.dde.service.impl.JobRunManagerImpl;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.notification.NotificationCenter;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.Statement;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * M2.6 §8.3 真实 MySQL 跨进程执行链验收。
 *
 * <p>控制面写入 PENDING 由测试通过 JobRunManager 直接完成（模拟主 API 进程写共享库）；
 * 执行面消费由真实的 {@link JobRunPoller}/{@link JobExecutor} 完成。二者通过共享的
 * F_DDE_JOB_RUN 协作，验证跨进程 DB 协议：抢占 CAS、异步执行、状态流转、取消桥接、失败重试。</p>
 *
 * <p>{@link RunOptApi} 用测试桩控制成功/失败/阻塞，使状态机路径可控且确定；DDE 引擎本身的执行
 * 正确性由阶段 1 覆盖，不在此重复。</p>
 */
class Stage2CrossProcessE2EIntegrationTest {

    private static final String MYSQL_URL = requiredMysqlSetting(
        "dde.test.mysql.url", "DDE_TEST_MYSQL_URL");
    private static final String MYSQL_USER = requiredMysqlSetting(
        "dde.test.mysql.user", "DDE_TEST_MYSQL_USER");
    private static final String MYSQL_PWD = requiredMysqlSetting(
        "dde.test.mysql.password", "DDE_TEST_MYSQL_PASSWORD");

    private DataService dataService;
    private JobRunManager manager;
    private JobExecutor executor;
    private JobRunPoller poller;
    private StubRunOptApi stubApi;
    private OptApiInfoDao optApiInfoDao;

    private static String requiredMysqlSetting(String propertyName, String environmentName) {
        String value = System.getProperty(propertyName);
        if (value == null || value.isBlank()) {
            value = System.getenv(environmentName);
        }
        if (value == null || value.isBlank()) {
            throw new IllegalStateException("缺少真实 MySQL 测试配置：请设置系统属性 "
                + propertyName + " 或环境变量 " + environmentName);
        }
        return value;
    }

    @BeforeEach
    void setUp() throws Exception {
        dataService = dataService();
        executeScript("../locode-background-apis/deploy/sql/p8_create_f_dde_job_run.sql");

        JobRunDao dao = new JobRunDao();
        dao.setDataSource(DbcpConnectPools.getDataSource(dataService));
        JobRunManagerImpl mgr = new JobRunManagerImpl();
        ReflectionTestUtils.setField(mgr, "jobRunDao", dao);
        manager = mgr;

        stubApi = new StubRunOptApi();
        optApiInfoDao = mock(OptApiInfoDao.class);
        BusinessDateResolver resolver = mock(BusinessDateResolver.class);
        lenient().when(resolver.truncateToDay(any(Date.class))).thenAnswer(i -> i.getArgument(0));
        lenient().when(resolver.resolve(any(), any(Date.class))).thenReturn(new Date());

        executor = new JobExecutor();
        ReflectionTestUtils.setField(executor, "runOptApi", stubApi);
        ReflectionTestUtils.setField(executor, "jobRunManager", mgr);
        ReflectionTestUtils.setField(executor, "optApiInfoDao", optApiInfoDao);
        ReflectionTestUtils.setField(executor, "agentConfig", new AgentConfig());
        ReflectionTestUtils.setField(executor, "businessDateResolver", resolver);
        ReflectionTestUtils.setField(executor, "notificationCenter", mock(NotificationCenter.class));
        ReflectionTestUtils.invokeMethod(executor, "init");

        poller = new JobRunPoller();
        ReflectionTestUtils.setField(poller, "jobRunManager", mgr);
        ReflectionTestUtils.setField(poller, "jobExecutor", executor);
    }

    @AfterEach
    void tearDown() {
        try {
            ReflectionTestUtils.invokeMethod(executor, "destroy");
        } catch (Exception ignored) {
            // 忽略：测试结束时线程池可能已关闭
        }
        dropTable("f_dde_job_run");
        AbstractDBConnectPools.closeAllDataSources();
    }

    @Test
    void pendingIsClaimedAndExecutedToSuccess() throws Exception {
        when(optApiInfoDao.getObjectById("api-a")).thenReturn(job("api-a", "tenant-a", "app-a", 0));
        stubApi.mode = StubRunOptApi.SUCCESS;
        manager.createJobRun("run-1", "api-a", "tenant-a", "app-a", day(),
            "MANUAL", null, 0, null, "dedupe-1", null);

        poller.pollAndExecute();

        awaitState("run-1", JobRunState.SUCCESS.name(), 5000);
        assertTrue(stubApi.invokedRunIds.contains("run-1"), "Poller 抢占后应实际调用目标 API");
    }

    @Test
    void realJobSubmitInSeparateControlJvmIsConsumedByAgent() throws Exception {
        when(optApiInfoDao.getObjectById("api-b")).thenReturn(job("api-b", "tenant-a", "app-a", 0));
        stubApi.mode = StubRunOptApi.SUCCESS;

        ProcessResult control = runControlProcess("stage2-process-request");
        assertEquals(0, control.exitCode(), "控制面 JVM 输出：" + control.output());
        String[] fields = control.output().trim().split("\\R");
        assertTrue(fields.length > 0, "控制面 JVM 必须输出 runId|jobState");
        String[] runFields = fields[fields.length - 1].split("\\|");
        assertEquals(2, runFields.length, "控制面输出格式错误：" + control.output());
        String runId = runFields[0];
        assertEquals(JobRunState.PENDING.name(), runFields[1]);
        assertEquals(JobRunState.PENDING.name(), manager.getJobRun(runId).getJobState());

        poller.pollAndExecute();
        awaitState(runId, JobRunState.SUCCESS.name(), 5000);
        assertTrue(stubApi.invokedRunIds.contains(runId), "agent JVM 必须执行控制面提交的 runId");
    }

    @Test
    void failedRunSchedulesRetryPending() throws Exception {
        when(optApiInfoDao.getObjectById("api-a")).thenReturn(job("api-a", "tenant-a", "app-a", 2));
        stubApi.mode = StubRunOptApi.FAIL;
        manager.createJobRun("run-1", "api-a", "tenant-a", "app-a", day(),
            "MANUAL", null, 0, null, "dedupe-1", null);

        poller.pollAndExecute();

        awaitState("run-1", JobRunState.FAILED.name(), 5000);
        JobRun retry = awaitRetryOf("run-1", 5000);
        assertEquals(1, retry.getRetryAttempt(), "首次失败应入队第 1 次重试");
        assertEquals(JobTriggerType.RETRY.name(), retry.getTriggerType());
        assertEquals("run-1", retry.getParentRunId(), "重试实例应关联失败实例");
    }

    @Test
    void staleRunningIsRecoveredAndRetryKeepsProgress() throws Exception {
        when(optApiInfoDao.getObjectById("api-stale")).thenReturn(job("api-stale", "tenant-a", "app-a", 1));
        JSONObject progress = JSONObject.of("variables", JSONObject.of("checkpoint", "v1"));
        manager.createJobRun("run-stale", "api-stale", "tenant-a", "app-a", day(),
            "MANUAL", null, 0, null, "dedupe-stale", progress);
        manager.markRunning("run-stale");
        ReflectionTestUtils.setField(executor, "agentConfig", staleConfig());
        setBeginTime("run-stale", new Date(System.currentTimeMillis() - 10_000L));

        executor.scanStaleRunning();

        assertEquals(JobRunState.FAILED.name(), manager.getJobRun("run-stale").getJobState());
        JobRun retry = awaitRetryOf("run-stale", 5000);
        assertEquals(JobRunState.PENDING.name(), retry.getJobState());
        assertEquals(progress.toJSONString(), retry.getProgressJson(), "stale 重试必须复制 checkpoint");
    }

    @Test
    void pendingCancelledBeforeClaimIsNotExecuted() throws Exception {
        when(optApiInfoDao.getObjectById("api-a")).thenReturn(job("api-a", "tenant-a", "app-a", 0));
        stubApi.mode = StubRunOptApi.SUCCESS;
        manager.createJobRun("run-c", "api-a", "tenant-a", "app-a", day(),
            "MANUAL", null, 0, null, "dedupe-c", null);

        manager.markCancelled("run-c"); // 控制面在 Poller 抢占前取消
        poller.pollAndExecute();         // listPendingDue 不含已 CANCELLED，不抢占

        Thread.sleep(300);
        assertEquals(JobRunState.CANCELLED.name(), manager.getJobRun("run-c").getJobState());
        assertFalse(stubApi.invokedRunIds.contains("run-c"), "抢占前取消的 PENDING 不得被执行");
    }

    @Test
    void runningJobIsCancelledViaScanTokenWithoutRetry() throws Exception {
        when(optApiInfoDao.getObjectById("api-a")).thenReturn(job("api-a", "tenant-a", "app-a", 2));
        stubApi.mode = StubRunOptApi.BLOCK;
        manager.createJobRun("run-x", "api-a", "tenant-a", "app-a", day(),
            "MANUAL", null, 0, null, "dedupe-x", null);

        poller.pollAndExecute();
        // 等 doExecute 真正进入 callApiForJob：此时取消令牌已注册到 activeTokens
        assertTrue(await(() -> stubApi.enteredRunIds.contains("run-x"), 5000), "作业应进入执行");
        assertEquals(JobRunState.RUNNING.name(), manager.getJobRun("run-x").getJobState());

        manager.markCancelled("run-x"); // 控制面取消
        executor.scanCancellation();    // 桥接：DB CANCELLED → token.cancel()

        assertEquals(JobRunState.CANCELLED.name(), manager.getJobRun("run-x").getJobState());
        assertTrue(await(() -> !stubApi.isInside("run-x"), 5000), "执行线程应在取消后退出");
        Thread.sleep(300);
        assertNull(retryOf("run-x"), "取消不计失败、不得触发重试");
        assertEquals(JobRunState.CANCELLED.name(), manager.getJobRun("run-x").getJobState(),
            "取消后状态应保持 CANCELLED 而非被改写");
    }

    // ---------- helpers ----------

    private Date day() {
        return java.sql.Date.valueOf("2026-08-07");
    }

    private void awaitState(String runId, String expected, long timeoutMs) throws Exception {
        boolean reached = await(() -> {
            JobRun run = manager.getJobRun(runId);
            return run != null && expected.equals(run.getJobState());
        }, timeoutMs);
        assertTrue(reached, "runId=" + runId + " 未在 " + timeoutMs + "ms 内进入 " + expected
            + "（当前=" + manager.getJobRun(runId).getJobState() + "）");
    }

    private JobRun awaitRetryOf(String parentRunId, long timeoutMs) throws Exception {
        AtomicReference<JobRun> ref = new AtomicReference<>();
        boolean found = await(() -> {
            ref.set(retryOf(parentRunId));
            return ref.get() != null;
        }, timeoutMs);
        assertTrue(found, "未在 " + timeoutMs + "ms 内出现 RETRY PENDING（parent=" + parentRunId + "）");
        return ref.get();
    }

    private JobRun retryOf(String parentRunId) {
        List<JobRun> pending = manager.listByState(JobRunState.PENDING.name());
        if (pending == null) {
            return null;
        }
        return pending.stream()
            .filter(r -> JobTriggerType.RETRY.name().equals(r.getTriggerType())
                && parentRunId.equals(r.getParentRunId()))
            .findFirst().orElse(null);
    }

    private interface Condition {
        boolean ok() throws Exception;
    }

    private boolean await(Condition cond, long timeoutMs) throws Exception {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < deadline) {
            if (cond.ok()) {
                return true;
            }
            Thread.sleep(30);
        }
        return cond.ok();
    }

    private ProcessResult runControlProcess(String requestKey) throws Exception {
        String javaCommand = java.nio.file.Path.of(System.getProperty("java.home"), "bin", "java")
            .toString();
        Process process = new ProcessBuilder(javaCommand, "-cp", System.getProperty("java.class.path"),
            Stage2JobSubmitControlProcess.class.getName(), requestKey)
            .redirectErrorStream(true)
            .start();
        String output = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertTrue(process.waitFor(15, TimeUnit.SECONDS), "控制面 JVM 超时：" + output);
        return new ProcessResult(process.exitValue(), output);
    }

    private AgentConfig staleConfig() {
        AgentConfig config = new AgentConfig();
        config.setJobStaleSeconds(1);
        config.setJobCorePoolSize(1);
        config.setJobMaxPoolSize(1);
        config.setJobQueueCapacity(16);
        return config;
    }

    private void setBeginTime(String runId, Date beginTime) throws Exception {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(dataService);
             java.sql.PreparedStatement statement = connection.prepareStatement(
                 "update F_DDE_JOB_RUN set BEGIN_TIME = ? where RUN_ID = ?")) {
            statement.setTimestamp(1, new java.sql.Timestamp(beginTime.getTime()));
            statement.setString(2, runId);
            statement.executeUpdate();
            connection.commit();
        }
    }

    private record ProcessResult(int exitCode, String output) {
    }

    private static OptApiInfo job(String id, String tenant, String app, int retryCount) {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId(id);
        api.setOptName(id);
        api.setTopUnit(tenant);
        api.setApplicationId(app);
        api.setTaskType("T");
        api.setOptStatus("N");
        api.setDeleted(false);
        JSONObject ext = new JSONObject();
        JSONObject jobCfg = new JSONObject();
        jobCfg.put("retryCount", retryCount);
        jobCfg.put("retryIntervalSeconds", 1);
        ext.put("job", jobCfg);
        api.setExtProps(ext);
        return api;
    }

    private void executeScript(String path) throws Exception {
        String content = java.nio.file.Files.readString(java.nio.file.Path.of(path));
        StringBuilder statement = new StringBuilder();
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService);
             Statement sql = conn.createStatement()) {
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

    private void dropTable(String table) {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService);
             Statement sql = conn.createStatement()) {
            sql.execute("DROP TABLE IF EXISTS " + table);
            conn.commit();
        } catch (Exception ignored) {
            // 忽略：清理失败不影响测试结论
        }
    }

    private DataService dataService() {
        DataService service = new DataService();
        service.setServiceId("dde-stage2-e2e");
        service.setServiceName("stage2 e2e mysql");
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl(MYSQL_URL);
        service.setUsername(MYSQL_USER);
        service.setPassword(MYSQL_PWD);
        JSONObject ext = new JSONObject();
        ext.put("maxActive", 4);
        ext.put("minIdle", 1);
        service.setExtProps(ext);
        return service;
    }

    /** RunOptApi 测试桩：SUCCESS 返回空结果(成功)，FAIL 返回异常结果，BLOCK 阻塞直至令牌取消。 */
    private static final class StubRunOptApi implements RunOptApi {
        static final int SUCCESS = 0;
        static final int FAIL = 1;
        static final int BLOCK = 2;

        volatile int mode = SUCCESS;
        final Set<String> invokedRunIds = ConcurrentHashMap.newKeySet();
        final Set<String> enteredRunIds = ConcurrentHashMap.newKeySet();
        private final Set<String> inside = ConcurrentHashMap.newKeySet();

        boolean isInside(String runId) {
            return inside.contains(runId);
        }

        @Override
        public DataOptResult callApiForJob(String apiId, String jobRunId,
                                           DataOptCancellationToken token, Map<String, Object> extraParams) {
            invokedRunIds.add(jobRunId);
            enteredRunIds.add(jobRunId);
            inside.add(jobRunId);
            try {
                if (mode == BLOCK) {
                    long deadline = System.currentTimeMillis() + 30_000L;
                    while (System.currentTimeMillis() < deadline) {
                        if (token != null && token.isCancelled()) {
                            return new DataOptResult();
                        }
                        Thread.sleep(20);
                    }
                    return new DataOptResult();
                }
                if (mode == FAIL) {
                    return DataOptResult.createExceptionResult(
                        ResponseData.makeErrorMessage(ResponseData.ERROR_OPERATION, "stub failure"));
                }
                return new DataOptResult();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return new DataOptResult();
            } finally {
                inside.remove(jobRunId);
            }
        }

        @Override
        public DataOptResult callOptApi(IOptApiInfo optApiInfo, DataOptContext optContext) {
            return new DataOptResult();
        }

        @Override
        public DataOptResult directCallApi(String apiId, Map<String, Object> queryParams) {
            return new DataOptResult();
        }

        @Override
        public DataOptResult directCallApi(String apiId, Map<String, Object> queryParams, String runId) {
            return null;
        }
    }
}
