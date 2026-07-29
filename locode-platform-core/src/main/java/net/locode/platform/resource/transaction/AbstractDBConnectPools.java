package net.locode.platform.resource.transaction;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.utils.DBType;
import com.zaxxer.hikari.HikariDataSource;
import com.zaxxer.hikari.HikariPoolMXBean;
import net.locode.platform.resource.po.DataService;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;


/**
 * @author zhf
 */
public abstract class AbstractDBConnectPools {
    private static final Logger logger = LoggerFactory.getLogger(AbstractDBConnectPools.class);
    /** connectionTimeout 保护上限：Hikari 的 borrow 循环在 elapsed >= connectionTimeout 时才抛超时，
     *  若被配成几十万毫秒（常见于把秒当毫秒），单次获取连接即可把业务线程挂死十几分钟。
     *  超过此值视为配置错误，夹紧到上限并告警。 */
    private static final int MAX_CONNECTION_TIMEOUT_MS = 60000;
    private static final
    ConcurrentHashMap<String, HikariDataSource> DATABASE_SOURCE_POOLS
        = new ConcurrentHashMap<>();

    private AbstractDBConnectPools() {
        throw new IllegalAccessError("Utility class");
    }

    private static HikariDataSource createDataSource(DataService dsDesc) {
        HikariDataSource ds = new HikariDataSource();
        //ds.setConnectionErrorRetryAttempts(3);
        DBType dbType=DBType.mapDBType(dsDesc.getDatabaseUrl());
        ds.setDriverClassName(DBType.getDbDriver(dbType));
        ds.setUsername(dsDesc.getUsername());
        ds.setPassword(dsDesc.getClearPassword());
        String jdbcUrl = dsDesc.getDatabaseUrl();
        // 为 MySQL 连接添加必要的参数以解决 Public Key Retrieval 问题
        if (dbType == DBType.MySql && !jdbcUrl.contains("allowPublicKeyRetrieval")) {
            jdbcUrl += (jdbcUrl.contains("?") ? "&" : "?") + "allowPublicKeyRetrieval=true";
        }
        ds.setJdbcUrl(jdbcUrl);

        ds.setPoolName("locode-" + dsDesc.getDatabaseCode());
        int leakDetectionThreshold = NumberBaseOpt.castObjectToInteger(
            dsDesc.getExtProp("leakDetectionThreshold"), 0);
        if (leakDetectionThreshold >= 2000) {
            ds.setLeakDetectionThreshold(leakDetectionThreshold);
        }

        // 事务连接统一由 scope 在结束时提交/回滚，池默认关闭自动提交，
        // 避免借出连接后再次 setAutoCommit 失败而无法归还连接。
        ds.setAutoCommit(false);

        ds.setMaximumPoolSize(NumberBaseOpt.castObjectToInteger(
            dsDesc.getExtProp("maxActive"), 50));
        ds.setMaxLifetime(NumberBaseOpt.castObjectToInteger(
            dsDesc.getExtProp("maxLifetime"), 1800000));
        ds.setIdleTimeout(NumberBaseOpt.castObjectToInteger(
            dsDesc.getExtProp("idleTimeout"), 600000));

        ds.setConnectionTimeout(resolveConnectionTimeout(dsDesc));

        ds.setMinimumIdle(NumberBaseOpt.castObjectToInteger(
            dsDesc.getExtProp("minIdle"), 5));

        ds.setValidationTimeout(NumberBaseOpt.castObjectToInteger(
            dsDesc.getExtProp("validationTimeout"), 5000));

        boolean testWhileIdle = BooleanBaseOpt.castObjectToBoolean(
            dsDesc.getExtProp("testWhileIdle"), true);
        // 不再按 dbType 自动填默认 validationQuery：HikariCP 在未设置 connectionTestQuery 时
        // 会用 JDBC4 Connection.isValid(validationTimeout) 校验，这是官方推荐路径；且 isValid 通常
        // 能正确遵守 validationTimeout，避免在僵尸连接上靠 Statement.setQueryTimeout 限时被驱动忽略而挂死。
        // 仅当用户在 extProp 显式配置了 validationQuery 时才作为测试查询（给怪驱动留 override 口子）。
        String validationQuery = StringBaseOpt.castObjectToString(dsDesc.getExtProp("validationQuery"));
        if(testWhileIdle && StringUtils.isNotBlank(validationQuery)){
            ds.setConnectionTestQuery(validationQuery);
        }
        return ds;
    }

    /**
     * 解析 connectionTimeout，并对异常大的值做夹紧保护。
     */
    private static int resolveConnectionTimeout(DataService dsDesc) {
        int configured = NumberBaseOpt.castObjectToInteger(
                dsDesc.getExtProp("connectionTimeout"), 5000);
        if (configured > MAX_CONNECTION_TIMEOUT_MS) {
            logger.warn("数据源 [{}] 的 connectionTimeout 配置为 {}ms，超过保护上限 {}ms，已夹紧为上限。" +
                            "过大的 connectionTimeout 会让单次获取连接挂住线程数分钟，请检查是否把秒当成了毫秒。",
                    dsDesc.getDatabaseCode(), configured, MAX_CONNECTION_TIMEOUT_MS);
            return MAX_CONNECTION_TIMEOUT_MS;
        }
        return configured;
    }

