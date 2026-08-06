package net.locode.platform.agent.service;

import net.locode.platform.dde.engine.JobTriggerType;
import org.junit.jupiter.api.Test;
import org.quartz.JobDataMap;
import org.quartz.JobExecutionContext;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * RunTaskJob 行为验证：Quartz 触发时将 API 委托给 {@link JobExecutor#submit}（异步作业提交），
 * 不再同步执行 DDE。
 */
class RunTaskJobTest {

    @Test
    void quartzTriggerSubmitsCronJob() {
        JobExecutor executor = mock(JobExecutor.class);
        JobDataMap dataMap = new JobDataMap();
        dataMap.put(RunTaskJob.TASK_API_ID, "test-api");
        JobExecutionContext context = mock(JobExecutionContext.class);
        when(context.getMergedJobDataMap()).thenReturn(dataMap);

        new RunTaskJob(executor).execute(context);

        verify(executor).submit(eq("test-api"), eq(JobTriggerType.CRON), any(), any(), eq(0));
    }

    @Test
    void blankApiIdDoesNotSubmit() {
        JobExecutor executor = mock(JobExecutor.class);
        JobExecutionContext context = mock(JobExecutionContext.class);
        when(context.getMergedJobDataMap()).thenReturn(new JobDataMap());

        new RunTaskJob(executor).execute(context);

        verify(executor, org.mockito.Mockito.never())
            .submit(any(), any(), any(), any(), org.mockito.ArgumentMatchers.anyInt());
    }
}
