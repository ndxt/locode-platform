package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.framework.common.I18nSupport;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** Pure native-source projection. It never reads or writes shared tables. */
public final class TableDesignSourceProjection {
    private static final Set<String> DECIMAL_TYPES = Set.of("DECIMAL", "NUMERIC", "NUMBER");
    private TableDesignSourceProjection() { }

    public static JSONArray columns(JSONArray nativeColumns, String layer, JSONArray previousColumns) {
        if (nativeColumns == null) throw invalid();
        Map<String, JSONObject> previous = new HashMap<>();
        if (previousColumns != null) for (Object value : previousColumns) {
            JSONObject column = object(value);
            previous.put(text(column.get("name")).toUpperCase(Locale.ROOT), column);
        }
        JSONArray projected = new JSONArray();
        Set<String> names = new HashSet<>();
        for (Object value : nativeColumns) {
            JSONObject raw = object(value);
            String name = text(raw.get("columnName"));
            String key = name.toUpperCase(Locale.ROOT);
            if (!names.add(key)) throw invalid();
            JSONObject old = previous.get(key);
            JSONObject column = old == null ? new JSONObject() : new JSONObject(old);
            // Existing case-insensitive identifiers remain stable; source identity is checked separately.
            if (old == null) column.put("name", name);
            String type = "draft".equals(layer) ? text(raw.get("fieldType")) : displayType(raw);
            // Keep equivalent case and the decimal aliases already used by ER comparison.
            // Do not collapse distinct SQL widths or logical types through a broad Java type mapping.
            Object previousType = column.get("type");
            if (!(previousType instanceof String oldType && (oldType.equalsIgnoreCase(type)
                    || DECIMAL_TYPES.contains(oldType.toUpperCase(Locale.ROOT))
                    && DECIMAL_TYPES.contains(type.toUpperCase(Locale.ROOT))))) column.put("type", type);
            value(column, raw, "label", "fieldLabelName", true);
            value(column, raw, "comment", "columnComment", true);
            if (old == null || column.containsKey("fieldType")) value(column, raw, "fieldType", "fieldType", true);
            value(column, raw, "propertyName", "propertyName", true);
            value(column, raw, "defaultValue", "defaultValue", false);
            String lengthField = "draft".equals(layer) || raw.containsKey("maxLength") ? "maxLength" : "columnLength";
            if ("metadata".equals(layer) && DECIMAL_TYPES.contains(type)
                    && raw.get(lengthField) instanceof Number length && length.doubleValue() == 0) column.remove("length");
            else value(column, raw, "length", lengthField, false);
            value(column, raw, "scale", "scale", false);
            flag(column, raw, "isPrimaryKey", "primaryKey");
            flag(column, raw, "notNull", "mandatory");
            flag(column, raw, "isForeignKey", "foreignKey");
            flag(column, raw, "autoIncrement", "autoIncrement");
            // TableStruct.toTableInfo and MetaColumn derive these constraints from the logical type.
            if ("draft".equals(layer) && FieldType.IDENTITY.equalsIgnoreCase(type)) {
                column.put("notNull", true);
                column.put("autoIncrement", true);
            }
            for (String field : List.of("autoCreateRule", "autoCreateCondition", "autoCreateParam", "referenceData"))
                if (old == null || column.containsKey(field)) value(column, raw, field, field, true);
            String referenceType = referenceType(raw);
            if (column.containsKey("referenceType") || old == null && raw.containsKey("referenceType"))
                column.put("referenceType", referenceType);
            if (column.containsKey("reference") || old == null && "metadata".equals(layer))
                column.put("reference", reference(raw, referenceType));
            if (old == null || column.containsKey("raw")) {
                JSONObject nativeRaw = JSON.parseObject(raw.toJSONString());
                // The public wire representation may omit nulls. Preserve equivalent explicit nulls.
                if (column.get("raw") instanceof JSONObject oldRaw) for (String field : oldRaw.keySet())
                    if (oldRaw.get(field) == null && raw.containsKey(field) && raw.get(field) == null) nativeRaw.put(field, null);
                column.put("raw", nativeRaw);
            }
            projected.add(column);
        }
        return projected;
    }

