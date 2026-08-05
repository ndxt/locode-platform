package net.locode.platform.resource.transaction;

import co.elastic.clients.elasticsearch.ElasticsearchClient;
import com.centit.search.service.ElasticsearchClientFactory;
import com.centit.support.network.HttpExecutorContext;
import io.lettuce.core.api.StatefulRedisConnection;
import net.locode.platform.resource.po.DataService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * @author zhf
 */
class SourceConnectThreadWrapper {
    private static final Logger logger = LoggerFactory.getLogger(SourceConnectThreadWrapper.class);
    private final Map<String, Object> connectPools;
    /** 事务结果未知的连接只能等待 scope 结束释放，不能再次借给业务代码。 */
    private final Map<String, SQLException> inDoubtResources;

    SourceConnectThreadWrapper() {
        this.connectPools = new ConcurrentHashMap<>(4);
        this.inDoubtResources = new ConcurrentHashMap<>(2);
    }

    boolean isEmpty() {
        return connectPools.isEmpty();
    }

    boolean hasActiveConnection(DataService description) {
        if (description == null || !DataService.TYPE_DATABASE.equals(description.getServiceType())) {
            return false;
        }
        Object resource = connectPools.get(resourceKey(description));
        if (!(resource instanceof Connection conn) || inDoubtResources.containsKey(resourceKey(description))) {
            return false;
        }
        try {
            return !conn.isClosed();
        } catch (SQLException e) {
            return false;
        }
    }

    Connection fetchConnect(DataService description, boolean createIfNull) throws SQLException {
        if (DataService.TYPE_DATABASE.equals(description.getServiceType())) {
            String key = resourceKey(description);
            SQLException inDoubt = inDoubtResources.get(key);
            if (inDoubt != null) {
                throw new SQLException("数据库事务结果未知，连接不能继续复用，resource=" + key, inDoubt);
            }
            Object resource = connectPools.get(key);
            Connection conn = resource instanceof Connection ? (Connection) resource : null;
            if (conn == null || conn.isClosed()) {
                if(createIfNull) {
                    conn = AbstractDBConnectPools.getDbcpConnect(description);
                    connectPools.put(key, conn);
                    return conn;
                }
                if (resource != null) {
                    connectPools.remove(key, resource);
                }
                return null;
            }
            return conn;
        }
        return null;
    }

    void markInDoubt(DataService description, SQLException cause) {
        if (description == null || !DataService.TYPE_DATABASE.equals(description.getServiceType())) {
            return;
        }
        inDoubtResources.put(resourceKey(description), cause == null
            ? new SQLException("数据库事务结果未知") : cause);
    }

    StatefulRedisConnection<String, String> fetchRedisClient(DataService description)  {
        if (DataService.TYPE_REDIS.equals(description.getServiceType())) {
            //noinspection unchecked
            String key = resourceKey(description);
            Object resource = connectPools.get(key);
            StatefulRedisConnection<String, String> client = resource instanceof StatefulRedisConnection
                ? (StatefulRedisConnection<String, String>) resource : null;
            if (client == null || !client.isOpen()) {
                if (resource != null) {
                    connectPools.remove(key, resource);
                }
                AbstractRedisConnectPools.closeConnect(client);
                client = AbstractRedisConnectPools.getRedisConnect(description);
                connectPools.put(key, client);
            }
            return client;
        }
        return null;
    }

    HttpExecutorContext fetchHttpContext(DataService description) throws Exception {
        if (DataService.TYPE_HTTP.equals(description.getServiceType())) {
            String key = resourceKey(description);
            Object resource = connectPools.get(key);
            HttpExecutorContext conn = resource instanceof HttpExecutorContext
                ? (HttpExecutorContext) resource : null;
            if (conn == null) {
                conn = AbstractHttpContextCreator.createHttpConnect(description);
                connectPools.put(key, conn);
            }
            return conn;
        }
        return null;
    }

    ElasticsearchClient fetchESClient(DataService description) throws Exception {
        if (DataService.TYPE_ES.equals(description.getServiceType())) {
            String key = resourceKey(description);
            Object resource = connectPools.get(key);
            ElasticsearchClient conn = resource instanceof ElasticsearchClient
                ? (ElasticsearchClient) resource : null;
            if (conn == null) {
                conn = AbstractEsClientPools.fetchElasticClient(description);
                connectPools.put(key, conn);
            }
            return conn;
        }
        return null;
    }

