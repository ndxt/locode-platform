package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * ToolNameResolver 单测：优先持久化名 + 派生 slug_optApiId前12。
 */
class ToolNameResolverTest {

    @Test
    void resolve_prefersStoredMcpToolName() {
        JSONObject row = new JSONObject();
        row.put("optApiId", "abcdef1234567890abcdef");
        JSONObject extProps = new JSONObject();
        extProps.put("mcpToolName", "myCustomTool");
        row.put("extProps", extProps);
        assertEquals("myCustomTool", ToolNameResolver.resolve(row));
    }

    @Test
    void resolve_derivesSlugAndIdPrefix() {
        JSONObject row = new JSONObject();
        row.put("optApiId", "abcdef1234567890abcdef"); // 22 字符
        row.put("applicationName", "HR");
        row.put("moduleName", "User");
        row.put("taskType", "G");
        row.put("routeUrl", "/user/{userId}");
        String name = ToolNameResolver.resolve(row);
        assertNotNull(name);
        assertTrue(name.endsWith("_abcdef123456"), "应以 optApiId 前 12 位结尾: " + name);
        assertTrue(name.startsWith("hr_user_get"), "应含派生 slug: " + name);
    }

    @Test
    void resolve_taskTypeToVerb() {
        assertTrue(ToolNameResolver.resolve(baseRow("P")).contains("_create"));
        assertTrue(ToolNameResolver.resolve(baseRow("U")).contains("_update"));
        assertTrue(ToolNameResolver.resolve(baseRow("D")).contains("_delete"));
    }

    private JSONObject baseRow(String taskType) {
        JSONObject row = new JSONObject();
        row.put("optApiId", "abcdef1234567890abcdef");
        row.put("applicationName", "App");
        row.put("moduleName", "Mod");
        row.put("taskType", taskType);
        row.put("routeUrl", "/x");
        return row;
    }

    @Test
    void resolve_chineseNameFallbackToAppMod() {
        JSONObject row = new JSONObject();
        row.put("optApiId", "abcdef1234567890abcdef");
        row.put("applicationName", "人力资源"); // 无 ascii
        row.put("moduleName", "用户");
        row.put("taskType", "G");
        String name = ToolNameResolver.resolve(row);
        assertTrue(name.contains("app"), "中文名应退化为 app: " + name);
        assertTrue(name.contains("mod"), "中文名应退化为 mod: " + name);
    }

    @Test
    void resolve_nullRow() {
        // 不抛异常
        assertEquals(null, ToolNameResolver.resolve(null));
    }
}
