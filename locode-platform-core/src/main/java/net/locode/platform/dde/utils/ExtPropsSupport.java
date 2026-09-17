package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import org.apache.commons.lang3.StringUtils;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * extProps 公共工具：默认值强转 + 校验（C1–C7）。
 * <p>
 * 见 document/dde/Description/doc-mcp/01-extprops-spec.md（v1.3 扁平格式）。
 * <p>
 * extProps 顶层：{ params[], requestBody, responses[], security, examples }
 * <p>
 * params 项（扁平）：{ paramName, paramIn(query/path/cookie/header), required, description,
 *                     type(string/number/integer/boolean/array), format, defaultValue, example,
 *                     enum, items, minimum/maximum/... }
 */
public final class ExtPropsSupport {

    private ExtPropsSupport() {
    }

    private static final Set<String> VALID_TYPES = Set.of(
        "string", "number", "integer", "boolean", "array");

    private static final Set<String> VALID_CONTENT_TYPES = Set.of(
        "application/json",
        "application/x-www-form-urlencoded",
        "multipart/form-data",
        "text/plain");

    private static final Pattern PATH_PARAM_PATTERN = Pattern.compile("\\{(\\w+)}");

    /** Read adapter for Gateway name/label/note and historical parameter maps; never mutates stored metadata. */
    public static JSONArray normalizedParams(JSONObject extProps) {
        JSONArray result = new JSONArray();
        if (extProps == null) return result;
        Object raw = extProps.get("params");
        if (raw instanceof JSONArray array) {
            for (Object item : array) {
                if (item instanceof JSONObject field) result.add(normalizeParam(field, null));
            }
        } else if (raw instanceof JSONObject map) {
            for (String name : map.keySet()) {
                Object value = map.get(name);
                JSONObject field = value instanceof JSONObject object ? object
                    : JSONObject.of("description", value == null ? name : String.valueOf(value));
                result.add(normalizeParam(field, name));
            }
        }
        return result;
    }

    private static JSONObject normalizeParam(JSONObject source, String mapName) {
        JSONObject field = new JSONObject(source);
        String name = StringUtils.firstNonBlank(field.getString("paramName"), field.getString("name"), mapName);
        if (name != null) field.put("paramName", name);
        if (StringUtils.isBlank(field.getString("description"))) {
            field.put("description", StringUtils.firstNonBlank(field.getString("note"), field.getString("label"), name));
        }
        return field;
    }

    /**
     * 按 type + format 强转默认值（getApiDefaultParams 用）。
     * <p>
     * 见 01 §4.2：
     * <ul>
     *   <li>number/integer → Number</li>
     *   <li>string + date/date-time → Date</li>
     *   <li>boolean → Boolean</li>
     *   <li>array/其他 → 原样</li>
     * </ul>
     */
    public static Object castDefaultValue(Object value, String type, String format) {
        if (value == null) {
            return null;
        }
        if (StringUtils.isBlank(type)) {
            type = "string";
        }
        return switch (type) {
            case "number", "integer" -> NumberBaseOpt.castObjectToNumber(value);
            case "boolean" -> BooleanBaseOpt.castObjectToBoolean(value);
            case "string" -> {
                if ("date".equals(format) || "date-time".equals(format)) {
                    yield DatetimeOpt.castObjectToDate(value);
                }
                yield value;
            }
            default -> value;
        };
    }

    /**
     * 校验 extProps（C1–C7），返回 warnings。空列表表示无问题。
     * <p>
     * 校验**不阻断保存**，仅提示。见 01 §10。
     *
     * @param extProps 接口的 extProps
     * @param routeUrl 接口的 routeUrl（C2 path 参数校验用）
     */
    public static List<String> validate(JSONObject extProps, String routeUrl) {
        List<String> warnings = new ArrayList<>();
        if (extProps == null) {
            return warnings;
        }

        JSONArray params = normalizedParams(extProps);
        Set<String> pathPlaceholders = extractPathParams(routeUrl);
        if (params != null) {
            // C1 同一 paramIn 下 paramName 不可重复；C3 type 取值；C4 array 须有 items；C2 path 须在 routeUrl
            Set<String> seen = new HashSet<>();
            for (Object item : params) {
                if (!(item instanceof JSONObject p)) {
                    continue;
                }
                String name = p.getString("paramName");
                if (StringUtils.isBlank(name)) {
                    continue;
                }
                String in = StringUtils.defaultIfBlank(p.getString("paramIn"), "query");
                if (!seen.add(in + ":" + name)) {
                    warnings.add("C1: 参数名重复: " + name + " (paramIn=" + in + ")");
                }
                if ("path".equals(in) && !pathPlaceholders.contains(name)) {
                    warnings.add("C2: path 参数 " + name + " 未在 routeUrl(" + routeUrl + ") 占位符中出现");
                }
                String type = p.getString("type");
                if (StringUtils.isNotBlank(type) && !VALID_TYPES.contains(type)) {
                    warnings.add("C3: 参数 " + name + " type 非法: " + type);
                }
                if ("array".equals(type) && p.get("items") == null) {
                    warnings.add("C4: 参数 " + name + " type=array 但缺 items");
                }
            }
            // C2 反向：routeUrl 的每个 {xxx} 应有对应 path 参数
            Set<String> pathParamNames = collectPathParamNames(params);
            for (String ph : pathPlaceholders) {
                if (!pathParamNames.contains(ph)) {
                    warnings.add("C2: routeUrl 占位符 {" + ph + "} 无对应 paramIn=path 参数");
                }
            }
        }

        // C5 requestBody.contentType 白名单
        JSONObject requestBody = extProps.getJSONObject("requestBody");
        if (requestBody != null) {
            String ct = requestBody.getString("contentType");
            if (StringUtils.isNotBlank(ct) && !VALID_CONTENT_TYPES.contains(ct)) {
                warnings.add("C5: requestBody.contentType 非白名单: " + ct);
            }
        }

        // C6 responses statusCode 唯一；C7 至少一条 2xx/200
        JSONArray responses = extProps.getJSONArray("responses");
        if (responses != null && !responses.isEmpty()) {
            Set<String> codes = new HashSet<>();
            boolean has2xx = false;
            for (Object item : responses) {
                if (!(item instanceof JSONObject r)) {
                    continue;
                }
                String code = r.getString("statusCode");
                if (StringUtils.isBlank(code)) {
                    continue;
                }
                if (!codes.add(code)) {
                    warnings.add("C6: responses statusCode 重复: " + code);
                }
                if (code.startsWith("2")) {
                    has2xx = true;
                }
            }
            if (!has2xx) {
                warnings.add("C7: responses 建议至少有一条 statusCode 为 2XX/200");
            }
        }

        return warnings;
    }

    private static Set<String> extractPathParams(String routeUrl) {
        Set<String> set = new HashSet<>();
        if (StringUtils.isBlank(routeUrl)) {
            return set;
        }
        Matcher m = PATH_PARAM_PATTERN.matcher(routeUrl);
        while (m.find()) {
            set.add(m.group(1));
        }
        return set;
    }

    private static Set<String> collectPathParamNames(JSONArray params) {
        Set<String> names = new HashSet<>();
        if (params == null) {
            return names;
        }
        for (Object item : params) {
            if (item instanceof JSONObject p && "path".equals(p.getString("paramIn"))) {
                String name = p.getString("paramName");
                if (StringUtils.isNotBlank(name)) {
                    names.add(name);
                }
            }
        }
        return names;
    }
}
