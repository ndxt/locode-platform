package net.locode.platform.resource.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.DBType;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.MetaTableBaseline;
import net.locode.platform.resource.po.TableStruct;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

/** One canonical comparison for reverse engineering, revert and publish. */
public final class TableStructureState {
    private TableStructureState() { }
    private static final List<String> TABLE_FIELDS = List.of("tableName", "tableType", "tableLabelName",
            "tableComment", "accessType", "fulltextSearch", "writeOptLog", "objectTitle",
            "deleteTagField", "checkVersionField");
    private static final List<String> COLUMN_FIELDS = List.of("columnName", "fieldType", "fieldLabelName",
            "columnComment", "columnLength", "columnOrder", "scale", "primaryKey", "mandatory", "defaultValue", "accessType",
            "lazyFetch", "referenceType", "referenceData", "checkRuleId", "checkRuleParams", "autoCreateCondition",
            "autoCreateRule", "autoCreateParam", "sensitiveType");

    public static String key(String name) { return name == null ? "" : name.trim().toUpperCase(Locale.ROOT); }

    public static String hash(Object object) {
        try {
            byte[] bytes = JSON.toJSONString(sorted(JSON.toJSON(object))).getBytes(StandardCharsets.UTF_8);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (java.security.NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); }
    }

    private static Object sorted(Object object) {
        if (object instanceof Map<?, ?> map) {
            Map<String, Object> result = new TreeMap<>();
            map.forEach((k, v) -> result.put(String.valueOf(k), sorted(v)));
            return result;
        }
        if (object instanceof Collection<?> list) return list.stream().map(TableStructureState::sorted).toList();
        return object;
    }

    private static JSONObject fields(JSONObject input, List<String> names) {
        JSONObject out = new JSONObject();
        for (String name : names) {
            Object value = input.get(name);
            if (value instanceof String text && text.isBlank()) value = null;
            if (value != null) out.put(name, value);
        }
        return out;
    }

    private static JSONObject persistentFields(Object bean) {
        JSONObject value = new JSONObject();
        for (var field : bean.getClass().getDeclaredFields()) {
            if (!field.isAnnotationPresent(jakarta.persistence.Column.class)) continue;
            try { field.setAccessible(true); value.put(field.getName(), field.get(bean)); }
            catch (IllegalAccessException e) { throw new IllegalStateException(e); }
        }
        return value;
    }

    public static JSONObject columnSnapshot(net.locode.platform.resource.po.MetaColumn column) {
        JSONObject value = persistentFields(column);
        value.put("maxLength", column.getMaxLength());
        value.put("index", column.getColumnOrder());
        return value;
    }

    public static JSONObject snapshot(MetaTable table) {
        if (table == null) return null;
        JSONObject value = persistentFields(table);
        // MetaTable.getColumns is excluded from its public JSON; internal state must include it explicitly.
        JSONArray columns = new JSONArray();
        if (table.getColumns() != null) for (var column : table.getColumns()) columns.add(columnSnapshot(column));
        value.put("columns", columns);
        JSONArray relations = new JSONArray();
        if (table.getRelations() != null) for (var relation : table.getRelations()) relations.add(persistentFields(relation));
        value.put("relations", relations);
        return value;
    }

    public static JSONObject canonical(MetaTable table, JSONObject supplement) {
        JSONObject json = persistentFields(table);
        JSONObject result = fields(json, TABLE_FIELDS);
        result.put("tableName", key(table.getTableName()));
        JSONArray columns = new JSONArray();
        if (table.getColumns() != null) for (var column : table.getColumns()) {
            JSONObject item = fields(persistentFields(column), COLUMN_FIELDS);
            item.put("columnName", key(column.getColumnName()));
            if (item.get("columnLength") == null) item.put("columnLength", 0);
            if (item.get("scale") == null) item.put("scale", 0);
            columns.add(item);
        }
        columns.sort(Comparator.comparing(x -> ((JSONObject) x).getString("columnName")));
        result.put("columns", columns);
        JSONArray relations = new JSONArray();
        if (table.getRelations() != null) for (var relation : table.getRelations()) {
            relations.add(fields(persistentFields(relation), List.of("relationName", "childTableId", "relationDetail", "relationComment", "relationType")));
        }
        relations.sort(Comparator.comparing(TableStructureState::hash));
        result.put("relations", relations);
        JSONArray indexes = new JSONArray();
        JSONArray source = supplement == null ? null : supplement.getJSONArray("indexes");
        if (source != null) for (Object value : source) {
            JSONObject item = canonicalIndex(value);
            indexes.add(item);
        }
        indexes.sort(Comparator.comparing(x -> ((JSONObject)x).getString("indexName")));
        result.put("indexes", indexes);
        String viewSql = supplement == null ? null : supplement.getString("viewSql");
        if (viewSql != null && !viewSql.isBlank()) result.put("viewSql", viewSql.trim().replaceFirst(";\\s*$", ""));
        return result;
    }

