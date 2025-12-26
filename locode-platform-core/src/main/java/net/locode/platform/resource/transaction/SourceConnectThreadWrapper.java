package net.locode.platform.resource.transaction;

import co.elastic.clients.elasticsearch.ElasticsearchClient;
import com.centit.search.service.ElasticsearchClientFactory;
import com.centit.support.network.HttpExecutorContext;
import io.lettuce.core.api.StatefulRedisConnection;
import net.locode.platform.resource.po.ResourceInfo;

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

    ElasticsearchClient fetchESClient(ResourceInfo description) throws Exception {
        if (ResourceInfo.ES.equals(description.getResourceType())) {
            ElasticsearchClient conn = (ElasticsearchClient) connectPools.get(description);
            if (conn == null) {
                conn = AbstractEsClientPools.fetchElasticClient(description);
                connectPools.put(description, conn);
            }
            return conn;
        }
        return null;
    }

    void commitAllWork() throws SQLException {
        if (connectPools.isEmpty()) {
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
        if (connectPools.isEmpty()) {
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
        if (connectPools.isEmpty()) {
            return;
        }
        for (Map.Entry<ResourceInfo, Object> map : connectPools.entrySet()) {
            if (ResourceInfo.DATABASE.equals(map.getKey().getResourceType())) {
                Connection conn = (Connection) map.getValue();
                AbstractDBConnectPools.closeConnect(conn);
            } else if (ResourceInfo.HTTP.equals(map.getKey().getResourceType())) {
                HttpExecutorContext conn = (HttpExecutorContext) map.getValue();
                AbstractHttpContextCreator.closeHttpConnect(conn);
            } else if (ResourceInfo.REDIS.equals(map.getKey().getResourceType())) {
                StatefulRedisConnection<String, String> conn = (StatefulRedisConnection<String, String>) map.getValue();
                AbstractRedisConnectPools.closeConnect(conn);
            } else if (ResourceInfo.ES.equals(map.getKey().getResourceType())) {
                //释放ESClient
                ElasticsearchClient conn = (ElasticsearchClient) map.getValue();
                ElasticsearchClientFactory.closeClient(conn);
            }
        }
        connectPools.clear();
    }
}
