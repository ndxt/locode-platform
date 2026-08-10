package net.locode.platform.agent.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.DbcpConnectPools;
import net.locode.platform.dde.dao.JobRunDao;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.BusinessDateResolver;
import net.locode.platform.dde.engine.JobConfig;
import net.locode.platform.dde.engine.bizopt.hub.JobSubmitOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.impl.JobRunManagerImpl;
import net.locode.platform.dde.service.impl.JobOrchestrationServiceImpl;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Date;
import java.util.Locale;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Separate control-plane JVM for the Stage 2 shared F_DDE_JOB_RUN protocol test.
 * It invokes the real jobSubmit BizOperation; the parent test JVM runs the agent poller.
 */
public final class Stage2JobSubmitControlProcess {

    private Stage2JobSubmitControlProcess() {
    }

    public static void main(String[] args) throws Exception {
        if (args.length != 1) {
            throw new IllegalArgumentException("需要 requestKey 参数");
        }
        DataService dataService = dataService();
        try {
            JobRunDao jobRunDao = new JobRunDao();
            jobRunDao.setDataSource(DbcpConnectPools.getDataSource(dataService));
            JobRunManagerImpl manager = new JobRunManagerImpl();
            ReflectionTestUtils.setField(manager, "jobRunDao", jobRunDao);

            OptApiInfoDao apiDao = mock(OptApiInfoDao.class);
            when(apiDao.getObjectById("api-b")).thenReturn(api("api-b", "tenant-a", "app-a"));
            BusinessDateResolver dateResolver = mock(BusinessDateResolver.class);
            lenient().when(dateResolver.truncateToDay(any(Date.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
            lenient().when(dateResolver.resolve(any(JobConfig.class), any(Date.class)))
                .thenReturn(java.sql.Date.valueOf("2026-08-08"));

            JobOrchestrationServiceImpl service = new JobOrchestrationServiceImpl();
            ReflectionTestUtils.setField(service, "jobRunManager", manager);
            ReflectionTestUtils.setField(service, "optApiInfoDao", apiDao);
            ReflectionTestUtils.setField(service, "businessDateResolver", dateResolver);

            DataOptContext context = new DataOptContext(Locale.CHINA);
            context.setOptApiInfo(api("api-a", "tenant-a", "app-a"));
            JSONObject params = JSONObject.of(
                "optApiId", "api-b",
                "businessDate", "2026-08-08",
                "requestKey", args[0]);
            JSONObject nodeJson = new JSONObject();
            nodeJson.put("id", "stage2-process-job-submit");
            nodeJson.put("type", "jobSubmit");
            nodeJson.put("callParams", params);
            OptNode node = new OptNode(nodeJson);
            BizModel model = new BizModel();
            ResponseData response = new JobSubmitOperation(service).runOpt(model, node, context);
            if (response.getCode() != ResponseData.RESULT_OK) {
                throw new IllegalStateException("jobSubmit 失败：" + response.getMessage());
            }
            JSONObject output = (JSONObject) model.getDataSet(node.getId());
            System.out.println(output.getString("runId") + "|" + output.getString("jobState"));
        } finally {
            AbstractDBConnectPools.closeAllDataSources();
        }
    }

    private static OptApiInfo api(String id, String topUnit, String applicationId) {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId(id);
        api.setOptName(id);
        api.setTopUnit(topUnit);
        api.setApplicationId(applicationId);
        api.setTaskType("T");
        api.setOptStatus("N");
        api.setDeleted(false);
        api.setExtProps(new JSONObject());
        return api;
    }

    private static DataService dataService() {
        DataService service = new DataService();
        service.setServiceId("dde-stage2-process-control");
        service.setServiceName("stage2 process control mysql");
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl(requiredMysqlSetting("dde.test.mysql.url", "DDE_TEST_MYSQL_URL"));
        service.setUsername(requiredMysqlSetting("dde.test.mysql.user", "DDE_TEST_MYSQL_USER"));
        service.setPassword(requiredMysqlSetting("dde.test.mysql.password", "DDE_TEST_MYSQL_PASSWORD"));
        JSONObject ext = new JSONObject();
        ext.put("maxActive", 4);
        ext.put("minIdle", 1);
        service.setExtProps(ext);
        return service;
    }

    private static String requiredMysqlSetting(String propertyName, String environmentName) {
        String value = System.getProperty(propertyName);
        if (value == null || value.isBlank()) {
            value = System.getenv(environmentName);
        }
        if (value == null || value.isBlank()) {
            throw new IllegalStateException("缺少真实 MySQL 测试配置：" + environmentName);
        }
        return value;
    }
}
