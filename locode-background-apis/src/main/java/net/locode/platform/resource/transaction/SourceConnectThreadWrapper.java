package net.locode.platform.resource.transaction;

import com.centit.support.network.HttpExecutorContext;
import io.lettuce.core.api.StatefulRedisConnection;
import net.locode.platform.resource.po.ResourceInfo;
import org.elasticsearch.client.RestHighLevelClient;

import java.io.Serializable;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * @author zhf
 */
class SourceConnectThreadWrapper implements Serializable {
    private final Map<ResourceInfo, Object> connectPools;

    SourceConnectThreadWrapper() {
        this.connectPools = new ConcurrentHashMap<>(4);
    }

    Connection fetchConnect(ResourceInfo description) throws SQLException {
        if (ResourceInfo.DATABASE.equals(description.getResourceType())) {
            Connection conn = (Connection) connectPools.get(description);
            if (conn == null || conn.isClosed()) {
                conn = AbstractDBConnectPools.getDbcpConnect(description);
                connectPools.put(description, conn);
            }
            return conn;
        }
        return null;
    }

    StatefulRedisConnection<String, String> fetchRedisClient(ResourceInfo description)  {
        if (ResourceInfo.REDIS.equals(description.getResourceType())) {
            //noinspection unchecked
            StatefulRedisConnection<String, String> client =
                (StatefulRedisConnection<String, String>) connectPools.get(description);
            if (client == null) {
                client = AbstractRedisConnectPools.getRedisConnect(description);
                connectPools.put(description, client);
            }
            return client;
        }
        return null;
    }

    HttpExecutorContext fetchHttpContext(ResourceInfo description) throws Exception {
        if (ResourceInfo.HTTP.equals(description.getResourceType())) {
            HttpExecutorContext conn = (HttpExecutorContext) connectPools.get(description);
            if (conn == null) {
                conn = AbstractHttpContextCreator.createHttpConnect(description);
                connectPools.put(description, conn);
            }
            return conn;
        }
        return null;
    }

    RestHighLevelClient fetchESClient(ResourceInfo description) throws Exception {
        if (ResourceInfo.ES.equals(description.getResourceType())) {
            RestHighLevelClient conn = (RestHighLevelClient) connectPools.get(description);
            if (conn == null) {
                conn = AbstractEsClientPools.fetchESClient(description);
                connectPools.put(description, conn);
            }
            return conn;
        }
        return null;
    }

    void commitAllWork() throws SQLException {
        if (connectPools.size() == 0) {
            return;
        }
        for (Map.Entry<ResourceInfo, Object> map : connectPools.entrySet()) {
            if (ResourceInfo.DATABASE.equals(map.getKey().getResourceType())) {
                Connection conn = (Connection) map.getValue();
                if(!conn.isClosed())
                    conn.commit();
            }
        }
    }

    void rollbackAllWork() throws SQLException {
        if (connectPools.size() == 0) {
            return;
        }
        for (Map.Entry<ResourceInfo, Object> map : connectPools.entrySet()) {
            if (ResourceInfo.DATABASE.equals(map.getKey().getResourceType())) {
                Connection conn = (Connection) map.getValue();
                if(!conn.isClosed())
                    conn.rollback();
            }
        }
    }

    void releaseAllConnect() {
        if (connectPools.size() == 0) {
            return;
        }
        for (Map.Entry<ResourceInfo, Object> map : connectPools.entrySet()) {
            if (ResourceInfo.DATABASE.equals(map.getKey().getResourceType())) {
                Connection conn = (Connection) map.getValue();
                AbstractDBConnectPools.closeConnect(conn);
            } /*else if (ResourceInfo.HTTP.equals(map.getKey().getResourceType())) {
                AbstractHttpConnectPools.releaseHttp(map.getKey());
            } */ else if (ResourceInfo.REDIS.equals(map.getKey().getResourceType())) {
                StatefulRedisConnection<String, String> conn = (StatefulRedisConnection<String, String>) map.getValue();
                AbstractRedisConnectPools.closeConnect(conn);
            } else if (ResourceInfo.ES.equals(map.getKey().getResourceType())) {
                //释放ESClient
                RestHighLevelClient conn = (RestHighLevelClient) map.getValue();
                AbstractEsClientPools.returnClient(map.getKey(), conn);
            }
        }
        connectPools.clear();
    }
}