    private static void value(JSONObject target, JSONObject source, String to, String from, boolean omitBlank) {
        Object expected = source.get(from);
        if (omitBlank && expected instanceof String text) expected = text.isBlank() ? null : text.trim();
        if (expected == null) target.remove(to);
        else if (!(expected instanceof Number left && target.get(to) instanceof Number right
                && new BigDecimal(left.toString()).compareTo(new BigDecimal(right.toString())) == 0)) target.put(to, expected);
    }

    private static void flag(JSONObject target, JSONObject source, String to, String from) {
        Object value = source.get(from);
        Boolean flag = BooleanBaseOpt.castObjectToBoolean(value);
        if (value != null && flag == null) throw invalid();
        if (Boolean.TRUE.equals(flag)) target.put(to, true);
        else if (!Boolean.FALSE.equals(target.get(to))) target.remove(to);
    }

    private static String displayType(JSONObject raw) {
        Object candidate = raw.get("columnType");
        if (candidate == null) candidate = raw.get("fieldType");
        String type = text(candidate).replaceFirst("\\(.*\\)$", "").trim().toUpperCase(Locale.ROOT);
        return switch (type) {
            case "STRING", "VARCHAR2" -> "VARCHAR";
            case "INTEGER" -> "INT";
            case "LONG" -> "BIGINT";
            case "BOOL" -> "BOOLEAN";
            case "CLOB" -> "TEXT";
            default -> type;
        };
    }

    private static String referenceType(JSONObject raw) {
        String type = raw.getString("referenceType");
        return type != null && Set.of("0", "1", "2", "3", "4").contains(type.trim()) ? type.trim() : "0";
    }

    private static JSONObject reference(JSONObject raw, String type) {
        String data = raw.get("referenceData") instanceof String text && !text.isBlank() ? text.trim() : null;
        boolean jsonData = false;
        if (data != null && (data.startsWith("{") || data.startsWith("["))) {
            try { JSON.parse(data); jsonData = true; } catch (RuntimeException ignored) { /* Literal catalog code. */ }
        }
        String kind = switch (type) {
            case "1" -> jsonData ? "json" : "userCode".equals(data) ? "user" : "unitCode".equals(data) ? "unit" : data == null ? "none" : "dictionary";
            case "2" -> "json";
            case "3" -> "sql";
            case "4" -> data == null ? "none" : "compound-dictionary";
            default -> "none";
        };
        JSONObject result = JSONObject.of("kind", kind, "type", type);
        boolean catalog = data != null && !jsonData && ("1".equals(type) || "4".equals(type));
        if (catalog) result.put("catalogCode", data);
        boolean display = Set.of("dictionary", "user", "unit", "sql").contains(kind) || "2".equals(type) || "4".equals(type) && catalog;
        String property = raw.get("propertyName") instanceof String text && !text.isBlank() ? text.trim() : null;
        if (property == null) {
            String name = text(raw.get("columnName"));
            if (name.matches("[a-z$][a-zA-Z0-9$]*")) property = name;
            else {
                StringBuilder code = new StringBuilder();
                for (String part : name.split("[^a-zA-Z0-9]+")) {
                    if (part.isEmpty()) continue;
                    String word = part.toLowerCase(Locale.ROOT);
                    code.append(code.isEmpty() ? word : Character.toUpperCase(word.charAt(0)) + word.substring(1));
                }
                property = code.toString();
            }
        }
        if (display && !property.isEmpty()) result.put("displayPropertyName", property + "Desc");
        return result;
    }

    private static JSONObject object(Object value) {
        if (!(value instanceof JSONObject object)) throw invalid();
        return object;
    }

    private static String text(Object value) {
        if (!(value instanceof String text) || text.isBlank() || !text.equals(text.trim())) throw invalid();
        return text;
    }

    private static ObjectException invalid() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.table_design.source_columns"));
    }
}
