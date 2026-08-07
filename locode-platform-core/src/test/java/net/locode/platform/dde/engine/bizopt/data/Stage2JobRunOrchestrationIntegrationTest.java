package net.locode.platform.dde.engine.bizopt.data;

import com.centit.support.database.utils.DbcpConnectPools;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.dao.JobRunDao;
import net.locode.platform.dde.engine.JobRunState;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.service.JobRunManager;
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

/**
 * M2.1/M2.2 真实平台库证据：唯一 dedupe、状态 CAS、租户分页过滤和最新实例查询。
 * agent 跨进程消费在 M2.6 单独验收，不在本测试中用 mock 冒充。
 */
class Stage2JobRunOrchestrationIntegrationTest extends DdeMysqlIntegrationTestBase {

    private JobRunManager manager;

    @BeforeEach
    void setUpJobRunManager() throws Exception {
        executeScript("../document/sql/p8_create_f_dde_job_run.sql");
        JobRunDao dao = new JobRunDao();
        dao.setDataSource(DbcpConnectPools.getDataSource(dataService()));
        JobRunManagerImpl impl = new JobRunManagerImpl();
        ReflectionTestUtils.setField(impl, "jobRunDao", dao);
        manager = impl;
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
        List<net.locode.platform.dde.po.JobRun> rows = manager.listJobRuns(filter, page);
        assertEquals(1, rows.size());
        assertEquals("run-a", rows.get(0).getRunId());
        assertEquals("run-a", manager.findLatestRun("api-a", date, "tenant-a", "app-a").getRunId());
        assertNull(manager.findLatestRun("api-a", date, "tenant-a", "app-b"));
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
