package net.locode.platform.resource.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.resource.po.MetaTable;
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
            "columnComment", "columnLength", "scale", "primaryKey", "mandatory", "defaultValue", "accessType",
            "lazyFetch", "referenceType", "referenceData", "checkRuleId", "checkRuleParams", "autoCreateCondition",
            "autoCreateRule", "autoCreateParam", "sensitiveType");
    // columnOrder 不参与结构比对：设计侧的列顺序是展示语义，物理列序（ORDINAL_POSITION）
    // 建表后不可变更，两者的顺序差异不构成待发布变更。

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
            // 默认值按语义归一：与 TableDdlDefaults 的 DDL 差异判据保持同一规则
            // （H2 非 ASCII 回读为 U&'\XXXX' 转义字面量、MySQL 回读为不带引号裸值），
            // 否则 status() 的元数据哈希比对与 DDL 清单比对结论不一致，状态无法收敛。
            String defaultValue = item.getString("defaultValue");
            if (defaultValue != null) {
                String normalized = TableDdlDefaults.normalizeDefaultValue(defaultValue);
                if (normalized.isEmpty()) item.remove("defaultValue");
                else item.put("defaultValue", normalized);
            }
            // 字段类型按语义归一（datetime 与 timestamp 互为数据库别名），
            // 草稿与物理回读的类型比较才对称。
            String fieldType = FieldType.normalizeFieldType(column.getFieldType());
            if (fieldType == null) item.remove("fieldType"); else item.put("fieldType", fieldType);
            // 定长类型的长度与标度不参与结构对比（与 DDLUtils 的差异判据保持同一规则）：
            // 驱动报告的 COLUMN_SIZE 与设计侧缺省长度不一致，会让发布状态永远无法收敛。
            if (FieldType.precisionMatters(column.getFieldType())) {
                if (item.get("columnLength") == null) item.put("columnLength", 0);
                if (item.get("scale") == null) item.put("scale", 0);
            } else {
                item.remove("columnLength");
                item.remove("scale");
            }
            columns.add(item);
        }
        columns.sort(Comparator.comparing(x -> ((JSONObject) x).getString("columnName")));
        result.put("columns", columns);
        // 关联由独立入口发布，表草稿不拥有它们；旧草稿中的关联快照不影响表发布状态。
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

    /** JDBC 与正式元数据共同可表达的物理结构；不包含业务属性和展示顺序。 */
    public static JSONObject physical(com.centit.support.database.metadata.TableInfo table) {
        JSONObject result = new JSONObject();
        result.put("tableName", key(table.getTableName())); result.put("tableType", key(table.getTableType()));
        JSONArray columns = new JSONArray();
        if (table.getColumns() != null) for (var field : table.getColumns()) {
            JSONObject column = JSONObject.of("name", key(field.getColumnName()),
                    "type", FieldType.normalizeFieldType(field.getFieldType()),
                    "mandatory", field.isMandatory(), "primaryKey", field.isPrimaryKey(),
                    "default", TableDdlDefaults.normalizeDefaultValue(field.getDefaultValue()));
            if (FieldType.precisionMatters(field.getFieldType())) {
                column.put("length", field.getMaxLength() == null ? 0 : field.getMaxLength());
                column.put("scale", field.getScale() == null ? 0 : field.getScale());
            }
            columns.add(column);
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

    public static TableStruct restore(MetaTable table, JSONObject supplement, TableStruct original) {
        if (table == null || supplement == null) throw new IllegalArgumentException("physical_missing");
        TableStruct result = new TableStruct();
        // Deep-copy metadata: copyMetaTable must never change objects retained in runtime caches.
        result.copyMetaTable(snapshot(table).toJavaObject(MetaTable.class));
        if (original != null) { result.setTableId(original.getTableId()); result.setSourceId(original.getSourceId()); }
        JSONObject extra = JSON.parseObject(supplement.toJSONString());
        result.getMetadataJson().put("indexes", extra.getJSONArray("indexes"));
        result.getMetadataJson().put("viewSql", extra.getString("viewSql"));
        result.setViewSql(extra.getString("viewSql"));
        result.setPublishStatus("S");
        result.normalizeIdentifiersToUppercase();
        return result;
    }
}
