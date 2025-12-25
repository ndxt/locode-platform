package net.locode.platform.resource.transaction;

import com.centit.support.algorithm.NumberBaseOpt;
import io.lettuce.core.RedisClient;
import io.lettuce.core.RedisURI;
import io.lettuce.core.api.StatefulRedisConnection;
import net.locode.platform.resource.po.ResourceInfo;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;


/**
 * @author zhf
 */
public abstract class AbstractRedisConnectPools {
    private static final Logger logger = LoggerFactory.getLogger(AbstractRedisConnectPools.class);
    private static final
    Map<ResourceInfo, RedisClient> REDIS_CLIENT_POOLS = new ConcurrentHashMap<>();

    private AbstractRedisConnectPools() {
        throw new IllegalAccessError("Utility class");
    }

    private static RedisClient createRedisClient(ResourceInfo dsDesc)  {
        int databaseNumber = NumberBaseOpt.castObjectToInteger(dsDesc.getExtProp("database"), 0);
        RedisURI uri = RedisURI.builder().withHost(dsDesc.getDatabaseUrl())
                .withDatabase(databaseNumber)
            .withAuthentication(dsDesc.getUsername(), dsDesc.getClearPassword()).build();
        return RedisClient.create(uri);
    }

    static synchronized StatefulRedisConnection<String, String> getRedisConnect(ResourceInfo dsDesc) {
        RedisClient redisClient = REDIS_CLIENT_POOLS.get(dsDesc);
        if (redisClient == null) {
            redisClient = createRedisClient(dsDesc);
            REDIS_CLIENT_POOLS.put(dsDesc, redisClient);
        }
        StatefulRedisConnection<String, String> connection = redisClient.connect();

        return connection;
    }

    static void closeConnect(StatefulRedisConnection<String, String> connection) {
        if(connection!=null){
            connection.close();
        }
    }
}
