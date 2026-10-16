package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.framework.common.I18nSupport;
import org.springframework.jdbc.datasource.DataSourceUtils;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;

/** 按声明原生主键批量匹配；真实列容量、字符集与排序规则参与证明，不能以Java字符串相等替代。 */
final class ProjectImportNativeKeys {
    private ProjectImportNativeKeys() { }

    enum ReadMode { DEFAULT, RESTORE_DRAFT, RESTORE_OWNERSHIP }

    record Loaded(Map<TypedKey, List<JSONObject>> rows, Set<TypedKey> fits) { }

    static boolean fits(BaseDaoImpl<?, ?> dao, String field, String value) {
        try { return column(dao, dao.getPoClass().getDeclaredField(field).getAnnotation(Column.class).name()).fits(value); }
        catch (ReflectiveOperationException error) { throw invalid(); }
    }

    static Loaded load(BaseDaoImpl<?, ?> dao, Collection<TypedKey> requested, List<String> fields) {
        return load(dao, requested, fields, false);
    }

    static Loaded load(BaseDaoImpl<?, ?> dao, Collection<TypedKey> requested, List<String> fields, boolean currentRead) {
        return load(dao, requested, fields, currentRead, ReadMode.DEFAULT);
    }

    static Loaded load(BaseDaoImpl<?, ?> dao, Collection<TypedKey> requested, List<String> fields, boolean currentRead, ReadMode mode) {
        if (requested.isEmpty()) return new Loaded(Map.of(), Set.of());
        String table = dao.getPoClass().getAnnotation(jakarta.persistence.Table.class).name();
        String draftColumn = mode == ReadMode.RESTORE_DRAFT && "F_FLOW_DEFINE".equalsIgnoreCase(table) ? nativeColumn(dao, "flowVersion") : null;
        List<String> readFields = mode == ReadMode.RESTORE_OWNERSHIP ? new ArrayList<>(fields) : null;
        if (readFields != null) readFields.addAll(List.of("applicationId", "topUnit"));
        String projection = readFields == null ? "*" : String.join(",", readFields.stream().map(field -> nativeColumn(dao, field)).toList());
        List<String> columns = new ArrayList<>(); List<KeyColumn> metadata = new ArrayList<>();
        for (String field : fields) {
            try { String column = dao.getPoClass().getDeclaredField(field).getAnnotation(Column.class).name();
                if (!column.matches("[A-Za-z0-9_]+")) throw invalid(); columns.add(column); metadata.add(column(dao, column));
            } catch (ReflectiveOperationException error) { throw invalid(); }
        }
        List<TypedKey> keys = new ArrayList<>(); Set<TypedKey> fits = new LinkedHashSet<>();
        for (TypedKey key : requested.stream().distinct().sorted(Comparator.comparing(TypedKey::keyJson)).toList()) {
            boolean valid = key.key().keySet().equals(new HashSet<>(fields));
            for (int i = 0; i < fields.size(); i++) valid &= metadata.get(i).fits(key.key().getString(fields.get(i)));
            if (valid) { keys.add(key); fits.add(key); }
        }
        if (keys.isEmpty()) return new Loaded(Map.of(), Set.copyOf(fits));
        List<Object> parameters = new ArrayList<>(); List<String> terms = new ArrayList<>();
        for (int i = 0; i < fields.size(); i++) terms.add("cast(? as " + (metadata.get(i).collation() == null ? "varchar" : "char") + "(" + metadata.get(i).capacity() + ")) as K" + i);
        for (TypedKey key : keys) for (String field : fields) parameters.add(key.key().getString(field));
        String wanted;
        if (metadata.get(0).collation() == null) {
            List<String> types = new ArrayList<>(), names = new ArrayList<>();
            for (int i = 0; i < fields.size(); i++) { types.add("cast(? as varchar(" + metadata.get(i).capacity() + "))"); names.add("K" + i); }
            wanted = "select " + String.join(",", names) + " from (values " + String.join(",", Collections.nCopies(keys.size(), "(" + String.join(",", types) + ")")) + ") requested_values(" + String.join(",", names) + ")";
        } else wanted = String.join(" union all ", Collections.nCopies(keys.size(), "select " + String.join(",", terms)));
        List<String> group = new ArrayList<>(), joins = new ArrayList<>(), select = new ArrayList<>();
        for (int i = 0; i < fields.size(); i++) {
            group.add(metadata.get(i).expression("wanted.K" + i));
            joins.add("target." + columns.get(i) + " = " + metadata.get(i).expression("wanted.K" + i));
            select.add("wanted.K" + i); select.add("target." + columns.get(i));
        }
        if (!safe(DatabaseOptUtils.listObjectsBySql(dao, "select count(*) from (" + wanted + ") wanted group by " + String.join(",", group) + " having count(*)>1", parameters.toArray())).isEmpty()) throw invalid();
        Map<TypedKey, TypedKey> exact = new LinkedHashMap<>(); Set<TypedKey> nativeKeys = new LinkedHashSet<>();
        for (Object[] row : safe(DatabaseOptUtils.listObjectsBySql(dao, (currentRead ? "select " : "select distinct ") + String.join(",", select) + " from (" + wanted + ") wanted join " + table + " target on " + String.join(" and ", joins)
                + (draftColumn == null ? "" : " where target." + draftColumn + "=0")
                + (currentRead ? " order by " + String.join(",", columns.stream().map(column -> "target." + column).toList()) + " for update" : ""), parameters.toArray()))) {
            JSONObject asked = new JSONObject(), found = new JSONObject();
            for (int i = 0; i < fields.size(); i++) { asked.put(fields.get(i), String.valueOf(row[i * 2])); found.put(fields.get(i), String.valueOf(row[i * 2 + 1])); }
            TypedKey request = TypedKey.of(keys.get(0).kind(), asked), nativeKey = TypedKey.of(keys.get(0).kind(), found);
            if (exact.putIfAbsent(request, nativeKey) != null && !exact.get(request).equals(nativeKey)) throw invalid(); nativeKeys.add(nativeKey);
        }
        Map<TypedKey, List<JSONObject>> result = new LinkedHashMap<>();
        // Empty list means a real collation collision, so NEW must still reject it.
        exact.forEach((request, nativeKey) -> result.put(request, new ArrayList<>()));
        if (!nativeKeys.isEmpty()) {
            List<Object> nativeParameters = new ArrayList<>();
            for (TypedKey key : nativeKeys) {
                for (String field : fields) nativeParameters.add(key.key().getString(field));
            }
            String predicate = fields.size() == 1 ? columns.get(0) + " in (" + String.join(",", Collections.nCopies(nativeKeys.size(), "?")) + ")"
                    : "(" + String.join(",", columns) + ") in (" + String.join(",", Collections.nCopies(nativeKeys.size(), "(" + String.join(",", Collections.nCopies(fields.size(), "?")) + ")")) + ")";
            for (Object row : safe(dao.listObjectsBySql("select " + projection + " from " + table + " where " + predicate
                    + (draftColumn == null ? "" : " and " + draftColumn + "=0")
                    + (currentRead ? " order by " + String.join(",", columns) + " for update" : ""), nativeParameters.toArray()))) {
                JSONObject body = entity(row), key = new JSONObject();
                if (readFields != null) body.keySet().retainAll(readFields);
                for (String field : fields) key.put(field, body.get(field));
                TypedKey nativeKey = TypedKey.of(keys.get(0).kind(), key);
                if (result.containsKey(nativeKey) && nativeKey.equals(exact.get(nativeKey))) result.get(nativeKey).add(body);
            }
        }
        Map<TypedKey, List<JSONObject>> immutable = new LinkedHashMap<>(); result.forEach((key, rows) -> immutable.put(key, List.copyOf(rows)));
        return new Loaded(Map.copyOf(immutable), Set.copyOf(fits));
    }

