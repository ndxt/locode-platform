package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import net.locode.platform.dde.model.DataOptRedactionPolicy;

import java.lang.reflect.Array;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * DDE 日志安全输出工具。
 *
 * <p>该工具只生成脱敏副本，不修改业务数据。SQL 日志默认只保留语句结构，
 * 不保留字符串字面量或参数值。</p>
 */
public final class SensitiveDataRedactor {

    private static final String REDACTED_LITERAL = "'***'";
    private static final Pattern SENSITIVE_ASSIGNMENT = Pattern.compile(
        "(?i)(password|passwd|pwd|secret|token|authorization|cookie|apikey|accesskey|privatekey|idcard|bankcard|phone|mobile|email)"
            + "(\\s*[:=]\\s*)(\"[^\"]*\"|'[^']*'|[^,;\\s}\\]]+)");

    private SensitiveDataRedactor() {
    }

    public static String toSafeJson(Object value) {
        return toSafeJson(value, new DataOptRedactionPolicy());
    }

    public static String toSafeJson(Object value, DataOptRedactionPolicy policy) {
        Object jsonValue = value == null ? null : JSON.toJSON(value);
        return JSON.toJSONString(redact(jsonValue,
            policy == null ? new DataOptRedactionPolicy() : policy, null));
    }

    public static Object redact(Object value, DataOptRedactionPolicy policy) {
        return redact(value, policy == null ? new DataOptRedactionPolicy() : policy, null);
    }

    private static Object redact(Object value, DataOptRedactionPolicy policy, String fieldName) {
        if (value == null) {
            return null;
        }
        if (fieldName != null && policy.isSensitiveField(fieldName)) {
            return policy.getReplacement();
        }
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> safeMap = new LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                String key = String.valueOf(entry.getKey());
                safeMap.put(key, redact(entry.getValue(), policy, key));
            }
            return safeMap;
        }
        if (value instanceof Collection<?> collection) {
            List<Object> safeList = new ArrayList<>(collection.size());
            for (Object item : collection) {
                safeList.add(redact(item, policy, null));
            }
            return safeList;
        }
        if (value.getClass().isArray() && !(value instanceof byte[]) && !(value instanceof char[])) {
            int length = Array.getLength(value);
            List<Object> safeList = new ArrayList<>(length);
            for (int i = 0; i < length; i++) {
                safeList.add(redact(Array.get(value, i), policy, null));
            }
            return safeList;
        }
        if (value instanceof byte[] || value instanceof char[]) {
            return "[binary data omitted]";
        }
        return value;
    }

    public static String redactSql(String sql) {
        if (sql == null || sql.isEmpty()) {
            return sql;
        }
        StringBuilder result = new StringBuilder(sql.length());
        boolean inSingleQuote = false;
        for (int i = 0; i < sql.length(); i++) {
            char current = sql.charAt(i);
            if (current == '\'') {
                if (!inSingleQuote) {
                    inSingleQuote = true;
                    result.append(REDACTED_LITERAL);
                } else if (i + 1 < sql.length() && sql.charAt(i + 1) == '\'') {
                    i++;
                } else {
                    inSingleQuote = false;
                }
                continue;
            }
            if (!inSingleQuote) {
                result.append(current);
            }
        }
        return result.toString();
    }

    /** Redacts common key=value / JSON fragments in exception and status text. */
    public static String redactText(String text) {
        if (text == null || text.isEmpty()) {
            return text;
        }
        String sqlSafe = redactSql(text);
        return SENSITIVE_ASSIGNMENT.matcher(sqlSafe).replaceAll("$1$2***");
    }

    public static String parameterNames(Map<String, ?> parameters) {
        if (parameters == null || parameters.isEmpty()) {
            return "[]";
        }
        List<String> names = new ArrayList<>(parameters.keySet());
        names.sort(String::compareTo);
        return JSON.toJSONString(names);
    }

    /** Keeps the URL path and query parameter names while removing all query values. */
    public static String redactUrl(String url) {
        if (url == null) {
            return null;
        }
        int queryStart = url.indexOf('?');
        if (queryStart < 0) {
            return url;
        }
        StringBuilder safe = new StringBuilder(url.substring(0, queryStart));
        String query = url.substring(queryStart + 1);
        boolean first = true;
        for (String part : query.split("&")) {
            if (part.isEmpty()) {
                continue;
            }
            String name = part.split("=", 2)[0];
            safe.append(first ? '?' : '&').append(name).append("=***");
            first = false;
        }
        return safe.toString();
    }
}
