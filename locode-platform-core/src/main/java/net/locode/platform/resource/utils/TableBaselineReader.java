package net.locode.platform.resource.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.metadata.JdbcBaselineReader;
import com.centit.support.database.metadata.JdbcTableVerification;

import java.sql.Connection;
import java.sql.SQLException;

/**
 * 基线快照编排：领域编码（T/V）与 "version":1 快照格式属于 locode；
 * 物理证据读取与方言判定在 {@link JdbcBaselineReader}。
 */
public final class TableBaselineReader {
    private TableBaselineReader() {
    }

    public static JSONObject read(Connection connection, String schema, String table, String tableType) throws SQLException {
        JSONObject identity = JdbcTableVerification.resolveIdentity(connection, schema, table);
        if (identity == null) throw new SQLException("Native table identity was not found");
        table = identity.getString("tableName");
        schema = identity.getString("schema");
        String catalog = identity.getString("catalog");
        if (schema == null || schema.isBlank()) schema = connection.getSchema();
        JSONObject result = new JSONObject();
        result.put("version", 1); result.put("catalog", catalog); result.put("schema", schema);
        result.put("tableType", tableType);
        JSONArray primaryKeys = "V".equals(tableType) ? new JSONArray()
                : JdbcBaselineReader.primaryKeys(connection, catalog, schema, table);
        result.put("primaryKeys", primaryKeys);
        result.put("indexes", "V".equals(tableType) ? new JSONArray()
                : JdbcBaselineReader.indexes(connection, catalog, schema, table, primaryKeys));
        result.put("viewSql", "V".equals(tableType)
                ? JdbcBaselineReader.viewSql(connection, catalog, schema, table) : null);
        return result;
    }

    /** Table presence and kind for a single table: "T", "V", or null when absent. */
    public static String tableType(Connection connection, String schema, String table) throws SQLException {
        JSONObject identity = JdbcTableVerification.resolveIdentity(connection, schema, table);
        return identity == null ? null : tableType(identity.getString("tableType"));
    }

    /** 领域编码 T/V；JDBC 标准词归一（TABLE/VIEW）在 {@link JdbcBaselineReader}。 */
    public static String tableType(String nativeType) {
        return "VIEW".equals(JdbcBaselineReader.tableType(nativeType)) ? "V" : "T";
    }
}
