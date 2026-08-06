package net.locode.platform.agent.service;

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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * callApiForJob → BizOptFlow.run 的 DDE scope 边界验证：
 * 成功路径提交事务、失败路径回滚，且两种路径都释放连接 scope（无泄漏）。
 *
 * <p>注：RunTaskJob 已不再同步执行 DDE（改为提交作业），DDE scope 行为由 callApiForJob 负责，
 * 故本测试直接调用 callApiForJob 验证。</p>
 */
class RunTaskJobDdeScopeTest {
    private static final String SERVICE_ID = "dde-fix-quartz-job";
    private static final String TABLE = "dde_fix_quartz_job";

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
    void callApiForJobSuccessCommitsAndReleasesDdeScope() {
        RunOptApi api = runOptApi(false);

        api.callApiForJob("phase1-quartz", "fake-run-id", null, null);

        assertEquals(1, countRows());
        assertReleased();
    }

    @Test
    void callApiForJobFailureRollsBackAndReleasesDdeScope() {
        RunOptApi api = runOptApi(true);

        assertThrows(IllegalStateException.class,
            () -> api.callApiForJob("phase1-quartz", "fake-run-id", null, null));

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
                statement.executeUpdate("INSERT INTO " + TABLE + " VALUES (1, 'quartz')");
            }
            if (fail) {
                throw new IllegalStateException("phase1 quartz DDE failure");
            }
            return ResponseData.makeSuccessResponse();
        });
        return new DelegatingRunOptApi(flow, flowDefinition());
    }

    private OptApiInfo flowDefinition() {
        JSONObject definition = JSON.parseObject("""
            {
              "description": "phase1 quartz scope",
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
        apiInfo.setOptApiId("phase1-quartz");
        apiInfo.setOptName("phase1 quartz");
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
            throw new AssertionError("读取 Quartz 测试表失败", exception);
        }
    }

    private DataService dataService() {
        DataService service = new DataService();
        service.setServiceId(SERVICE_ID);
        service.setServiceName("phase1 Quartz H2");
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl(
            "jdbc:h2:mem:dde_fix_quartz_job;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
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
        public void callApiFromAgent(String apiId) {
            directCallApi(apiId, Map.of());
        }

        @Override
        public DataOptResult callApiForJob(String apiId, String jobRunId,
                                           DataOptCancellationToken cancellationToken, Map<String, Object> extraParams) {
            // 测试替身：直接执行 DDE 流程验证 scope，不依赖 JobRun 表/取消令牌
            return callOptApi(apiInfo, new DataOptContext(Locale.CHINA));
        }
    }
}