    void commitAllWork() throws SQLException {
        if (connectPools.isEmpty()) {
            return;
        }
        List<String> committedResources = new ArrayList<>();
        List<String> attemptedResources = new ArrayList<>();
        List<String> failedResources = new ArrayList<>();
        List<String> inDoubtResources = new ArrayList<>();
        List<SQLException> failures = new ArrayList<>();
        for (Map.Entry<String, Object> entry : connectPools.entrySet()) {
            if (entry.getValue() instanceof Connection conn) {
                attemptedResources.add(entry.getKey());
                try {
                    if (this.inDoubtResources.containsKey(entry.getKey())) {
                        inDoubtResources.add(entry.getKey());
                        failures.add(new SQLException(
                            "事务结果未知，不能再次提交，resource=" + entry.getKey(),
                            this.inDoubtResources.get(entry.getKey())));
                        continue;
                    }
                    if (!conn.isClosed()) {
                        conn.commit();
                        committedResources.add(entry.getKey());
                    } else {
                        failedResources.add(entry.getKey() + "(closed)");
                        inDoubtResources.add(entry.getKey() + "(closed)");
                        failures.add(new SQLException(
                            "提交数据库事务失败，连接已关闭，resource=" + entry.getKey()));
                    }
                } catch (SQLException e) {
                    // commit 返回异常时，数据库实际是否已经提交无法确定，必须记录为 in-doubt。
                    inDoubtResources.add(entry.getKey() + "(" + e.getMessage() + ")");
                    failures.add(new SQLException(
                        "提交数据库事务失败，resource=" + entry.getKey(), e));
                }
            }
        }
        if (!failures.isEmpty()) {
            String status = committedResources.isEmpty()
                ? "COMMIT_FAILED" : "PARTIALLY_COMMITTED";
            TransactionOutcomeException result = new TransactionOutcomeException(
                new TransactionOutcome("commit", status, attemptedResources, committedResources,
                    List.of(), failedResources, inDoubtResources, List.of()));
            for (SQLException failure : failures) {
                result.addSuppressed(failure);
            }
            logger.error(result.getMessage(), result);
            throw result;
        }
    }

    void rollbackAllWork() throws SQLException {
        if (connectPools.isEmpty()) {
            return;
        }
        List<String> rolledBackResources = new ArrayList<>();
        List<String> attemptedResources = new ArrayList<>();
        List<String> failedResources = new ArrayList<>();
        List<SQLException> failures = new ArrayList<>();
        for (Map.Entry<String, Object> entry : connectPools.entrySet()) {
            if (entry.getValue() instanceof Connection conn) {
                attemptedResources.add(entry.getKey());
                try {
                    if (this.inDoubtResources.containsKey(entry.getKey())) {
                        failedResources.add(entry.getKey() + "(in-doubt)");
                        failures.add(new SQLException(
                            "事务结果未知，不能回滚，resource=" + entry.getKey(),
                            this.inDoubtResources.get(entry.getKey())));
                        continue;
                    }
                    if (!conn.isClosed()) {
                        conn.rollback();
                        rolledBackResources.add(entry.getKey());
                    } else {
                        failedResources.add(entry.getKey() + "(closed)");
                        failures.add(new SQLException(
                            "回滚数据库事务失败，连接已关闭，resource=" + entry.getKey()));
                    }
                } catch (SQLException e) {
                    failedResources.add(entry.getKey() + "(" + e.getMessage() + ")");
                    failures.add(new SQLException(
                        "回滚数据库事务失败，resource=" + entry.getKey(), e));
                }
            }
        }
        if (!failures.isEmpty()) {
            String status = rolledBackResources.isEmpty()
                ? "ROLLBACK_FAILED" : "PARTIALLY_ROLLED_BACK";
            TransactionOutcomeException result = new TransactionOutcomeException(
                new TransactionOutcome("rollback", status, attemptedResources, List.of(),
                    rolledBackResources, failedResources, List.of(), List.of()));
            for (SQLException failure : failures) {
                result.addSuppressed(failure);
            }
            throw result;
        }
    }

    @SuppressWarnings("unchecked")
    void releaseAllConnect() {
        if (connectPools.isEmpty()) {
            return;
        }
        try {
            for (Object resource : connectPools.values()) {
                try {
                    if (resource instanceof Connection conn) {
                        AbstractDBConnectPools.closeConnect(conn);
                    } else if (resource instanceof HttpExecutorContext conn) {
                        AbstractHttpContextCreator.closeHttpConnect(conn);
                    } else if (resource instanceof StatefulRedisConnection<?, ?> rawConnection) {
                        StatefulRedisConnection<String, String> conn =
                            (StatefulRedisConnection<String, String>) rawConnection;
                        AbstractRedisConnectPools.closeConnect(conn);
                    } else if (resource instanceof ElasticsearchClient conn) {
                        //释放ESClient
                        ElasticsearchClientFactory.closeClient(conn);
                    }
                } catch (Exception e) {
                    logger.error("关闭资源连接异常", e);
                    TransactionScopeMetrics.closeFailure();
                }
            }
        } finally {
            connectPools.clear();
            inDoubtResources.clear();
        }
    }

    private static String resourceKey(DataService description) {
        if (description == null || description.getDatabaseCode() == null
                || description.getDatabaseCode().isBlank()) {
            throw new IllegalArgumentException("数据资源代码不能为空");
        }
        return description.getServiceType() + ":" + description.getDatabaseCode();
    }
}
