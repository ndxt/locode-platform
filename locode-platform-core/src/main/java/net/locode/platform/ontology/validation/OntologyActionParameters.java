package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Literal runtime inputs only: never evaluate parameter strings or coerce scalar types. */
public final class OntologyActionParameters {
    private OntologyActionParameters() { }

    public static List<OntologyDiagnostic> validate(JSONObject definition, JSONObject action, JSONObject input) {
        List<OntologyDiagnostic> result = new ArrayList<>();
        JSONObject values = input == null ? new JSONObject() : input;
        Set<String> names = new HashSet<>();
        JSONArray parameters = action.getJSONArray("parameters");
        if (parameters != null) for (JSONObject parameter : parameters.toJavaList(JSONObject.class)) {
            String id = parameter.getString("id");
            if (id == null || !names.add(id)) {
                result.add(error("parameters", "动作参数声明缺少标识或存在重复"));
                continue;
            }
            Object value = values.get(id);
            if (value == null) {
                if (parameter.getBooleanValue("required")) result.add(error(id, "必填参数缺失或为空"));
                continue;
            }
            if (!matches(parameter.getString("type"), value)) {
                result.add(error(id, "参数类型不符合动作声明"));
                continue;
            }
            if ("enum".equals(parameter.getString("type"))) {
                JSONObject enumeration = null;
                JSONArray types = definition.getJSONArray("valueTypes");
                if (types != null) for (JSONObject type : types.toJavaList(JSONObject.class)) {
                    if (type.getString("id").equals(parameter.getString("enumRef"))) {
                        if (enumeration != null) { enumeration = null; break; }
                        enumeration = type;
                    }
                }
                JSONArray members = enumeration == null ? null : enumeration.getJSONArray("values");
                if (members == null || members.stream().noneMatch(member -> member instanceof JSONObject item && value.equals(item.get("id"))))
                    result.add(error(id, "参数值不在已声明枚举中"));
            }
        }
        for (String name : values.keySet()) {
            if (!names.contains(name) || Set.of("rawSql", "rawScript", "nodeType").contains(name))
                result.add(error(name, "不接受未声明参数或原始执行指令"));
        }
        return result;
    }

    private static boolean matches(String type, Object value) {
        if (type == null) return false;
        return switch (type) {
            case "string", "text", "enum", "objectKey" -> value instanceof String;
            case "boolean" -> value instanceof Boolean;
            case "json" -> value instanceof JSONObject || value instanceof JSONArray;
            case "number", "money", "integer" -> numeric(type, value);
            case "date", "datetime" -> date(type, value);
            default -> false;
        };
    }

    private static boolean numeric(String type, Object value) {
        if (!(value instanceof Number)) return false;
        try {
            BigDecimal number = new BigDecimal(value.toString());
            return !"integer".equals(type) || number.stripTrailingZeros().scale() <= 0;
        } catch (NumberFormatException error) { return false; }
    }

    private static boolean date(String type, Object value) {
        if (!(value instanceof String text)) return false;
        try {
            if ("date".equals(type)) LocalDate.parse(text);
            else {
                try { OffsetDateTime.parse(text); }
                catch (DateTimeParseException error) { LocalDateTime.parse(text); }
            }
            return true;
        } catch (DateTimeParseException error) { return false; }
    }

    private static OntologyDiagnostic error(String path, String message) {
        return new OntologyDiagnostic("error", "ONT-RUN-801", "parameters." + path, message, "OntologyActionParameters");
    }
}
