package net.locode.platform.resource.transaction;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import io.lettuce.core.RedisClient;
import io.lettuce.core.RedisURI;
import io.lettuce.core.api.StatefulRedisConnection;
import net.locode.platform.resource.po.DataService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;

/** Redis 客户端注册表，支持按版本 draining。 */
public abstract class AbstractRedisConnectPools {
    private static final Logger logger = LoggerFactory.getLogger(AbstractRedisConnectPools.class);
    private static final long DEFAULT_DRAIN_TIMEOUT_MS = 60000L;
    private static final AtomicLong CLIENT_VERSION = new AtomicLong();
    private static final Map<String, PoolEntry<RedisClient>> REDIS_CLIENT_POOLS
        = new ConcurrentHashMap<>();
    private static final Set<PoolEntry<RedisClient>> DRAINING_CLIENTS
        = ConcurrentHashMap.newKeySet();

    private AbstractRedisConnectPools() {
        throw new IllegalAccessError("Utility class");
    }

    private static PoolEntry<RedisClient> createPoolEntry(DataService dsDesc) {
        String key = resourceKey(dsDesc);
        long version = CLIENT_VERSION.incrementAndGet();
        PoolEntry<RedisClient> entry = new PoolEntry<>(key, version, createRedisClient(dsDesc),
            AbstractRedisConnectPools::closeClient, null);
        entry.setClosedCallback(() -> DRAINING_CLIENTS.remove(entry));
        return entry;
    }

    private static RedisClient createRedisClient(DataService dsDesc) {
        int databaseNumber = NumberBaseOpt.castObjectToInteger(dsDesc.getExtProp("database"), 0);
        RedisURI uri = RedisURI.builder().withHost(dsDesc.getDatabaseUrl())
            .withDatabase(databaseNumber)
            .withAuthentication(dsDesc.getUsername(), dsDesc.getClearPassword()).build();
        return RedisClient.create(uri);
    }

    static StatefulRedisConnection<String, String> getRedisConnect(DataService dsDesc) {
        String key = resourceKey(dsDesc);
        while (true) {
            PoolEntry<RedisClient> entry = REDIS_CLIENT_POOLS.computeIfAbsent(key,
                ignored -> createPoolEntry(dsDesc));
            if (!entry.tryAcquire()) {
                REDIS_CLIENT_POOLS.remove(key, entry);
                continue;
            }
            try {
                StatefulRedisConnection<String, String> connection = entry.getResource().connect();
                return leasedConnection(connection, entry);
            } catch (RuntimeException e) {
                entry.release();
                if (REDIS_CLIENT_POOLS.remove(key, entry)) {
                    beginDraining(entry, dsDesc, "连接失败");
                }
                throw e;
            }
        }
    }

    static void closeConnect(StatefulRedisConnection<String, String> connection) {
        if (connection != null) {
            connection.close();
        }
    }

    public static synchronized void refreshRedisClient(DataService dsDesc) {
        String key = resourceKey(dsDesc);
        PoolEntry<RedisClient> oldEntry = REDIS_CLIENT_POOLS.get(key);
        if (oldEntry == null) {
            return;
        }
        PoolEntry<RedisClient> newEntry = createPoolEntry(dsDesc);
        REDIS_CLIENT_POOLS.put(key, newEntry);
        beginDraining(oldEntry, dsDesc, "刷新");
    }

    public static synchronized void delRedisClient(DataService dsDesc) {
        PoolEntry<RedisClient> oldEntry = REDIS_CLIENT_POOLS.remove(resourceKey(dsDesc));
        if (oldEntry != null) {
            beginDraining(oldEntry, dsDesc, "删除");
        }
    }

    public static synchronized void closeAllRedisClients() {
        for (PoolEntry<RedisClient> entry : REDIS_CLIENT_POOLS.values()) {
            entry.forceClose();
        }
        for (PoolEntry<RedisClient> entry : DRAINING_CLIENTS) {
            entry.forceClose();
        }
        REDIS_CLIENT_POOLS.clear();
        DRAINING_CLIENTS.clear();
    }

