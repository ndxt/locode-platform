package net.locode.platform.config;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.engine.impl.BizOptFlowImpl;
import net.locode.platform.dde.model.DataOptCancellationToken;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.TransactionScopeMetrics;
import net.locode.platform.workflow.service.FlowTimedTask;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Locale;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/** FlowTimedTaskScheduler -> RunOptApi -> BizOptFlow.run 的 scope 边界验证。 */
class FlowTimedTaskSchedulerDdeScopeTest {
    private static final String SERVICE_ID = "dde-fix-flow-scheduler";
    private static final String TABLE = "dde_fix_flow_scheduler";

    private DataService dataService;
    private long scopeBaseline;

    @BeforeEach
    void setUp() throws SQLException {
        scopeBaseline = TransactionScopeMetrics.snapshot().active();
        dataService = dataService();
        prepareTable();
    }

    @AfterEach
    void tearDown() {
        try {
            assertReleased();
        } finally {
            AbstractDBConnectPools.closeAllDataSources();
        }
    }

    @Test
    void scheduledSuccessCommitsAndReleasesDdeScope() {
        RunOptApi runOptApi = runOptApi(false);
        FlowTimedTask flowTimedTask = () -> runOptApi.directCallApi("phase1", Map.of());
        FlowTimedTaskScheduler scheduler = new FlowTimedTaskScheduler(
            flowTimedTask, new TimedTaskProperties());

        scheduler.runFlowTimedTask();

        assertEquals(1, countRows());
        assertReleased();
    }

    @Test
    void scheduledFailureRollsBackAndReleasesDdeScope() {
        RunOptApi runOptApi = runOptApi(true);
        FlowTimedTask flowTimedTask = () -> runOptApi.directCallApi("phase1", Map.of());
        FlowTimedTaskScheduler scheduler = new FlowTimedTaskScheduler(
            flowTimedTask, new TimedTaskProperties());

        scheduler.runFlowTimedTask();

        assertEquals(0, countRows());
        assertReleased();
    }

    private RunOptApi runOptApi(boolean fail) {
        BizOptFlowImpl flow = new BizOptFlowImpl();
        ResourceBundleMessageSource messageSource = new ResourceBundleMessageSource();
        messageSource.setBasename("i18n/dde");
        ReflectionTestUtils.setField(flow, "messageSource", messageSource);
        flow.init();
        flow.registerOperation("phase1Database", (bizModel, bizOptNode, context) -> {
            Connection connection = AbstractSourceConnectThreadHolder.fetchConnect(dataService);
            try (Statement statement = connection.createStatement()) {
                statement.executeUpdate("INSERT INTO " + TABLE + " VALUES (1, 'scheduler')");
            }
            if (fail) {
                throw new IllegalStateException("phase1 scheduled DDE failure");
            }
            return ResponseData.makeSuccessResponse();
        });
        return new DelegatingRunOptApi(flow, flowDefinition());
    }

    private OptApiInfo flowDefinition() {
        JSONObject definition = JSON.parseObject("""
            {
              "description": "phase1 scheduler scope",
              "nodes": [
                {"id":"start","type":"start","name":"开始","exceptionAsError":false,
                 "logLevel":"info","callParams":{},"position":{"x":0,"y":0}},
                {"id":"database","type":"phase1Database","name":"动态数据库",
                 "exceptionAsError":false,"logLevel":"info","callParams":{},
                 "position":{"x":0,"y":100}},
                {"id":"results","type":"results","name":"返回","exceptionAsError":false,
                 "logLevel":"info","callParams":{"resultType":"state"},
                 "position":{"x":0,"y":200}}
              ],
              "edges": [
                {"id":"e1","sourceNodeId":"start","targetNodeId":"database",
                 "stepOrder":"1","edgeType":"T"},
                {"id":"e2","sourceNodeId":"database","targetNodeId":"results",
                 "stepOrder":"1","edgeType":"T"}
              ]
            }
            """);
        OptApiInfo apiInfo = new OptApiInfo();
        apiInfo.setOptApiId("phase1-scheduler");
        apiInfo.setOptName("phase1 scheduler");
        apiInfo.setTopUnit("phase1");
        apiInfo.setDataOptDescJson(definition);
        apiInfo.setExitWhenError(true);
        apiInfo.setLogLevel(1);
        return apiInfo;
    }

    private void prepareTable() throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(dataService);
             Statement statement = connection.createStatement()) {
            statement.execute("DROP TABLE IF EXISTS " + TABLE);
            statement.execute("CREATE TABLE " + TABLE
                + " (id INT NOT NULL PRIMARY KEY, source_name VARCHAR(64))");
            connection.commit();
        }
    }

    private int countRows() {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(dataService);
             Statement statement = connection.createStatement();
             ResultSet resultSet = statement.executeQuery("SELECT COUNT(*) FROM " + TABLE)) {
            resultSet.next();
            connection.commit();
            return resultSet.getInt(1);
        } catch (SQLException exception) {
            throw new AssertionError("读取 scheduler 测试表失败", exception);
        }
    }

    private DataService dataService() {
        DataService service = new DataService();
        service.setServiceId(SERVICE_ID);
        service.setServiceName("phase1 flow scheduler H2");
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl(
            "jdbc:h2:mem:dde_fix_flow_scheduler;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        service.setUsername("sa");
        service.setPassword("");
        JSONObject extProps = new JSONObject();
        extProps.put("maxActive", 2);
        extProps.put("minIdle", 1);
        service.setExtProps(extProps);
        return service;
    }

    private void assertReleased() {
        assertEquals(scopeBaseline, TransactionScopeMetrics.snapshot().active());
        assertFalse(AbstractSourceConnectThreadHolder.isManagedScopeActive());
        assertFalse(AbstractSourceConnectThreadHolder.hasActiveResources());
        AbstractDBConnectPools.PoolStatus status =
            AbstractDBConnectPools.snapshotPoolStatus().get(SERVICE_ID);
        assertNotNull(status);
        assertEquals(0, status.activeConnections());
        assertEquals(0, status.references());
        assertEquals(0, status.threadsAwaitingConnection());
    }

    private static final class DelegatingRunOptApi implements RunOptApi {
        private final BizOptFlowImpl flow;
        private final OptApiInfo apiInfo;

        private DelegatingRunOptApi(BizOptFlowImpl flow, OptApiInfo apiInfo) {
            this.flow = flow;
            this.apiInfo = apiInfo;
        }

        @Override
        public DataOptResult callOptApi(IOptApiInfo optApiInfo, DataOptContext optContext) {
            try {
                return flow.run(optApiInfo, optContext);
            } catch (Exception exception) {
                throw new IllegalStateException(exception.getMessage(), exception);
            }
        }

        @Override
        public DataOptResult directCallApi(String apiId, Map<String, Object> queryParams) {
            return callOptApi(apiInfo, new DataOptContext(Locale.CHINA));
        }

        @Override
        public DataOptResult directCallApi(String apiId, Map<String, Object> queryParams, String runId) {
            return directCallApi(apiId, queryParams);
        }

        @Override
        public DataOptResult callApiForJob(String apiId, String jobRunId,
                                           DataOptCancellationToken cancellationToken, Map<String, Object> extraParams) {
            // 测试替身：直接执行 DDE 流程验证 scope，不依赖 JobRun 表/取消令牌
            return callOptApi(apiInfo, new DataOptContext(Locale.CHINA));
        }
    }
}
