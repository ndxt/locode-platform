package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.transaction.AbstractRedisConnectPools;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.TransactionScope;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.context.MessageSource;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.test.util.ReflectionTestUtils;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.*;

/**
 * DDE 算子真实 MySQL 集成测试基类。
 *
 * <p>提供专用 test 库（MySQL 8.0.30）的连接池、建表/清理、元数据 stub、算子执行 scope 包装等
 * 公共设施。所有集成测试共用此基类，测试表统一加 {@code dde_acc_} 前缀并在 {@code @AfterEach} 清理，
 * 避免污染共享库。范式参考 {@code ResourcePoolLifecycleTest}。
 *
 * <p>本基类不依赖 Spring 容器：DataService PO 直接配置 HikariCP 连接池，算子通过
 * {@link ReflectionTestUtils} 手动注入依赖，上下文用 {@code new DataOptContext(Locale.CHINA)}。
 */
public abstract class DdeMysqlIntegrationTestBase {

    /**
     * 默认真实 MySQL 测试库：专用 test 库，无敏感数据，仅供集成测试建/删临时表，开箱即用。
     * 如需指向其他库，可用系统属性 {@code dde.test.mysql.*} 或环境变量 {@code DDE_TEST_MYSQL_*} 覆盖。
     * 启用 rewriteBatchedStatements=true：让 JDBC batch（addBatch/executeBatch）合并为多值 INSERT，
     * 这是 MySQL 标准的 batch 优化，测得的才是真正的"JDBC batch 吞吐"。未启用时 100K 逐条 batch
     * 约 135s/741 items/s（配置瓶颈，非算子缺陷）——该发现记入验收报告。
     */
    private static final String DEFAULT_MYSQL_URL =
        "jdbc:mysql://192.168.137.63:30308/test?characterEncoding=UTF-8&useSSL=false"
            + "&useUnicode=true&serverTimezone=UTC&rewriteBatchedStatements=true";
    private static final String DEFAULT_MYSQL_USER = "root";
    private static final String DEFAULT_MYSQL_PASSWORD = "iIl1o0O";

    protected static final String MYSQL_URL = mysqlSetting(
        "dde.test.mysql.url", "DDE_TEST_MYSQL_URL", DEFAULT_MYSQL_URL);
    protected static final String MYSQL_USER = mysqlSetting(
        "dde.test.mysql.user", "DDE_TEST_MYSQL_USER", DEFAULT_MYSQL_USER);
    protected static final String MYSQL_PASSWORD = mysqlSetting(
        "dde.test.mysql.password", "DDE_TEST_MYSQL_PASSWORD", DEFAULT_MYSQL_PASSWORD);
    protected static final String DEFAULT_SERVICE_ID = "dde-acc-mysql";

    private DataService dataService;
    private MessageSource messageSource;

    private static String mysqlSetting(String propertyName, String environmentName,
                                       String defaultValue) {
        String value = System.getProperty(propertyName);
        if (value == null || value.isBlank()) {
            value = System.getenv(environmentName);
        }
        if (value == null || value.isBlank()) {
            return defaultValue;
        }
        return value;
    }

    @BeforeEach
    void setUpBaseEnvironment() {
        dataService = mysqlDataService(DEFAULT_SERVICE_ID, 20);
        messageSource = createMessageSource();
    }

    @AfterEach
    void tearDownBaseEnvironment() {
        AbstractDBConnectPools.closeAllDataSources();
        AbstractRedisConnectPools.closeAllRedisClients();
    }

    protected DataService dataService() {
        return dataService;
    }

    /** 新建独立的大连接池 DataService（并发门禁测试需要 ≥100 连接）。 */
    protected DataService newDataService(String serviceId, int maxActive) {
        return mysqlDataService(serviceId, maxActive);
    }

