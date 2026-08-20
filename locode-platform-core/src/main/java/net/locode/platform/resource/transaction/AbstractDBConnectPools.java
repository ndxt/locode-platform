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

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

/** 数据库连接池注册表，支持按版本 draining。 */
public abstract class AbstractDBConnectPools {
    private static final Logger logger = LoggerFactory.getLogger(AbstractDBConnectPools.class);
    private static final int DEFAULT_CONNECTION_TIMEOUT_MS = 30000;
    private static final int MAX_CONNECTION_TIMEOUT_MS = 60000;
    private static final int MAX_POOL_SIZE = 1000;
    private static final long DEFAULT_DRAIN_TIMEOUT_MS = 60000L;
    private static final AtomicLong POOL_VERSION = new AtomicLong();
    private static final ConcurrentHashMap<String, PoolEntry<HikariDataSource>> DATABASE_SOURCE_POOLS
        = new ConcurrentHashMap<>();
    private static final Set<PoolEntry<HikariDataSource>> DRAINING_POOLS
        = ConcurrentHashMap.newKeySet();

    private AbstractDBConnectPools() {
        throw new IllegalAccessError("Utility class");
    }

    private static PoolEntry<HikariDataSource> createPoolEntry(DataService dsDesc) {
        String key = resourceKey(dsDesc);
        long version = POOL_VERSION.incrementAndGet();
        HikariDataSource dataSource = createDataSource(dsDesc, version);
        PoolEntry<HikariDataSource> entry = new PoolEntry<>(key, version, dataSource,
            AbstractDBConnectPools::closeDataSource, null);
        entry.setClosedCallback(() -> DRAINING_POOLS.remove(entry));
        return entry;
    }

    private static HikariDataSource createDataSource(DataService dsDesc, long version) {
        PoolParameters parameters = validatePoolParameters(dsDesc);
        HikariDataSource ds = new HikariDataSource();
        DBType dbType = DBType.mapDBType(dsDesc.getDatabaseUrl());
        String driverClassName = StringBaseOpt.castObjectToString(dsDesc.getExtProp("driverClassName"));
        if(StringUtils.isBlank(driverClassName)){
            driverClassName = DBType.getDbDriver(dbType);
        }
        if(StringUtils.isNotBlank(driverClassName)) {
            ds.setDriverClassName(driverClassName);
        }
        ds.setUsername(dsDesc.getUsername());
        ds.setPassword(dsDesc.getClearPassword());
        String jdbcUrl = dsDesc.getDatabaseUrl();
        if (dbType == DBType.MySql && !jdbcUrl.contains("allowPublicKeyRetrieval")) {
            jdbcUrl += (jdbcUrl.contains("?") ? "&" : "?") + "allowPublicKeyRetrieval=true";
        }
        ds.setJdbcUrl(jdbcUrl);

        ds.setPoolName("locode-" + dsDesc.getDatabaseCode() + "-v" + version);
        int leakDetectionThreshold = NumberBaseOpt.castObjectToInteger(
            dsDesc.getExtProp("leakDetectionThreshold"), 0);
        if (leakDetectionThreshold >= 2000) {
            ds.setLeakDetectionThreshold(leakDetectionThreshold);
        }
        ds.setAutoCommit(false);
        ds.setMaximumPoolSize(parameters.maxActive());
        ds.setMaxLifetime(NumberBaseOpt.castObjectToInteger(
            dsDesc.getExtProp("maxLifetime"), 1800000));
        ds.setIdleTimeout(NumberBaseOpt.castObjectToInteger(
            dsDesc.getExtProp("idleTimeout"), 600000));
        ds.setConnectionTimeout(parameters.connectionTimeout());
        ds.setMinimumIdle(parameters.minIdle());
        ds.setValidationTimeout(NumberBaseOpt.castObjectToInteger(
            dsDesc.getExtProp("validationTimeout"), 5000));

        boolean testWhileIdle = BooleanBaseOpt.castObjectToBoolean(
            dsDesc.getExtProp("testWhileIdle"), true);
        String validationQuery = StringBaseOpt.castObjectToString(dsDesc.getExtProp("validationQuery"));
        if (testWhileIdle && StringUtils.isNotBlank(validationQuery)) {
            ds.setConnectionTestQuery(validationQuery);
        }
        return ds;
    }

    private static int resolveConnectionTimeout(DataService dsDesc) {
        int configured = NumberBaseOpt.castObjectToInteger(
            dsDesc.getExtProp("connectionTimeout"), DEFAULT_CONNECTION_TIMEOUT_MS);
        if (configured <= 0) {
            throw new IllegalArgumentException("connectionTimeout 必须大于 0");
        }
        if (configured > MAX_CONNECTION_TIMEOUT_MS) {
            logger.warn("数据源 [{}] 的 connectionTimeout 配置为 {}ms，超过保护上限 {}ms，已夹紧为上限。"
                    + "过大的 connectionTimeout 会让单次获取连接挂住线程数分钟，请检查是否把秒当成了毫秒。",
                dsDesc.getDatabaseCode(), configured, MAX_CONNECTION_TIMEOUT_MS);
            return MAX_CONNECTION_TIMEOUT_MS;
        }
        return configured;
    }

