package net.locode.platform.resource.transaction;

import com.centit.support.algorithm.NumberBaseOpt;
import io.lettuce.core.RedisClient;
import io.lettuce.core.RedisURI;
import io.lettuce.core.api.StatefulRedisConnection;
import net.locode.platform.resource.po.DataService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;


/**
 * @author zhf
 */
public abstract class AbstractRedisConnectPools {
    private static final Logger logger = LoggerFactory.getLogger(AbstractRedisConnectPools.class);
    private static final
    Map<String, RedisClient> REDIS_CLIENT_POOLS = new ConcurrentHashMap<>();

    private AbstractRedisConnectPools() {
        throw new IllegalAccessError("Utility class");
    }

    private static RedisClient createRedisClient(DataService dsDesc)  {
        int databaseNumber = NumberBaseOpt.castObjectToInteger(dsDesc.getExtProp("database"), 0);
        RedisURI uri = RedisURI.builder().withHost(dsDesc.getDatabaseUrl())
                .withDatabase(databaseNumber)
            .withAuthentication(dsDesc.getUsername(), dsDesc.getClearPassword()).build();
        return RedisClient.create(uri);
    }

    static StatefulRedisConnection<String, String> getRedisConnect(DataService dsDesc) {
        String key = resourceKey(dsDesc);
        RedisClient redisClient = REDIS_CLIENT_POOLS.computeIfAbsent(key,
            ignored -> createRedisClient(dsDesc));
        try {
            return redisClient.connect();
        } catch (RuntimeException e) {
            // connect 失败时不能把不可用 client 留在全局缓存中。
            if (REDIS_CLIENT_POOLS.remove(key, redisClient)) {
                closeClient(redisClient);
            }
            throw e;
        }
    }

    static void closeConnect(StatefulRedisConnection<String, String> connection) {
        if(connection!=null){
            connection.close();
        }
    }

    public static synchronized void refreshRedisClient(DataService dsDesc) {
        String key = resourceKey(dsDesc);
        if (!REDIS_CLIENT_POOLS.containsKey(key)) {
            return;
        }
        RedisClient newClient = createRedisClient(dsDesc);
        RedisClient oldClient = REDIS_CLIENT_POOLS.put(key, newClient);
        closeClient(oldClient);
    }

    public static synchronized void delRedisClient(DataService dsDesc) {
        closeClient(REDIS_CLIENT_POOLS.remove(resourceKey(dsDesc)));
    }

    public static synchronized void closeAllRedisClients() {
        for (RedisClient client : REDIS_CLIENT_POOLS.values()) {
            closeClient(client);
        }
        REDIS_CLIENT_POOLS.clear();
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
