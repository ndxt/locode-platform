package net.locode.platform.migration.service;

import com.alibaba.fastjson2.JSONObject;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import javax.sql.DataSource;
import java.util.*;
import java.util.regex.Pattern;

/** Executes reviewed API SQL through the platform transaction, with a deliberately narrow DML grammar. */
@Component
public class MigrationPlatformSql {
    private final MigrationSqlRegistry definitions;
    private final NamedParameterJdbcTemplate jdbc;
    public MigrationPlatformSql(MigrationSqlRegistry definitions, DataSource source) { this.definitions = definitions; jdbc = new NamedParameterJdbcTemplate(source); }
    public List<JSONObject> query(String object) {
        String sql = MigrationSqlRegistry.query(definitions.load(), "target_" + object);
        return jdbc.query(sql, Map.of("tenant", MigrationPolicy.TENANT, "application", MigrationPolicy.APPLICATION), (rs, index) -> {
            JSONObject row = new JSONObject(); var metadata = rs.getMetaData();
            for (int i = 1; i <= metadata.getColumnCount(); i++) { row.put(metadata.getColumnLabel(i), rs.getObject(i)); }
            return row;
        });
    }
    public void write(String object, Class<?> entity, JSONObject values, boolean insert, Collection<String> changes) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) { throw MigrationPolicy.error("transaction_required"); }
        Map<String, String> columns = new LinkedHashMap<>(); List<String> keys = new ArrayList<>();
        for (var field : entity.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) { continue; }
            if (insert && !values.containsKey(field.getName())) { values.put(field.getName(), null); }
            columns.put(field.getName(), column.name().toUpperCase(Locale.ROOT)); if (field.isAnnotationPresent(Id.class)) { keys.add(field.getName()); }
        }
        if (columns.containsKey("topUnit")) { keys.add("topUnit"); }
        if ("ROLE".equals(object)) { keys.add("applicationId"); }
        String table = entity.getAnnotation(Table.class).name().toUpperCase(Locale.ROOT);
        var definition = definitions.load();
        for (String field : insert ? List.of("") : changes) {
            String nodeId = insert ? "insert_" + object : "update_" + object + "_" + field;
            JSONObject node = definition.nodes().get(nodeId); String sql = node == null ? null : node.getString("runSql");
            validateMutation(sql, table, columns, keys, values, insert, field);
            int changed = jdbc.update(sql, values);
            if (changed != 1) { throw MigrationPolicy.error("stale"); }
        }
    }
    static void validateMutation(String sql, String table, Map<String, String> columns, List<String> keys, JSONObject values, boolean insert, String field) {
        if (sql == null || sql.length() > 20000 || sql.matches("(?s).*(;|--|/\\*|\\*/).*")) { throw MigrationPolicy.error("invalid_script"); }
        if (!insert) {
            if (!columns.containsKey(field) || keys.contains(field) || Set.of("userPin", "userType", "roleType", "creator").contains(field)) { throw MigrationPolicy.error("invalid_script"); }
            String expected = "update " + table + " set " + columns.get(field) + "=:" + field + " where " + String.join(" and ", keys.stream().map(k -> columns.get(k) + "=:" + k).toList());
            if (!compact(sql).equals(compact(expected))) { throw MigrationPolicy.error("invalid_script"); }
        } else {
            var match = Pattern.compile("(?is)^\\s*insert\\s+into\\s+" + Pattern.quote(table) + "\\s*\\(([^)]+)\\)\\s*values\\s*\\(([^)]+)\\)\\s*$").matcher(sql);
            if (!match.matches()) { throw MigrationPolicy.error("invalid_script"); }
            String[] names = match.group(1).split(","), params = match.group(2).split(","); Set<String> inserted = new HashSet<>();
            if (names.length != params.length) { throw MigrationPolicy.error("invalid_script"); }
            for (int i = 0; i < names.length; i++) {
                String param = params[i].trim(); if (!param.matches(":[a-zA-Z][a-zA-Z0-9]*")) { throw MigrationPolicy.error("invalid_script"); }
                String key = param.substring(1);
                if (!names[i].trim().equalsIgnoreCase(columns.get(key)) || !values.containsKey(key) || !inserted.add(key)) { throw MigrationPolicy.error("invalid_script"); }
            }
            if (!inserted.containsAll(keys)) { throw MigrationPolicy.error("invalid_script"); }
        }
    }
    private static String compact(String value) { return value.replaceAll("\\s+", "").toLowerCase(Locale.ROOT); }
}
