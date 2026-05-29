package net.locode.platform.resource.transaction;

import co.elastic.clients.elasticsearch.ElasticsearchClient;
import com.centit.search.service.ElasticsearchClientFactory;
import com.centit.support.network.HttpExecutorContext;
import io.lettuce.core.api.StatefulRedisConnection;
import net.locode.platform.resource.po.DataService;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * @author zhf
 */
class SourceConnectThreadWrapper {
    private final Map<DataService, Object> connectPools;

    SourceConnectThreadWrapper() {
        this.connectPools = new ConcurrentHashMap<>(4);
    }

    Connection fetchConnect(DataService description, boolean createIfNull) throws SQLException {
        if (DataService.TYPE_DATABASE.equals(description.getServiceType())) {
            Connection conn = (Connection) connectPools.get(description);
            if (conn == null || conn.isClosed()) {
                if(createIfNull) {
                    conn = AbstractDBConnectPools.getDbcpConnect(description);
                    connectPools.put(description, conn);
                    return conn;
                }
                return null;
            }
            return conn;
        }
        return null;
    }

    StatefulRedisConnection<String, String> fetchRedisClient(DataService description)  {
        if (DataService.TYPE_REDIS.equals(description.getServiceType())) {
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

    HttpExecutorContext fetchHttpContext(DataService description) throws Exception {
        if (DataService.TYPE_HTTP.equals(description.getServiceType())) {
            HttpExecutorContext conn = (HttpExecutorContext) connectPools.get(description);
            if (conn == null) {
                conn = AbstractHttpContextCreator.createHttpConnect(description);
                connectPools.put(description, conn);
            }
            return conn;
        }
        return null;
    }

    ElasticsearchClient fetchESClient(DataService description) throws Exception {
        if (DataService.TYPE_ES.equals(description.getServiceType())) {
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
        for (Map.Entry<DataService, Object> map : connectPools.entrySet()) {
            if (DataService.TYPE_DATABASE.equals(map.getKey().getServiceType())) {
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
        for (Map.Entry<DataService, Object> map : connectPools.entrySet()) {
            if (DataService.TYPE_DATABASE.equals(map.getKey().getServiceType())) {
                Connection conn = (Connection) map.getValue();
                if(!conn.isClosed())
                    conn.rollback();
            }
        }
    }

    @SuppressWarnings("unchecked")
    void releaseAllConnect() {
        if (connectPools.isEmpty()) {
            return;
        }
        for (Map.Entry<DataService, Object> map : connectPools.entrySet()) {
            if (DataService.TYPE_DATABASE.equals(map.getKey().getServiceType())) {
                Connection conn = (Connection) map.getValue();
                AbstractDBConnectPools.closeConnect(conn);
            } else if (DataService.TYPE_HTTP.equals(map.getKey().getServiceType())) {
                HttpExecutorContext conn = (HttpExecutorContext) map.getValue();
                AbstractHttpContextCreator.closeHttpConnect(conn);
            } else if (DataService.TYPE_REDIS.equals(map.getKey().getServiceType())) {
                StatefulRedisConnection<String, String> conn = (StatefulRedisConnection<String, String>) map.getValue();
                AbstractRedisConnectPools.closeConnect(conn);
            } else if (DataService.TYPE_ES.equals(map.getKey().getServiceType())) {
                //释放ESClient
                ElasticsearchClient conn = (ElasticsearchClient) map.getValue();
                ElasticsearchClientFactory.closeClient(conn);
            }
        }
        connectPools.clear();
    }
}