    /** 在创建 Hikari 前校验并归一化池参数，避免错误配置延迟到首次借连接才失败。 */
    public static PoolParameters validatePoolParameters(DataService dsDesc) {
        Objects.requireNonNull(dsDesc, "数据资源不能为空");
        int maxActive = NumberBaseOpt.castObjectToInteger(dsDesc.getExtProp("maxActive"), 50);
        if (maxActive < 1 || maxActive > MAX_POOL_SIZE) {
            throw new IllegalArgumentException("maxActive 必须在 1-" + MAX_POOL_SIZE + " 范围内");
        }
        int configuredMinIdle = NumberBaseOpt.castObjectToInteger(dsDesc.getExtProp("minIdle"), 5);
        if (configuredMinIdle < 0) {
            throw new IllegalArgumentException("minIdle 不能小于 0");
        }
        int minIdle = Math.min(configuredMinIdle, maxActive);
        if (configuredMinIdle != minIdle) {
            logger.warn("数据源 [{}] 的 minIdle={} 大于 maxActive={}，已夹紧为 maxActive。",
                dsDesc.getDatabaseCode(), configuredMinIdle, maxActive);
        }
        return new PoolParameters(maxActive, minIdle, resolveConnectionTimeout(dsDesc));
    }

    public record PoolParameters(int maxActive, int minIdle, int connectionTimeout) {
    }

    public static synchronized void refreshDataSource(DataService dsDesc) {
        String key = resourceKey(dsDesc);
        PoolEntry<HikariDataSource> oldEntry = DATABASE_SOURCE_POOLS.get(key);
        if (oldEntry == null) {
            return;
        }
        PoolEntry<HikariDataSource> newEntry = createPoolEntry(dsDesc);
        DATABASE_SOURCE_POOLS.put(key, newEntry);
        beginDraining(oldEntry, dsDesc, "刷新");
    }

    public static synchronized void delDataSource(DataService dsDesc) {
        PoolEntry<HikariDataSource> oldEntry = DATABASE_SOURCE_POOLS.remove(resourceKey(dsDesc));
        if (oldEntry != null) {
            beginDraining(oldEntry, dsDesc, "删除");
        }
    }

    public static Connection getDbcpConnect(DataService dsDesc) throws SQLException {
        String key = resourceKey(dsDesc);
        while (true) {
            PoolEntry<HikariDataSource> entry = DATABASE_SOURCE_POOLS.computeIfAbsent(key,
                ignored -> createPoolEntry(dsDesc));
            if (!entry.tryAcquire()) {
                DATABASE_SOURCE_POOLS.remove(key, entry);
                continue;
            }
            try {
                Connection connection = entry.getResource().getConnection();
                return leasedConnection(connection, entry);
            } catch (SQLException e) {
                entry.release();
                logPoolStatus(dsDesc, entry, e);
                throw e;
            } catch (RuntimeException e) {
                entry.release();
                throw e;
            }
        }
    }

    public static synchronized void closeAllDataSources() {
        for (PoolEntry<HikariDataSource> entry : DATABASE_SOURCE_POOLS.values()) {
            entry.forceClose();
        }
        for (PoolEntry<HikariDataSource> entry : DRAINING_POOLS) {
            entry.forceClose();
        }
        DATABASE_SOURCE_POOLS.clear();
        DRAINING_POOLS.clear();
    }

    /** 返回包含所有当前版本和 draining 版本的池状态快照。 */
    public static Map<String, PoolStatus> snapshotPoolStatus() {
        cleanupClosedDrainingPools();
        Map<String, PoolStatus> snapshot = new LinkedHashMap<>();
        for (Map.Entry<String, PoolEntry<HikariDataSource>> entry : DATABASE_SOURCE_POOLS.entrySet()) {
            snapshot.put(entry.getKey(), poolStatus(entry.getValue(), true));
        }
        for (PoolEntry<HikariDataSource> entry : DRAINING_POOLS) {
            snapshot.put(entry.getServiceId() + "#" + entry.getVersion(), poolStatus(entry, false));
        }
        return snapshot;
    }

    private static PoolStatus poolStatus(PoolEntry<HikariDataSource> entry, boolean current) {
        HikariDataSource dataSource = entry.getResource();
        HikariPoolMXBean mxBean = dataSource.getHikariPoolMXBean();
        int active = 0;
        int idle = 0;
        int total = 0;
        int awaiting = 0;
        if (mxBean != null) {
            active = mxBean.getActiveConnections();
            idle = mxBean.getIdleConnections();
            total = mxBean.getTotalConnections();
            awaiting = mxBean.getThreadsAwaitingConnection();
        }
        return new PoolStatus(entry.getServiceId(), entry.getVersion(), current,
            entry.getState(), dataSource.isClosed(), entry.getReferences(),
            entry.getDrainDeadline(), active, idle, total, awaiting);
    }