    private static String nativeColumn(BaseDaoImpl<?, ?> dao, String field) {
        try {
            String column = dao.getPoClass().getDeclaredField(field).getAnnotation(Column.class).name();
            if (!column.matches("[A-Za-z0-9_]+")) throw invalid();
            return column;
        } catch (ReflectiveOperationException error) { throw invalid(); }
    }

    static JSONObject entity(Object row) {
        JSONObject body = new JSONObject();
        for (java.lang.reflect.Field field : row.getClass().getDeclaredFields()) if (field.getAnnotation(Column.class) != null) {
            try {
                field.setAccessible(true);
                Object value = field.get(row);
                // JDBC Timestamp is a Date with native fractional precision. Receipts use the
                // actual domain Date milliseconds, rather than parsing a formatted JDBC string.
                body.put(field.getName(), value instanceof java.util.Date date ? date.getTime() : com.alibaba.fastjson2.JSON.toJSON(value));
            }
            catch (IllegalAccessException error) { throw invalid(); }
        }
        return body;
    }

    private static KeyColumn column(BaseDaoImpl<?, ?> dao, String column) {
        Connection connection = DataSourceUtils.getConnection(dao.getDataSource());
        try {
            String table = dao.getPoClass().getAnnotation(jakarta.persistence.Table.class).name();
            String product = connection.getMetaData().getDatabaseProductName().toLowerCase(Locale.ROOT);
            if (product.contains("mysql") || product.contains("mariadb")) {
                try (PreparedStatement statement = connection.prepareStatement("select CHARACTER_MAXIMUM_LENGTH,CHARACTER_SET_NAME,COLLATION_NAME from information_schema.COLUMNS where TABLE_SCHEMA=? and lower(TABLE_NAME)=lower(?) and COLUMN_NAME=?")) {
                    statement.setString(1, connection.getCatalog()); statement.setString(2, table); statement.setString(3, column);
                    try (ResultSet rows = statement.executeQuery()) {
                        if (!rows.next()) throw invalid(); long capacity = rows.getLong(1); String charset = rows.getString(2), collation = rows.getString(3);
                        if (rows.next() || capacity < 1 || capacity > Integer.MAX_VALUE || charset == null || collation == null || !charset.matches("[A-Za-z0-9_]+") || !collation.matches("[A-Za-z0-9_]+")) throw invalid();
                        return new KeyColumn((int) capacity, charset, collation, false);
                    }
                }
            }
            int capacity = 0; boolean ignoreCase = false;
            for (String name : new LinkedHashSet<>(List.of(table, table.toUpperCase(Locale.ROOT), table.toLowerCase(Locale.ROOT)))) {
                try (ResultSet rows = connection.getMetaData().getColumns(connection.getCatalog(), connection.getSchema(), name, null)) {
                    while (rows.next()) if (table.equalsIgnoreCase(rows.getString("TABLE_NAME")) && column.equalsIgnoreCase(rows.getString("COLUMN_NAME"))) {
                        int size = rows.getInt("COLUMN_SIZE"); if (size > 0) capacity = capacity == 0 ? size : Math.min(capacity, size);
                        ignoreCase |= "VARCHAR_IGNORECASE".equalsIgnoreCase(rows.getString("TYPE_NAME"));
                    }
                }
            }
            return new KeyColumn(capacity, null, null, ignoreCase);
        } catch (SQLException error) { throw invalid(); }
        finally { DataSourceUtils.releaseConnection(connection, dao.getDataSource()); }
    }

    private record KeyColumn(int capacity, String charset, String collation, boolean ignoreCase) {
        String expression(String value) { return collation != null ? "convert(" + value + " using " + charset + ") collate " + collation : ignoreCase ? "cast(" + value + " as varchar_ignorecase(" + capacity + "))" : value; }
        boolean fits(String value) {
            if (capacity < 1 || value == null || value.codePointCount(0, value.length()) > capacity || !java.nio.charset.StandardCharsets.UTF_8.newEncoder().canEncode(value)) return false;
            if (charset == null || "utf8mb4".equalsIgnoreCase(charset)) return true;
            if ("ascii".equalsIgnoreCase(charset)) return value.codePoints().allMatch(code -> code < 128);
            if ("utf8".equalsIgnoreCase(charset) || "utf8mb3".equalsIgnoreCase(charset)) return value.codePoints().allMatch(code -> code <= 0xffff);
            try { return java.nio.charset.Charset.forName("latin1".equalsIgnoreCase(charset) ? "windows-1252" : charset).newEncoder().canEncode(value); } catch (IllegalArgumentException error) { return false; }
        }
    }
    static <T> List<T> safe(List<T> values) { return values == null ? List.of() : values; }
    private static ObjectException invalid() { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_reference.binding_invalid")); }
}