    public static synchronized void refreshDataSource(DataService dsDesc) {
        String key = resourceKey(dsDesc);
        if(DATABASE_SOURCE_POOLS.containsKey(key)){
            HikariDataSource ds = createDataSource(dsDesc);
            HikariDataSource oldDs = DATABASE_SOURCE_POOLS.put(key, ds);
            if(oldDs!=null) {
                warnIfPoolActive(key, oldDs);
                oldDs.close();
            }
        }
    }
    public static synchronized void delDataSource(DataService dsDesc) {
        HikariDataSource oldDs = DATABASE_SOURCE_POOLS.remove(resourceKey(dsDesc));
        if(oldDs!=null) {
            oldDs.close();
        }
    }

    public static Connection getDbcpConnect(DataService dsDesc) throws SQLException {
        // 使用 computeIfAbsent 保证池的懒创建线程安全，无需 synchronized 全局锁。
        // 之前的 synchronized 会让所有数据源、所有线程串行获取连接，一旦某个线程因池耗尽而
        // 阻塞（最长 connectionTimeout），其余线程全部被锁死，引发雪崩式超时。
        HikariDataSource ds = DATABASE_SOURCE_POOLS.computeIfAbsent(resourceKey(dsDesc),
            key -> createDataSource(dsDesc));
        try {
            return ds.getConnection();
        }catch (SQLException e) {
            // 池耗尽时快速失败并打印池状态，便于定位是连接泄漏还是慢查询。
            // 不再 sleep+重试：池耗尽期间重试只会再次阻塞 connectionTimeout，
            // 且原先重试发生在 synchronized 方法内，归还连接的线程也进不来，雪崩被锁死。
            logPoolStatus(dsDesc, ds, e);
            throw e;
        }
    }

    /**
     * 关闭所有数据库池。应用上下文关闭、测试上下文重建和热部署都必须调用此方法，
     * 不能依赖 JVM 退出时操作系统回收连接。
     */
    public static synchronized void closeAllDataSources() {
        for (HikariDataSource dataSource : DATABASE_SOURCE_POOLS.values()) {
            try {
                dataSource.close();
            } catch (Exception e) {
                logger.error("关闭数据库连接池异常", e);
            }
        }
        DATABASE_SOURCE_POOLS.clear();
    }

    /** 返回不包含连接凭据的池状态快照，供健康检查和故障排查使用。 */
    public static Map<String, PoolStatus> snapshotPoolStatus() {
        Map<String, PoolStatus> snapshot = new HashMap<>();
        for (Map.Entry<String, HikariDataSource> entry : DATABASE_SOURCE_POOLS.entrySet()) {
            HikariDataSource dataSource = entry.getValue();
            HikariPoolMXBean mxBean = dataSource.getHikariPoolMXBean();
            if (mxBean == null) {
                snapshot.put(entry.getKey(), new PoolStatus(entry.getKey(), dataSource.isClosed(),
                    0, 0, 0, 0));
            } else {
                snapshot.put(entry.getKey(), new PoolStatus(entry.getKey(), dataSource.isClosed(),
                    mxBean.getActiveConnections(), mxBean.getIdleConnections(),
                    mxBean.getTotalConnections(), mxBean.getThreadsAwaitingConnection()));
            }
        }
        return snapshot;
    }

    private static void warnIfPoolActive(String key, HikariDataSource dataSource) {
        HikariPoolMXBean mxBean = dataSource.getHikariPoolMXBean();
        if (mxBean != null && mxBean.getActiveConnections() > 0) {
            logger.warn("刷新数据库池 [{}] 时仍有 {} 个活跃连接；当前实现会立即关闭旧池，"
                    + "建议等待事务 scope 结束后再刷新。", key, mxBean.getActiveConnections());
        }
    }

    public record PoolStatus(String resourceKey, boolean closed, int activeConnections,
                             int idleConnections, int totalConnections,
                             int threadsAwaitingConnection) {
    }

    private static String resourceKey(DataService dsDesc) {
        Objects.requireNonNull(dsDesc, "数据资源不能为空");
        String key = dsDesc.getDatabaseCode();
        if (StringUtils.isBlank(key)) {
            throw new IllegalArgumentException("数据资源代码不能为空");
        }
        return key;
    }

    /**
     * 打印 HikariCP 池状态，用于连接获取失败时的诊断。
     */
    private static void logPoolStatus(DataService dsDesc, HikariDataSource ds, SQLException e) {
        try {
            if (ds.isClosed()) {
                logger.error("获取数据库连接失败，数据源 [{}] 的连接池已关闭: {}",
                        dsDesc.getDatabaseCode(), e.getMessage(), e);
                return;
            }
            // getHikariPoolMXBean 在池启动后才可用
            HikariPoolMXBean mxBean = ds.getHikariPoolMXBean();
            if (mxBean != null) {
                logger.error("获取数据库连接失败，数据源 [{}] 池状态: active={}, idle={}, 等待线程数={}, 总连接={}, max={}, 错误: {}",
                        dsDesc.getDatabaseCode(),
                        mxBean.getActiveConnections(), mxBean.getIdleConnections(),
                        mxBean.getThreadsAwaitingConnection(), mxBean.getTotalConnections(),
                        ds.getMaximumPoolSize(), e.getMessage(), e);
            } else {
                logger.error("获取数据库连接失败，数据源 [{}]: {}", dsDesc.getDatabaseCode(), e.getMessage(), e);
            }
        } catch (Exception ignore) {
            logger.error(e.getMessage(), e);
        }
    }

    public static void closeConnect(Connection conn) {
        if (conn != null) {
            try {
                conn.close();
            } catch (SQLException e) {
                logger.error(e.getMessage(), e);
            }
        }
    }

    public static void testConnect(DataService sourceInfo) throws SQLException {
        try (HikariDataSource ds = createDataSource(sourceInfo);
             Connection conn = ds.getConnection()) {
        }
    }

}