    /** JDBC metadata must follow the explicitly selected test database. */
    protected String mysqlCatalog(DataService service) throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(service)) {
            return connection.getCatalog();
        }
    }

    /** 基于同一真实 MySQL URL 创建使用指定账号的独立 DataService。 */
    protected DataService newDataServiceWithCredentials(String serviceId, int maxActive,
                                                        String username, String password) {
        DataService service = mysqlDataService(serviceId, maxActive);
        service.setUsername(username);
        service.setPassword(password);
        return service;
    }

    protected MessageSource messageSource() {
        return messageSource;
    }

    // ======================== DDL / 校验辅助（直连，不走算子） ========================

    /** 直接通过连接池执行 DDL（建表/删表）。连接 autoCommit=false，需显式 commit。 */
    protected void executeDdl(String sql) {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService);
             Statement stmt = conn.createStatement()) {
            stmt.execute(sql);
            conn.commit();
        } catch (SQLException e) {
            throw new AssertionError("DDL 执行失败: " + sql, e);
        }
    }

    protected void dropTableIfExists(String table) {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService);
             Statement stmt = conn.createStatement()) {
            stmt.execute("DROP TABLE IF EXISTS " + table);
            conn.commit();
        } catch (SQLException e) {
            throw new AssertionError("DROP 失败: " + table, e);
        }
    }

    protected int countRows(String table) {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService);
             Statement stmt = conn.createStatement();
             ResultSet rs = stmt.executeQuery("SELECT COUNT(*) FROM " + table)) {
            conn.commit();
            rs.next();
            return rs.getInt(1);
        } catch (SQLException e) {
            throw new AssertionError("COUNT 失败: " + table, e);
        }
    }

    /** 读取全表用于结果核对（列名按 ResultSet 元数据 label）。 */
    protected List<Map<String, Object>> queryAll(String table) {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService);
             Statement stmt = conn.createStatement();
             ResultSet rs = stmt.executeQuery("SELECT * FROM " + table)) {
            conn.commit();
            List<Map<String, Object>> rows = new ArrayList<>();
            int columnCount = rs.getMetaData().getColumnCount();
            while (rs.next()) {
                Map<String, Object> row = new HashMap<>();
                for (int i = 1; i <= columnCount; i++) {
                    row.put(rs.getMetaData().getColumnLabel(i), rs.getObject(i));
                }
                rows.add(row);
            }
            return rows;
        } catch (SQLException e) {
            throw new AssertionError("SELECT 失败: " + table, e);
        }
    }

    // ======================== 算子执行 scope 包装 ========================

    /**
     * 在事务 scope 内执行算子并提交。算子内部通过
     * {@link AbstractSourceConnectThreadHolder#fetchConnect} 借连接，必须先开 scope。
     */
    protected ResponseData runInScope(BizOperation op, BizModel bizModel, OptNode node,
                                      DataOptContext ctx) throws Exception {
        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        try {
            ResponseData resp = op.runOpt(bizModel, node, ctx);
            scope.commit();
            return resp;
        } catch (Exception e) {
            rollbackQuietly(scope);
            throw e;
        } finally {
            closeQuietly(scope);
        }
    }

    /**
     * 在 scope 内执行算子但不提交（用于验证 rollback 后写入未持久化）。
     */
    protected ResponseData runInScopeWithoutCommit(BizOperation op, BizModel bizModel, OptNode node,
                                                   DataOptContext ctx) throws Exception {
        TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope();
        try {
            ResponseData resp = op.runOpt(bizModel, node, ctx);
            return resp;
        } finally {
            rollbackQuietly(scope);
            closeQuietly(scope);
        }
    }

    private static void rollbackQuietly(TransactionScope scope) {
        try {
            scope.rollback(null);
        } catch (Exception ignore) {
            // 仅作清理，忽略回滚异常
        }
    }

    private static void closeQuietly(TransactionScope scope) {
        try {
            scope.close();
        } catch (Exception ignore) {
            // 仅作清理
        }
    }

    // ======================== 上下文 / 元数据工厂 ========================

    protected DataOptContext context() {
        DataOptContext ctx = new DataOptContext(Locale.CHINA);
        // 默认 ERROR 级别；logLevel 为 null 时算子内部 int == 比较会触发 Integer 拆箱 NPE
        ctx.setLogLevel(ConstantValue.LOGLEVEL_TYPE_ERROR);
        return ctx;
    }

    protected MetaTable metaTable(String tableId, String tableName, String serviceId,
                                  MetaColumn... columns) {
        MetaTable table = new MetaTable();
        table.setTableId(tableId);
        table.setTableName(tableName);
        table.setServiceId(serviceId);
        table.setTableLabelName(tableId);
        for (MetaColumn column : columns) {
            table.addColumn(column);
        }
        return table;
    }

    protected MetaColumn column(String columnName, String fieldType, boolean primaryKey,
                                String autoCreateRule) {
        MetaColumn c = new MetaColumn();
        c.setColumnName(columnName);
        c.setFieldType(fieldType);
        c.setPrimaryKey(primaryKey);
        c.setAutoCreateRule(autoCreateRule);
        return c;
    }

    /** 单表 MetaDataCache stub：所有 tableId 查询返回同一张表，所有 serviceId 返回同一数据源。 */
    protected MetaDataCache singleTableCache(MetaTable table, DataService ds) {
        return new MetaDataCache() {
            @Override
            public DataService getDataService(String serviceId) {
                return ds;
            }

            @Override
            public MetaTable getTableInfo(String tableId) {
                return table;
            }

            @Override
            public MetaTable getTableInfoWithRelations(String tableId) {
                return table;
            }

            @Override
            public MetaTable getTableInfoWithParents(String tableId) {
                return table;
            }

            @Override
            public MetaTable getTableInfoAll(String tableId) {
                return table;
            }

            @Override
            public void evictTableInfo(String tableId) {
                // no-op
            }

            @Override
            public void evictDataService(String serviceId) {
                // no-op
            }

            @Override
            public void evictDataServiceMetadata(String serviceId) { }

            @Override
            public void evictAll() {
                // no-op
            }
        };
    }

    // ======================== OptNode / callParams 构造 ========================

    protected OptNode node(String id, String type, JSONObject callParams) {
        JSONObject json = new JSONObject();
        json.put("id", id);
        json.put("type", type);
        json.put("callParams", callParams);
        return new OptNode(json);
    }

    /** variable 引用：{"__type__":"variable","value":dataSetName} —— 取 bizModel 数据集。 */
    protected static JSONObject dataVariable(String dataSetName) {
        JSONObject p = new JSONObject();
        p.put("__type__", "variable");
        p.put("value", dataSetName);
        return p;
    }

    /** list-as-map 字段映射：每对为 {数据库字段, 数据字段表达式}。 */
    protected static JSONObject listAsMap(String[]... entries) {
        JSONObject p = new JSONObject();
        p.put("__type__", "list-as-map");
        JSONArray arr = new JSONArray();
        for (String[] entry : entries) {
            JSONObject item = new JSONObject();
            item.put("key", entry[0]);
            item.put("value", entry[1]);
            arr.add(item);
        }
        p.put("value", arr);
        return p;
    }

    // ======================== 依赖注入 ========================

    protected <T> T inject(T bean, String fieldName, Object value) {
        ReflectionTestUtils.setField(bean, fieldName, value);
        return bean;
    }

    // ======================== 私有工厂 ========================

    private static DataService mysqlDataService(String serviceId, int maxActive) {
        DataService ds = new DataService();
        ds.setServiceId(serviceId);
        ds.setServiceName(serviceId);
        ds.setServiceType(DataService.TYPE_DATABASE);
        ds.setServiceUrl(MYSQL_URL);
        ds.setUsername(MYSQL_USER);
        ds.setPassword(MYSQL_PASSWORD);
        JSONObject ext = new JSONObject();
        ext.put("minIdle", 1);
        ext.put("maxActive", maxActive);
        ext.put("connectionTimeout", 10_000);
        ext.put("drainTimeout", 1_000L);
        ext.put("forceCloseOnDrainTimeout", true);
        ds.setExtProps(ext);
        return ds;
    }

    private static MessageSource createMessageSource() {
        ResourceBundleMessageSource source = new ResourceBundleMessageSource();
        source.setBasename("i18n/dde");
        source.setDefaultEncoding("UTF-8");
        return source;
    }

    /** 便于子类构造 FieldType 常量引用。 */
    protected static String fieldTypeString() {
        return FieldType.STRING;
    }
}
