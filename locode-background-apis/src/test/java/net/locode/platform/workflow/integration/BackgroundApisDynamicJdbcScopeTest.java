package net.locode.platform.workflow.integration;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.config.IdePlatformApplication;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.controller.DataSchemaController;
import net.locode.platform.resource.controller.MetaObjectController;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.DataSchemaService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaObjectService;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.MetadataJdbcTransaction;
import net.locode.platform.resource.transaction.MetadataJdbcTransactionAspect;
import net.locode.platform.resource.transaction.TransactionScopeMetrics;
import net.locode.platform.resource.vo.ColumnSchema;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.CachedDataSupplier;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.aop.aspectj.annotation.AspectJProxyFactory;
import org.springframework.aop.support.AopUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.util.ReflectionTestUtils;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** API 应用真实 Controller/Service AOP 动态 JDBC scope 验证。 */
@SpringBootTest(classes = IdePlatformApplication.class)
@ActiveProfiles("test")
@Import(BackgroundApisContextLoadTest.TestSessionConfiguration.class)
@TestPropertySource(properties = "spring.sql.init.mode=never")
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class BackgroundApisDynamicJdbcScopeTest {
    private static final String SERVICE_ID = "dde-fix-api-context";
    private static final String TABLE = "dde_fix_api_context";
    private static final String TOP_UNIT = "dde-fix-tenant";
    private static final String USER_CODE = "dde-fix-user";

    @Autowired
    private MetaObjectController metaObjectController;

    @Autowired
    private DataSchemaController dataSchemaController;

    @Autowired
    private DataSchemaService dataSchemaService;

    @Autowired
    private MetadataJdbcTransactionAspect transactionAspect;

    private DataService dataService;
    private MetaDataCache metaDataCache;
    private CachedDataSupplier originalCachedDataSupplier;
    private long scopeBaseline;

    @BeforeEach
    void setUp() throws Exception {
        scopeBaseline = TransactionScopeMetrics.snapshot().active();
        dataService = dataService();
        prepareTable();
        metaDataCache = metaDataCache();

        Object schemaTarget = AopTestUtils.getUltimateTargetObject(dataSchemaService);
        ReflectionTestUtils.setField(schemaTarget, "metaDataCache", metaDataCache);
        ReflectionTestUtils.setField(dataSchemaController, "metaDataCache", metaDataCache);
        ReflectionTestUtils.setField(dataSchemaController, "dataSchemaService", dataSchemaService);

        Object controllerTarget = AopTestUtils.getUltimateTargetObject(metaObjectController);
        ReflectionTestUtils.setField(controllerTarget, "metaDataCache", metaDataCache);
        ReflectionTestUtils.setField(controllerTarget, "applicationResourcesManager",
            mock(ApplicationResourcesManager.class));

        originalCachedDataSupplier = SecurityMetadata.cachedDataSupplier;
        configureSecurityMetadata();
    }

    @AfterEach
    void tearDown() {
        try {
            assertReleased();
        } finally {
            SecurityMetadata.setCachedDataSupplier(originalCachedDataSupplier);
            SecurityMetadata.evictUserPowerInfo(USER_CODE);
            AbstractDBConnectPools.closeAllDataSources();
        }
    }

    @Test
    void metaObjectControllerSuccessCommitsAndReleasesScope() throws Exception {
        assertTrue(AopUtils.isAopProxy(metaObjectController));
        MetaObjectService service = mock(MetaObjectService.class);
        when(service.getObjectById(anyString(), anyMap())).thenAnswer(invocation -> {
            Connection connection = AbstractSourceConnectThreadHolder.fetchConnect(dataService);
            try (Statement statement = connection.createStatement();
                 ResultSet resultSet = statement.executeQuery(
                     "SELECT value_text FROM " + TABLE + " WHERE id = 1")) {
                assertTrue(resultSet.next());
                return Map.of("valueText", resultSet.getString(1));
            }
        });
        Object controllerTarget = AopTestUtils.getUltimateTargetObject(metaObjectController);
        ReflectionTestUtils.setField(controllerTarget, "metaObjectService", service);

        Map<String, Object> result = metaObjectController.getObject("phase1-table", request());

        assertEquals("before", result.get("valueText"));
        assertReleased();
    }

    @Test
    void metaObjectControllerExceptionRollsBackAndReleasesScope() {
        MetaObjectService service = mock(MetaObjectService.class);
        when(service.getObjectById(anyString(), anyMap())).thenAnswer(invocation -> {
            Connection connection = AbstractSourceConnectThreadHolder.fetchConnect(dataService);
            try (Statement statement = connection.createStatement()) {
                statement.executeUpdate(
                    "UPDATE " + TABLE + " SET value_text = 'not-committed' WHERE id = 1");
            }
            throw new IllegalStateException("phase1 controller failure");
        });
        Object controllerTarget = AopTestUtils.getUltimateTargetObject(metaObjectController);
        ReflectionTestUtils.setField(controllerTarget, "metaObjectService", service);

        IllegalStateException error = assertThrows(IllegalStateException.class,
            () -> metaObjectController.getObject("phase1-table", request()));

        assertEquals("phase1 controller failure", error.getMessage());
        assertEquals("before", queryValue());
        assertReleased();
    }

    @Test
    void dataSchemaControllerSuccessReleasesServiceScope() {
        List<ColumnSchema> columns = dataSchemaController.generateSqlColumn(
            SERVICE_ID, "SELECT id, value_text FROM " + TABLE, request());

        assertEquals(2, columns.size());
        assertTrue(columns.stream().anyMatch(column -> "id".equalsIgnoreCase(column.getColumnName())));
        assertTrue(columns.stream().anyMatch(
            column -> "value_text".equalsIgnoreCase(column.getColumnName())));
        assertReleased();
    }

    @Test
    void dataSchemaSqlExceptionFallbackIsExplainableAndReleasesScope() {
        List<ColumnSchema> columns = dataSchemaController.generateSqlColumn(
            SERVICE_ID, "SELECT missing_column FROM " + TABLE, request());

        assertFalse(columns.isEmpty());
        assertTrue(columns.stream().anyMatch(
            column -> "missing_column".equalsIgnoreCase(column.getColumnName())));
        assertReleased();
    }

    @Test
    void dataSchemaControllerRuntimeExceptionRollsBackAndReleasesScope() {
        AspectJProxyFactory proxyFactory = new AspectJProxyFactory(
            new FailingDataSchemaService(dataService));
        proxyFactory.addAspect(transactionAspect);
        ReflectionTestUtils.setField(dataSchemaController, "dataSchemaService",
            proxyFactory.getProxy());

        IllegalStateException error = assertThrows(IllegalStateException.class,
            () -> dataSchemaController.generateSqlColumn(
                SERVICE_ID, "SELECT id FROM " + TABLE, request()));

        assertEquals("phase1 schema failure", error.getMessage());
        assertReleased();
    }

    private MockHttpServletRequest request() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        UserInfo user = new UserInfo();
        user.setUserCode(USER_CODE);
        SessionDataUtils.setSessionUser(request, user);
        return request;
    }

    private void configureSecurityMetadata() {
        CachedDataSupplier supplier = mock(CachedDataSupplier.class);
        JSONArray roles = new JSONArray();
        JSONObject role = new JSONObject();
        role.put("roleCode", "phase1-role");
        role.put("roleType", "N");
        roles.add(role);
        WorkGroup group = new WorkGroup();
        group.setGroupId(TOP_UNIT);
        group.setUserCode(USER_CODE);
        group.setTopUnit(TOP_UNIT);
        group.setRoleCode("phase1-member");
        when(supplier.listUserRolesByTenant(TOP_UNIT, USER_CODE)).thenReturn(roles);
        when(supplier.listUserGroupsByTenant(TOP_UNIT, USER_CODE)).thenReturn(List.of(group));
        SecurityMetadata.setCachedDataSupplier(supplier);
        SecurityMetadata.evictUserPowerInfo(USER_CODE);
    }

    private MetaDataCache metaDataCache() {
        MetaDataCache cache = mock(MetaDataCache.class);
        MetaTable table = new MetaTable();
        table.setTableId("phase1-table");
        table.setTableName(TABLE);
        table.setServiceId(SERVICE_ID);
        when(cache.getDataService(SERVICE_ID)).thenReturn(dataService);
        when(cache.getTableInfo("phase1-table")).thenReturn(table);
        return cache;
    }

    private DataService dataService() {
        DataService service = new DataService();
        service.setServiceId(SERVICE_ID);
        service.setServiceName("phase1 API dynamic H2");
        service.setTopUnit(TOP_UNIT);
        service.setServiceType(DataService.TYPE_DATABASE);
        service.setServiceUrl(
            "jdbc:h2:mem:dde_fix_api_context;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1");
        service.setUsername("sa");
        service.setPassword("");
        JSONObject extProps = new JSONObject();
        extProps.put("maxActive", 3);
        extProps.put("minIdle", 1);
        service.setExtProps(extProps);
        return service;
    }

    private void prepareTable() throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(dataService);
             Statement statement = connection.createStatement()) {
            statement.execute("DROP TABLE IF EXISTS " + TABLE);
            statement.execute("CREATE TABLE " + TABLE
                + " (id INT NOT NULL PRIMARY KEY, value_text VARCHAR(64))");
            statement.executeUpdate("INSERT INTO " + TABLE + " VALUES (1, 'before')");
            connection.commit();
        }
    }

    private String queryValue() {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(dataService);
             Statement statement = connection.createStatement();
             ResultSet resultSet = statement.executeQuery(
                 "SELECT value_text FROM " + TABLE + " WHERE id = 1")) {
            assertTrue(resultSet.next());
            connection.commit();
            return resultSet.getString(1);
        } catch (SQLException exception) {
            throw new AssertionError("读取阶段 1 测试表失败", exception);
        }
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

    private static final class FailingDataSchemaService implements DataSchemaService {
        private final DataService dataService;

        private FailingDataSchemaService(DataService dataService) {
            this.dataService = dataService;
        }

        @Override
        public Set<String> generateSqlParams(String sql) {
            return Collections.emptySet();
        }

        @Override
        @MetadataJdbcTransaction
        public List<ColumnSchema> generateSqlFields(String databaseCode, String sql,
                                                    Map<String, Object> params) {
            try {
                AbstractSourceConnectThreadHolder.fetchConnect(dataService);
            } catch (SQLException exception) {
                throw new IllegalStateException("phase1 schema connection failure", exception);
            }
            throw new IllegalStateException("phase1 schema failure");
        }

        @Override
        public List<ColumnSchema> generateTableColumns(MetaTable metaTable) {
            return Collections.emptyList();
        }
    }
}
