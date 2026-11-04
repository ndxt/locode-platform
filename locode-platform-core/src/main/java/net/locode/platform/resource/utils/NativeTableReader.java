package net.locode.platform.resource.utils;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.metadata.JdbcTableVerification;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.apache.commons.lang3.StringUtils;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.Locale;

/**
 * locode 侧严格 JDBC 表证据入口：解析 DataService 的 schema 语义后委托
 * {@link JdbcTableVerification}；物理证据的读取与判定规则全部在基础库。
 */
public final class NativeTableReader {
    private NativeTableReader() {
    }

    public static JSONObject read(DataService resource, String tableName) throws SQLException {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(resource)) {
            String schema = resource.getExtProps() == null ? null : resource.getExtProps().getString("schema");
            if (StringUtils.isBlank(schema) && StringUtils.containsIgnoreCase(resource.getDatabaseUrl(), "oracle"))
                schema = resource.getUsername().toUpperCase(Locale.ROOT);
            if (StringUtils.isBlank(schema)) schema = connection.getSchema();
            JSONObject result = JdbcTableVerification.read(connection, schema, tableName);
            if (!connection.getAutoCommit()) connection.commit();
            return result;
        }
    }
}
