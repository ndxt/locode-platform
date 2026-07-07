package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONObject;
import org.apache.commons.lang3.StringUtils;

/**
 * MCP 工具名解析（D1，见 03-mcp-tools-spec.md §3）。
 * <p>
 * name = 语义slug + "_" + optApiId前12位（总长 ≤ 53）。
 * 优先返回 extProps.mcpToolName（持久化）；否则派生。
 * <p>
 * 注意：中文应用/模块名转 ascii 会退化为 fallback（app/mod）。
 * 建议应用/模块用英文短名，或手动设 extProps.mcpToolName 获得高质量工具名。
 */
public final class ToolNameResolver {

    private static final int SLUG_MAX = 40;
    private static final int ID_PREFIX_LEN = 12;

    private ToolNameResolver() {
    }

    /**
     * 解析工具名。不写库；持久化由调用方保存 extProps 时一并落库。
     */
    public static String resolve(JSONObject apiRow) {
        if (apiRow == null) {
            return null;
        }
        // 1. 优先持久化的 mcpToolName
        JSONObject extProps = apiRow.getJSONObject("extProps");
        if (extProps != null) {
            String stored = extProps.getString("mcpToolName");
            if (StringUtils.isNotBlank(stored)) {
                return stored;
            }
        }
        // 2. 派生 slug + _ + optApiId前12
        String optApiId = apiRow.getString("optApiId");
        String idPrefix = StringUtils.isBlank(optApiId)
                ? "unknown" : optApiId.substring(0, Math.min(ID_PREFIX_LEN, optApiId.length()));
        return deriveSlug(apiRow) + "_" + idPrefix;
    }

    private static String deriveSlug(JSONObject apiRow) {
        String appShort = toAsciiShort(apiRow.getString("applicationName"), "app");
        String modShort = toAsciiShort(apiRow.getString("moduleName"), "mod");
        String verb = taskTypeToVerb(apiRow.getString("taskType"));
        String subject = deriveSubject(apiRow.getString("routeUrl"), apiRow.getString("optName"));
        String raw = appShort + "_" + modShort + "_" + verb + subject;
        String slug = sanitize(raw);
        if (slug.length() > SLUG_MAX) {
            slug = slug.substring(0, SLUG_MAX);
        }
        while (slug.endsWith("_")) {
            slug = slug.substring(0, slug.length() - 1);
        }
        return StringUtils.defaultIfBlank(slug, "tool");
    }

    private static String toAsciiShort(String name, String fallback) {
        if (StringUtils.isBlank(name)) {
            return fallback;
        }
        StringBuilder sb = new StringBuilder();
        for (char c : name.toCharArray()) {
            if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) {
                sb.append(c);
            } else if (c >= 'A' && c <= 'Z') {
                sb.append(Character.toLowerCase(c));
            }
        }
        String s = sb.toString();
        if (s.isEmpty()) {
            return fallback;
        }
        return s.length() > 12 ? s.substring(0, 12) : s;
    }

    private static String taskTypeToVerb(String taskType) {
        if (taskType == null) {
            return "call";
        }
        switch (taskType.toUpperCase()) {
            case "G":
                return "get";
            case "P":
                return "create";
            case "U":
                return "update";
            case "D":
                return "delete";
            default:
                return "call";
        }
    }

    private static String deriveSubject(String routeUrl, String optName) {
        if (StringUtils.isNotBlank(routeUrl)) {
            String[] parts = routeUrl.split("/");
            for (int i = parts.length - 1; i >= 0; i--) {
                String p = asciiOnly(parts[i].replaceAll("[{}]", ""));
                if (StringUtils.isNotBlank(p)) {
                    return capitalize(p);
                }
            }
        }
        if (StringUtils.isNotBlank(optName)) {
            String p = asciiOnly(optName);
            if (StringUtils.isNotBlank(p)) {
                return capitalize(p);
            }
        }
        return "";
    }

    private static String asciiOnly(String s) {
        StringBuilder sb = new StringBuilder();
        for (char c : s.toCharArray()) {
            if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) {
                sb.append(c);
            }
        }
        return sb.toString();
    }

    private static String capitalize(String s) {
        if (s.isEmpty()) {
            return s;
        }
        return Character.toUpperCase(s.charAt(0)) + (s.length() > 1 ? s.substring(1) : "");
    }

    private static String sanitize(String s) {
        return s.replaceAll("[^a-zA-Z0-9_]", "").toLowerCase();
    }
}