    public static JSONObject canonicalIndex(Object value) {
        if (value == null) return null;
        JSONObject item = JSON.parseObject(JSON.toJSONString(value));
        item.put("indexName", key(item.getString("indexName")));
        item.put("indexType", key(item.getString("indexType")));
        JSONArray fields = item.getJSONArray("indexFields");
        item.put("indexFields", fields == null ? List.of() : fields.stream().map(x -> key(String.valueOf(x))).toList());
        if (item.getString("indexComment") == null || item.getString("indexComment").isBlank()) item.remove("indexComment");
        return item;
    }

    public static JSONObject physical(com.centit.support.database.metadata.TableInfo table) {
        JSONObject result = new JSONObject();
        result.put("tableName", key(table.getTableName())); result.put("tableType", table.getTableType());
        JSONArray columns = new JSONArray();
        if (table.getColumns() != null) for (var field : table.getColumns()) {
            columns.add(JSONObject.of("name", key(field.getColumnName()), "type", field.getFieldType(),
                    "length", field.getMaxLength(), "scale", field.getScale(), "mandatory", field.isMandatory(),
                    "primaryKey", field.isPrimaryKey(), "default", field.getDefaultValue()));
        }
        columns.sort(Comparator.comparing(x -> ((JSONObject)x).getString("name")));
        result.put("columns", columns);
        return result;
    }

    public static JSONObject draftSupplement(TableStruct draft) {
        JSONObject supplement = draft.getMetadataJson() == null ? new JSONObject() : JSON.parseObject(draft.getMetadataJson().toJSONString());
        if (draft.getViewSql() != null && !draft.getViewSql().isBlank()) supplement.put("viewSql", draft.getViewSql());
        return supplement;
    }

    public static boolean complete(MetaTable table, MetaTableBaseline baseline) {
        return baseline != null && Objects.equals(table.getTableId(), baseline.getTableId())
                && Objects.equals(table.getServiceId(), baseline.getServiceId())
                && key(table.getTableName()).equals(key(baseline.getTableName()))
                && baseline.getBaselineJson() != null && baseline.getBaselineJson().getIntValue("version") == 1
                && baseline.getBaselineJson().containsKey("indexes")
                && Objects.equals(hash(baseline.getBaselineJson()), baseline.getBaselineHash())
                && (!"V".equals(table.getTableType()) || !key(baseline.getBaselineJson().getString("viewSql")).isEmpty());
    }

    public static String status(TableStruct draft, MetaTable table, MetaTableBaseline baseline, DBType type) {
        if (table == null) return "N";
        if (!complete(table, baseline)) return "W";
        return hash(canonical(draft.toTableInfo(type), draftSupplement(draft)))
                .equals(hash(canonical(table, baseline.getBaselineJson()))) ? "S" : "W";
    }

    public static TableStruct restore(MetaTable table, MetaTableBaseline baseline, TableStruct original) {
        if (!complete(table, baseline)) throw new IllegalArgumentException("baseline_missing");
        TableStruct result = new TableStruct();
        // Deep-copy metadata: copyMetaTable must never change objects retained in runtime caches.
        result.copyMetaTable(snapshot(table).toJavaObject(MetaTable.class));
        if (original != null) { result.setTableId(original.getTableId()); result.setSourceId(original.getSourceId()); }
        JSONObject extra = JSON.parseObject(baseline.getBaselineJson().toJSONString());
        result.getMetadataJson().put("indexes", extra.getJSONArray("indexes"));
        result.getMetadataJson().put("viewSql", extra.getString("viewSql"));
        result.setViewSql(extra.getString("viewSql"));
        result.setPublishStatus("S");
        return result;
    }
}
