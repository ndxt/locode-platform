package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 只沿extractor明确声明的路径转换；JSON字符串只在实际路径穿过的字段处解码/回装。 */
final class ProjectImportDeclaredPath {
    private static final Pattern SEGMENT = Pattern.compile("\\.([^\\[\\].]+)|\\[([0-9]+)\\]|\\[(\"(?:[^\"\\\\]|\\\\.)*\")\\]");
    private ProjectImportDeclaredPath() { }

    static void replace(JSONObject body, String path, String original, String target) {
        replaceValue(body, path, original, target, false);
    }

    static Object value(JSONObject body, String path) {
        Object current = body;
        for (Object segment : parse(path)) {
            if (current instanceof String text && JSON.isValid(text)) current = JSON.parse(text);
            current = get(current, segment);
        }
        return current;
    }

    static void replaceVersion(JSONObject body, String path, String original, String target) {
        Object current = value(body, path);
        if (current instanceof JSONObject wrapped && "constant".equals(wrapped.getString("__type__"))) current = wrapped.get("value");
        Object replacement = current instanceof Integer ? Integer.valueOf(target) : current instanceof Long ? Long.valueOf(target) : target;
        replaceValue(body, path, original, replacement, true);
    }

    private static void replaceValue(JSONObject body, String path, String original, Object target, boolean numericVersion) {
        List<Object> segments = parse(path);
        Object parent = body;
        List<JsonBoundary> boundaries = new ArrayList<>();
        for (int i = 0; i < segments.size() - 1; i++) {
            Object segment = segments.get(i); Object next = get(parent, segment);
            if (next instanceof String text && JSON.isValid(text)) {
                Object decoded = JSON.parse(text);
                if (!(decoded instanceof JSONObject || decoded instanceof JSONArray)) throw new IllegalArgumentException("Undeclared reference path");
                boundaries.add(new JsonBoundary(parent, segment, decoded)); next = decoded;
            }
            if (!(next instanceof JSONObject || next instanceof JSONArray)) throw new IllegalArgumentException("Missing reference path");
            parent = next;
        }
        Object leaf = segments.get(segments.size() - 1);
        Object current = get(parent, leaf);
        if (current instanceof JSONObject constant && "constant".equals(constant.getString("__type__"))) {
            if (!matches(constant.get("value"), original, numericVersion)) throw new IllegalArgumentException("Reference value differs");
            constant.put("value", target);
        } else if (matches(current, original, numericVersion)) put(parent, leaf, target);
        else throw new IllegalArgumentException("Reference value differs");
        for (int i = boundaries.size() - 1; i >= 0; i--) {
            JsonBoundary boundary = boundaries.get(i); put(boundary.parent(), boundary.field(), JSON.toJSONString(boundary.decoded(), JSONWriter.Feature.WriteMapNullValue));
        }
    }

    private static boolean matches(Object value, String original, boolean numericVersion) {
        return original.equals(value) || numericVersion && (value instanceof Integer || value instanceof Long) && original.equals(value.toString());
    }

    private static List<Object> parse(String path) {
        if (path == null || !(path.startsWith("$.") || path.startsWith("$["))) throw new IllegalArgumentException("Undeclared reference path");
        List<Object> result = new ArrayList<>(); Matcher matcher = SEGMENT.matcher(path); int end = 1;
        while (matcher.find()) {
            if (matcher.start() != end) throw new IllegalArgumentException("Undeclared reference path");
            result.add(matcher.group(1) != null ? matcher.group(1) : matcher.group(2) != null ? Integer.parseInt(matcher.group(2)) : JSON.parse(matcher.group(3)));
            end = matcher.end();
        }
        if (end != path.length() || result.isEmpty()) throw new IllegalArgumentException("Undeclared reference path");
        return result;
    }
    private static Object get(Object parent, Object field) {
        if (parent instanceof JSONObject object && field instanceof String key && object.containsKey(key)) return object.get(key);
        if (parent instanceof JSONArray array && field instanceof Integer index && index >= 0 && index < array.size()) return array.get(index);
        throw new IllegalArgumentException("Missing reference path");
    }
    private static void put(Object parent, Object field, Object value) {
        if (parent instanceof JSONObject object && field instanceof String key) object.put(key, value);
        else if (parent instanceof JSONArray array && field instanceof Integer index) array.set(index, value);
        else throw new IllegalArgumentException("Missing reference path");
    }
    private record JsonBoundary(Object parent, Object field, Object decoded) { }
}
