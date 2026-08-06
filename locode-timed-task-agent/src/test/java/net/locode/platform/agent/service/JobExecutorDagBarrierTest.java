package net.locode.platform.agent.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.agent.config.AgentConfig;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.JobRunManager;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Date;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** A+B→C barrier：A 成功时不能提前触发，B 成功后才只提交一次 C。 */
class JobExecutorDagBarrierTest {

    @Test
    void downstreamWaitsForAllDependenciesOnSameTenantAndBusinessDate() {
        OptApiInfoDao apiDao = mock(OptApiInfoDao.class);
        JobRunManager runManager = mock(JobRunManager.class);
        JobExecutor executor = new JobExecutor();
        OptApiInfo a = api("A", "tenant-1", null);
        OptApiInfo b = api("B", "tenant-1", null);
        JSONObject cExtProps = new JSONObject();
        cExtProps.put("job", new JSONObject());
        OptApiInfo c = api("C", "tenant-1", cExtProps);
        c.getExtProps().getJSONObject("job").put("upstreamDeps", List.of("A", "B"));
        when(apiDao.listObjectsByProperties(any())).thenReturn(List.of(c));
        when(apiDao.getObjectById("A")).thenReturn(a);
        when(apiDao.getObjectById("B")).thenReturn(b);
        when(apiDao.getObjectById("C")).thenReturn(c);
        when(runManager.hasSuccessRun(eq("A"), any(Date.class), eq("tenant-1"))).thenReturn(true);
        when(runManager.hasSuccessRun(eq("B"), any(Date.class), eq("tenant-1"))).thenReturn(false);

        ReflectionTestUtils.setField(executor, "optApiInfoDao", apiDao);
        ReflectionTestUtils.setField(executor, "jobRunManager", runManager);
        ReflectionTestUtils.setField(executor, "agentConfig", new AgentConfig());
        ReflectionTestUtils.invokeMethod(executor, "triggerDownstream", "A", "run-a", new Date());
        verify(runManager, never()).createJobRun(any(), eq("C"), any(), any(), any(), anyString(),
            any(), eq(0), any(), any());

        when(runManager.hasSuccessRun(eq("B"), any(Date.class), eq("tenant-1"))).thenReturn(true);
        when(runManager.createJobRun(any(), eq("C"), any(), any(), any(), anyString(),
            any(), eq(0), any(), any())).thenReturn(new JobRun());
        ReflectionTestUtils.invokeMethod(executor, "triggerDownstream", "B", "run-b", new Date());
        verify(runManager).createJobRun(any(), eq("C"), eq("tenant-1"), eq("app-C"), any(),
            eq("UPSTREAM"), eq("run-b"), eq(0), any(), any());
    }

    private static OptApiInfo api(String id, String tenant, JSONObject extProps) {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId(id);
        api.setOptName(id);
        api.setTopUnit(tenant);
        api.setApplicationId("app-" + id);
        api.setTaskType("T");
        api.setOptStatus("N");
        api.setDeleted(false);
        api.setExtProps(extProps == null ? new JSONObject() : extProps);
        return api;
    }
}