    public static Map<String, ClientStatus> snapshotClientStatus() {
        cleanupClosedDrainingClients();
        Map<String, ClientStatus> snapshot = new LinkedHashMap<>();
        for (Map.Entry<String, PoolEntry<RedisClient>> entry : REDIS_CLIENT_POOLS.entrySet()) {
            snapshot.put(entry.getKey(), clientStatus(entry.getValue(), true));
        }
        for (PoolEntry<RedisClient> entry : DRAINING_CLIENTS) {
            snapshot.put(entry.getServiceId() + "#" + entry.getVersion(),
                clientStatus(entry, false));
        }
        return snapshot;
    }

    private static ClientStatus clientStatus(PoolEntry<RedisClient> entry, boolean current) {
        return new ClientStatus(entry.getServiceId(), entry.getVersion(), current,
            entry.getState(), entry.getReferences(), entry.getDrainDeadline());
    }

    public record ClientStatus(String resourceKey, long version, boolean current,
                               PoolEntry.State state, int references, long drainDeadline) {
    }

    private static void beginDraining(PoolEntry<RedisClient> entry,
                                      DataService dsDesc, String reason) {
        DRAINING_CLIENTS.add(entry);
        long timeout = NumberBaseOpt.castObjectToLong(
            dsDesc.getExtProp("drainTimeout"), DEFAULT_DRAIN_TIMEOUT_MS);
        boolean forceClose = BooleanBaseOpt.castObjectToBoolean(
            dsDesc.getExtProp("forceCloseOnDrainTimeout"), true);
        entry.beginDraining(timeout, forceClose, timedOut ->
            logger.warn("{} Redis 客户端 [{}] 版本 {} draining 超时，仍有 {} 个引用；forceClose={}",
                reason, timedOut.getServiceId(), timedOut.getVersion(),
                timedOut.getReferences(), forceClose));
        cleanupClosedDrainingClients();
    }

    @SuppressWarnings("unchecked")
    private static StatefulRedisConnection<String, String> leasedConnection(
            StatefulRedisConnection<String, String> connection, PoolEntry<RedisClient> entry) {
        AtomicBoolean released = new AtomicBoolean();
        return (StatefulRedisConnection<String, String>) Proxy.newProxyInstance(
            connection.getClass().getClassLoader(),
            new Class[]{StatefulRedisConnection.class}, (proxy, method, args) -> {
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
                if ("closeAsync".equals(method.getName()) && method.getParameterCount() == 0) {
                    if (!released.compareAndSet(false, true)) {
                        return method.invoke(connection, args);
                    }
                    try {
                        Object result = method.invoke(connection, args);
                        if (result instanceof CompletionStage<?> stage) {
                            stage.whenComplete((ignored, error) -> entry.release());
                        } else {
                            entry.release();
                        }
                        return result;
                    } catch (InvocationTargetException exception) {
                        entry.release();
                        throw exception.getCause();
                    } catch (RuntimeException exception) {
                        entry.release();
                        throw exception;
                    }
                }
                if ("isOpen".equals(method.getName()) && released.get()) {
                    return false;
                }
                try {
                    return method.invoke(connection, args);
                } catch (InvocationTargetException exception) {
                    throw exception.getCause();
                }
            });
    }

    private static void cleanupClosedDrainingClients() {
        DRAINING_CLIENTS.removeIf(entry -> entry.getState() == PoolEntry.State.CLOSED
            || entry.getState() == PoolEntry.State.FORCED_CLOSED);
    }

    private static void closeClient(RedisClient client) {
        if (client != null) {
            try {
                client.shutdown();
            } catch (Exception e) {
                logger.error("关闭 Redis 客户端异常", e);
            }
        }
    }

    private static String resourceKey(DataService dsDesc) {
        Objects.requireNonNull(dsDesc, "数据资源不能为空");
        String key = dsDesc.getDatabaseCode();
        if (key == null || key.isBlank()) {
            throw new IllegalArgumentException("数据资源代码不能为空");
        }
        return key;
    }
}
