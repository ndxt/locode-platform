package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

/** S01规范JSON、内容摘要及完整typed来源主键的共享算法。 */
public final class ProjectArchiveSupport {
    public static final Set<String> KINDS = Set.of("application", "module", "page", "api", "flow", "document",
            "ontology", "table", "relation", "role", "data-scope", "flow-role", "flow-organize", "flow-stage",
            "flow-variable", "i18n", "service", "catalog", "rule", "formula", "directory", "file-node", "resource-binding", "external-file");

    private ProjectArchiveSupport() { }

    public static byte[] canonicalBytes(Object value) {
        return JSON.toJSONString(canonical(value), JSONWriter.Feature.WriteMapNullValue).getBytes(StandardCharsets.UTF_8);
    }

    public static String sha256(byte[] value) {
        try { return java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value)); }
        catch (NoSuchAlgorithmException error) { throw new IllegalStateException(error); }
    }

    public static JSONArray fileInventory(Map<String, byte[]> files) {
        JSONArray inventory = new JSONArray();
        new TreeMap<>(files).forEach((path, bytes) -> inventory.add(JSONObject.of(
                "path", path, "bytes", bytes.length, "sha256", sha256(bytes),
                "mediaType", ProjectArchiveLayout.isStaticFile(path) ? ProjectArchiveLayout.STATIC_MEDIA_TYPE : "JSON")));
        return inventory;
    }

    public static String portableKey(String kind, JSONObject sourceKey) {
        if (!KINDS.contains(kind) || sourceKey == null || sourceKey.isEmpty()
                || sourceKey.values().stream().anyMatch(value -> !(value instanceof String))) {
            throw new IllegalArgumentException("Invalid typed source identity");
        }
        if (sourceKey.size() == 1) {
            String scalar = sourceKey.values().iterator().next().toString();
            if (!scalar.isEmpty() && scalar.codePointCount(0, scalar.length()) <= 128 && !scalar.startsWith("sha256:")) return scalar;
        }
        return "sha256:" + sha256(canonicalBytes(JSONObject.of("kind", kind, "sourceKey", sourceKey)));
    }

    public static JSONObject objectKey(String kind, JSONObject sourceKey) {
        return JSONObject.of("kind", kind, "portableKey", portableKey(kind, sourceKey));
    }

    public static String contentDigest(JSONObject manifest) {
        JSONObject business = JSON.parseObject(JSON.toJSONString(manifest, JSONWriter.Feature.WriteMapNullValue));
        for (String field : new String[]{"createdAt", "createdBy", "captureRevision", "contentDigest"}) business.remove(field);
        return sha256(canonicalBytes(business));
    }

    private static Object canonical(Object value) {
        if (value instanceof Map<?, ?> map) {
            Map<String, Object> sorted = new TreeMap<>();
            for (Map.Entry<?, ?> entry : map.entrySet()) sorted.put(String.valueOf(entry.getKey()), canonical(entry.getValue()));
            return sorted;
        }
        if (value instanceof Collection<?> collection) {
            Collection<Object> result = new ArrayList<>();
            for (Object item : collection) result.add(canonical(item));
            return result;
        }
        if (value != null && value.getClass().isArray()) {
            Collection<Object> result = new ArrayList<>();
            for (int i = 0; i < java.lang.reflect.Array.getLength(value); i++) result.add(canonical(java.lang.reflect.Array.get(value, i)));
            return result;
        }
        return value;
    }
}
