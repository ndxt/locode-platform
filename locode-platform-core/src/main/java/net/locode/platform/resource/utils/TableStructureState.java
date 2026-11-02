package net.locode.platform.resource.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.framework.common.I18nSupport;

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

    public static String viewSql(String sql) { return sql == null ? "" : sql.trim().replaceFirst(";\\s*$", ""); }

    /** 方言 DDL 与 JDBC 标准类型名归一到相同字段类型，供发布投影与物理回读共用。 */
    public static String databaseFieldType(String columnType, DBType dbType) {
        if (columnType == null) return null;
        String type = key(columnType).replaceFirst("\\(.*\\)", "").trim();
        if (dbType == DBType.PostgreSql) type = switch (type) {
            case "INT2" -> "SMALLINT";
            case "INT4" -> "INTEGER";
            case "INT8" -> "BIGINT";
            case "FLOAT4" -> "REAL";
            case "FLOAT8" -> "DOUBLE PRECISION";
            case "BOOL" -> "BOOLEAN";
            case "BPCHAR" -> "CHAR";
            default -> type;
        };
        if (type.startsWith("BIGINT ")) type = "BIGINT";
        if (dbType == DBType.H2 && "FLOAT".equals(type)) return FieldType.DOUBLE;
        if (Set.of("CHARACTER LARGE OBJECT", "LONGTEXT", "MEDIUMTEXT", "TINYTEXT", "NCLOB").contains(type)) return FieldType.TEXT;
        if (Set.of("BINARY LARGE OBJECT", "BINARY VARYING", "BINARY").contains(type)) return FieldType.BYTE_ARRAY;
        return FieldType.normalizeFieldType(type);
    }

    private static String physicalFieldType(TableField column, DBType dbType) {
        return FieldType.IDENTITY.equals(column.getFieldType()) ? FieldType.IDENTITY
                : databaseFieldType(column.getColumnType(), dbType);
    }

    /** DDL 只比较物理定义；正式 metadata 的 fieldType 仍是用户选择的通用类型。 */
    public static MetaTable ddlProjection(MetaTable source, DBType dbType) {
        if (source == null) return null;
        MetaTable projected = snapshot(source).toJavaObject(MetaTable.class);
        for (var column : projected.getColumns()) {
            column.setFieldType(physicalFieldType(column, dbType));
            boolean unbounded = postgresUnboundedNumber(column, dbType);
            column.setColumnLength(targetLength(column, dbType));
            column.setScale(unbounded ? -127 : targetScale(column, dbType));
        }
        return projected;
    }

    // H2 DDL emits DECIMAL(p) for nonpositive source scales. Its actual scale is zero;
    // Oracle/JDBC sentinels must not survive as target precision. Other dialects retain
    // negative scales, which can carry real rounding semantics (e.g. Oracle/PostgreSQL).
    private static boolean h2Decimal(TableField column, DBType dbType) {
        return dbType == DBType.H2 && FieldType.NUMBER.equals(physicalFieldType(column, dbType));
    }

    /** Oracle JDBC NUMBER sentinel and PostgreSQL JDBC unconstrained NUMERIC readback. */
    static boolean postgresUnboundedNumber(TableField column, DBType dbType) {
        if (dbType != DBType.PostgreSql || !FieldType.NUMBER.equals(physicalFieldType(column, dbType))) return false;
        int length = column.getMaxLength() == null ? 0 : column.getMaxLength();
        int scale = column.getScale() == null ? 0 : column.getScale();
        return scale == -127 || scale == 0 && (length == 0 || length == 131089);
    }

    private static int targetLength(TableField column, DBType dbType) {
        if (postgresUnboundedNumber(column, dbType)) return 0;
        int length = column.getMaxLength() == null ? 0 : column.getMaxLength();
        return h2Decimal(column, dbType) && length <= 0 ? 24 : length;
    }

    private static int targetScale(TableField column, DBType dbType) {
        if (postgresUnboundedNumber(column, dbType)) return 0;
        int scale = column.getScale() == null ? 0 : column.getScale();
        return h2Decimal(column, dbType) && scale < 0 ? 0 : scale;
    }

    /** Attach real KEY_SEQ without interpreting display order as a primary-key change. */
    public static void applyPrimaryKeyOrder(MetaTable table, JSONArray primaryKeys, boolean preserveExplicit) {
        if (table == null || table.getColumns() == null) return;
        List<MetaColumn> columns = table.getColumns().stream().filter(MetaColumn::isPrimaryKey).toList();
        if (columns.isEmpty()) return;
        if (preserveExplicit && columns.stream().anyMatch(column -> column.getPrimaryKeyOrder() > 0)) {
            Set<Integer> specified = new HashSet<>();
            for (MetaColumn column : columns)
                if (column.getPrimaryKeyOrder() <= 0 || column.getPrimaryKeyOrder() > columns.size()
                        || !specified.add(column.getPrimaryKeyOrder())) throw primaryKeyOrderUnavailable(table);
            return;
        }
        if (primaryKeys == null) throw primaryKeyOrderUnavailable(table);
        Map<String, Integer> sequence = new HashMap<>();
        Set<Integer> positions = new HashSet<>();
        for (Object value : primaryKeys) {
            JSONObject item = (JSONObject) value;
            int order = item.getIntValue("sequence");
            String name = key(item.getString("columnName"));
            if (name.isEmpty() || order < 1 || !positions.add(order) || sequence.put(name, order) != null)
                throw primaryKeyOrderUnavailable(table);
        }
        for (int i = 1; i <= positions.size(); i++)
            if (!positions.contains(i)) throw primaryKeyOrderUnavailable(table);
        // Changed membership must still reach the DDL planner's explicit rejection.
        if (columns.size() != sequence.size() || columns.stream().anyMatch(c -> !sequence.containsKey(key(c.getColumnName())))) {
            if (!preserveExplicit) throw primaryKeyOrderUnavailable(table);
            return;
        }
        for (MetaColumn column : columns) column.setPrimaryKeyOrder(sequence.get(key(column.getColumnName())));
    }

    private static ObjectException primaryKeyOrderUnavailable(MetaTable table) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.metadata.primary_key_order_unverified", table.getTableName()));
    }

    public static boolean sameDatabaseType(TableField left, TableField right, DBType dbType) {
        String type = physicalFieldType(left, dbType);
        if (!Objects.equals(type, physicalFieldType(right, dbType))) return false;
        boolean boundedBinary = boundedBinary(left, dbType);
        if (boundedBinary != boundedBinary(right, dbType)) return false;
        return !(FieldType.precisionMatters(type) || boundedBinary) || targetLength(left, dbType) == targetLength(right, dbType)
                && targetScale(left, dbType) == targetScale(right, dbType);
    }

    private static boolean boundedBinary(TableField field, DBType dbType) {
        String type = key(field.getColumnType());
        if (type.matches(".*\\(\\s*MAX\\s*\\).*")) return false;
        if (dbType == DBType.SqlServer && Objects.equals(field.getMaxLength(), Integer.MAX_VALUE)) return false;
        return Set.of("BINARY", "VARBINARY", "BINARY VARYING")
                .contains(type.replaceFirst("\\(.*\\)", "").trim());
    }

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

    /** 编辑正文指纹：发布状态和审计字段变化不使尚未修改的正文过期。 */
    public static String draftFingerprint(TableStruct draft) {
        JSONObject value = persistentFields(draft);
        value.remove("publishStatus");
        value.remove("lastUpdator");
        value.remove("lastUpdateTime");
        return hash(value);
    }

    public static JSONObject columnSnapshot(net.locode.platform.resource.po.MetaColumn column) {
        JSONObject value = persistentFields(column);
        value.put("maxLength", column.getMaxLength());
        value.put("index", column.getColumnOrder());
        if (column.getPrimaryKeyOrder() > 0) value.put("primaryKeyOrder", column.getPrimaryKeyOrder());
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

    public static JSONObject canonical(MetaTable table, JSONObject supplement, DBType dbType, boolean physicalDefaults) {
        JSONObject json = persistentFields(table);
        JSONObject result = fields(json, TABLE_FIELDS);
        result.put("tableName", key(table.getTableName()));
        JSONArray columns = new JSONArray();
        if (table.getColumns() != null) for (var column : table.getColumns()) {
            JSONObject item = fields(persistentFields(column), COLUMN_FIELDS);
            item.put("columnName", key(column.getColumnName()));
            // 与 DDL 使用同一默认值语义；字符字面量不能与同名表达式或无默认值判等。
            String defaultValue = column.getDefaultValue();
            if (defaultValue != null) {
                String normalized = TableDdlDefaults.normalizeDefaultValue(defaultValue,
                        databaseFieldType(column.getColumnType(), dbType), dbType, physicalDefaults);
                if (normalized.isEmpty()) item.remove("defaultValue");
                else item.put("defaultValue", normalized);
            }
            // 字段类型按语义归一（datetime 与 timestamp 互为数据库别名），
            // 草稿与物理回读的类型比较才对称。
            String fieldType = FieldType.normalizeFieldType(column.getFieldType());
            if (fieldType == null) item.remove("fieldType"); else item.put("fieldType", fieldType);
            // 定长类型的长度与标度不参与结构对比（与 DDLUtils 的差异判据保持同一规则）：
            // 驱动报告的 COLUMN_SIZE 与设计侧缺省长度不一致，会让发布状态永远无法收敛。
            if (FieldType.precisionMatters(column.getFieldType()) || boundedBinary(column, dbType)) {
                item.put("columnLength", targetLength(column, dbType));
                item.put("scale", targetScale(column, dbType));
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
        if (viewSql != null && !viewSql.isBlank()) result.put("viewSql", viewSql(viewSql));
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
    public static JSONObject physical(com.centit.support.database.metadata.TableInfo table, DBType dbType) {
        JSONObject result = new JSONObject();
        result.put("tableName", key(table.getTableName())); result.put("tableType", key(table.getTableType()));
        JSONArray columns = new JSONArray();
        if (table.getColumns() != null) for (var field : table.getColumns()) {
            String type = physicalFieldType(field, dbType);
            JSONObject column = JSONObject.of("name", key(field.getColumnName()),
                    "type", type,
                    "mandatory", field.isMandatory(), "primaryKey", field.isPrimaryKey(),
                    "default", TableDdlDefaults.normalizeDefaultValue(field.getDefaultValue(), type, dbType, true));
            if (FieldType.precisionMatters(type) || boundedBinary(field, dbType)) {
                column.put("length", targetLength(field, dbType));
                column.put("scale", targetScale(field, dbType));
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
        MetaTable restored = snapshot(table).toJavaObject(MetaTable.class);
        applyPrimaryKeyOrder(restored, supplement.getJSONArray("primaryKeys"), false);
        result.copyMetaTable(restored);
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