    public record PoolStatus(String resourceKey, long version, boolean current,
                             PoolEntry.State state, boolean closed, int references,
                             long drainDeadline, int activeConnections,
                             int idleConnections, int totalConnections,
                             int threadsAwaitingConnection) {
    }

    private static void beginDraining(PoolEntry<HikariDataSource> entry,
                                      DataService dsDesc, String reason) {
        DRAINING_POOLS.add(entry);
        long timeout = NumberBaseOpt.castObjectToLong(
            dsDesc.getExtProp("drainTimeout"), DEFAULT_DRAIN_TIMEOUT_MS);
        boolean forceClose = BooleanBaseOpt.castObjectToBoolean(
            dsDesc.getExtProp("forceCloseOnDrainTimeout"), true);
        entry.beginDraining(timeout, forceClose, timedOut ->
            logger.warn("{}数据库池 [{}] 版本 {} draining 超时，仍有 {} 个引用；forceClose={}",
                reason, timedOut.getServiceId(), timedOut.getVersion(),
                timedOut.getReferences(), forceClose));
        cleanupClosedDrainingPools();
    }

    private static Connection leasedConnection(Connection connection,
                                                PoolEntry<HikariDataSource> entry) {
        AtomicBoolean released = new AtomicBoolean();
        return (Connection) Proxy.newProxyInstance(
            connection.getClass().getClassLoader(), new Class[]{Connection.class},
            (proxy, method, args) -> {
                if ("close".equals(method.getName()) && method.getParameterCount() == 0) {
                    if (released.compareAndSet(false, true)) {
                        try {
                            return method.invoke(connection, args);
                        } catch (InvocationTargetException exception) {
                            throw exception.getCause();
                        } finally {
                            entry.release();
                        }
                    }
                    return null;
                }
                if ("isClosed".equals(method.getName()) &&
                    (released.get() || entry.getState() == PoolEntry.State.FORCED_CLOSED
                        || entry.getState() == PoolEntry.State.CLOSE_FAILED)) {
                    return true;
                }
                try {
                    return method.invoke(connection, args);
                } catch (InvocationTargetException exception) {
                    throw exception.getCause();
                }
            });
    }

    private static void cleanupClosedDrainingPools() {
        DRAINING_POOLS.removeIf(entry -> entry.getState() == PoolEntry.State.CLOSED
            || entry.getState() == PoolEntry.State.FORCED_CLOSED
            || entry.getState() == PoolEntry.State.CLOSE_FAILED);
    }

    private static String resourceKey(DataService dsDesc) {
        Objects.requireNonNull(dsDesc, "数据资源不能为空");
        String key = dsDesc.getDatabaseCode();
        if (StringUtils.isBlank(key)) {
            throw new IllegalArgumentException("数据资源代码不能为空");
        }
        return key;
    }

    private static void logPoolStatus(DataService dsDesc, PoolEntry<HikariDataSource> entry,
                                      SQLException exception) {
        try {
            HikariDataSource ds = entry.getResource();
            if (ds.isClosed()) {
                logger.error("获取数据库连接失败，数据源 [{}] 版本 {} 的连接池已关闭: {}",
                    dsDesc.getDatabaseCode(), entry.getVersion(), exception.getMessage(), exception);
                return;
            }
            HikariPoolMXBean mxBean = ds.getHikariPoolMXBean();
            if (mxBean != null) {
                logger.error("获取数据库连接失败，数据源 [{}] 版本 {} 池状态: active={}, idle={}, "
                        + "等待线程数={}, 总连接={}, max={}, 引用={}, 错误: {}",
                    dsDesc.getDatabaseCode(), entry.getVersion(), mxBean.getActiveConnections(),
                    mxBean.getIdleConnections(), mxBean.getThreadsAwaitingConnection(),
                    mxBean.getTotalConnections(), ds.getMaximumPoolSize(), entry.getReferences(),
                    exception.getMessage(), exception);
            } else {
                logger.error("获取数据库连接失败，数据源 [{}] 版本 {}: {}",
                    dsDesc.getDatabaseCode(), entry.getVersion(), exception.getMessage(), exception);
            }
        } catch (Exception ignore) {
            logger.error(exception.getMessage(), exception);
        }
    }

    public static void closeConnect(Connection conn) throws SQLException {
        if (conn != null) {
            conn.close();
        }
    }

    private static void closeDataSource(HikariDataSource dataSource) throws Exception {
        dataSource.close();
    }

    public static void testConnect(DataService sourceInfo) throws SQLException {
        long version = POOL_VERSION.incrementAndGet();
        try (HikariDataSource ds = createDataSource(sourceInfo, version);
             Connection conn = ds.getConnection()) {
            // 成功取得连接即表示测试通过。
        }
    }
}
