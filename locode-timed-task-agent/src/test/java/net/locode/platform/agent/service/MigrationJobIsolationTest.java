package net.locode.platform.agent.service;

import net.locode.platform.agent.config.AgentConfig;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.service.JobRunManager;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;
import java.util.Date;
import java.util.List;

class MigrationJobIsolationTest {
    JobRun migration() {
        JobRun run = new JobRun(); run.setRunId("migration"); run.setOptApiId("stage");
        run.setBeginTime(new Date(0)); run.setProgressJson("{\"executorType\":\"tenant-migration\"}"); return run;
    }
    @Test void agentDoesNotClaimMigrationTasks() {
        JobRunManager jobs = Mockito.mock(JobRunManager.class); JobExecutor executor = Mockito.mock(JobExecutor.class);
        JobRunPoller poller = new JobRunPoller();
        ReflectionTestUtils.setField(poller, "jobRunManager", jobs); ReflectionTestUtils.setField(poller, "jobExecutor", executor);
        Mockito.when(jobs.listPendingDue()).thenReturn(List.of(migration())); poller.pollAndExecute();
        Mockito.verify(jobs, Mockito.never()).markRunning(Mockito.anyString()); Mockito.verifyNoInteractions(executor);
    }
    @Test void agentDoesNotReclaimMigrationHeartbeatTasks() {
        JobRunManager jobs = Mockito.mock(JobRunManager.class); JobExecutor executor = new JobExecutor();
        ReflectionTestUtils.setField(executor, "jobRunManager", jobs); ReflectionTestUtils.setField(executor, "agentConfig", new AgentConfig());
        Mockito.when(jobs.listByState("RUNNING")).thenReturn(List.of(migration())); executor.scanStaleRunning();
        Mockito.verify(jobs, Mockito.never()).markFailed(Mockito.anyString(), Mockito.anyString());
    }
}
