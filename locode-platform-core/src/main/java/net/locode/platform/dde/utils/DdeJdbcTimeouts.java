package net.locode.platform.dde.utils;

import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;

/** 窄幅 JDBC timeout 适配，不保存请求级 ThreadLocal。 */
public final class DdeJdbcTimeouts {
    private DdeJdbcTimeouts() {
        throw new IllegalAccessError("Utility class");
    }

    public static void apply(PreparedStatement statement, DataOptContext context) throws SQLException {
        apply(statement, context, new long[0]);
    }

    public static void apply(PreparedStatement statement, DataOptContext context,
                             long... configuredTimeouts) throws SQLException {
        if (statement == null || context == null) {
            return;
        }
        context.checkExecutionAllowed();
        long timeoutMillis = context.effectiveTimeoutMillis(configuredTimeouts);
        if (timeoutMillis >= 0) {
            int seconds = (int) Math.min(Integer.MAX_VALUE, Math.max(1L, (timeoutMillis + 999L) / 1000L));
            statement.setQueryTimeout(seconds);
        }
    }

    public static NetworkTimeoutScope applyNetworkTimeout(DataService sourceInfo,
                                                           DataOptContext context,
                                                           long configuredTimeoutMillis)
        throws Exception {
        context.checkExecutionAllowed();
        long timeoutMillis = context.effectiveTimeoutMillis(configuredTimeoutMillis);
        if (timeoutMillis < 0) {
            return new NetworkTimeoutScope(null, 0, false);
        }
        Connection connection = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
        int previous;
        try {
            previous = connection.getNetworkTimeout();
        } catch (SQLException unsupported) {
            previous = 0;
        }
        int effective = (int) Math.min(Integer.MAX_VALUE, Math.max(1L, timeoutMillis));
        try {
            connection.setNetworkTimeout(Runnable::run, effective);
            return new NetworkTimeoutScope(connection, previous, true);
        } catch (SQLException unsupported) {
            return new NetworkTimeoutScope(connection, previous, false);
        }
    }

    /** 只恢复连接属性，不提交、回滚或关闭事务连接。 */
    public static final class NetworkTimeoutScope implements AutoCloseable {
        private final Connection connection;
        private final int previousTimeout;
        private final boolean changed;

        private NetworkTimeoutScope(Connection connection, int previousTimeout, boolean changed) {
            this.connection = connection;
            this.previousTimeout = previousTimeout;
            this.changed = changed;
        }

        @Override
        public void close() {
            if (!changed) {
                return;
            }
            try {
                connection.setNetworkTimeout(Runnable::run, previousTimeout);
            } catch (SQLException ignored) {
                // 资源恢复不覆盖原始节点异常。
            }
        }
    }
}
