package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.Map;

class WorkspaceReferencesTest {
    @Test
    void rewritesTypedReferencesWithoutChangingTextScriptsOrComponentIds() {
        JSONObject source = JSONObject.of("id", "api", "description", "调用 api", "script", "run('api')",
            "pageDefinition", "{\"body\":[{\"id\":\"api\",\"optApiId\":\"api\"}]}",
            "children", JSONArray.of(JSONObject.of("pageCode", "page", "moduleId", "module")));
        JSONObject result = (JSONObject) WorkspaceReferences.rewrite(source, Map.of(
            "api", Map.of("api", "target-api"), "page", Map.of("page", "target-page"),
            "module", Map.of("module", "target-module")));
        Assertions.assertEquals("api", result.getString("id"));
        Assertions.assertEquals("调用 api", result.getString("description"));
        Assertions.assertEquals("run('api')", result.getString("script"));
        JSONObject body = JSONObject.parseObject(result.getString("pageDefinition")).getJSONArray("body").getJSONObject(0);
        Assertions.assertEquals("api", body.getString("id"));
        Assertions.assertEquals("target-api", body.getString("optApiId"));
        Assertions.assertEquals("target-page", result.getJSONArray("children").getJSONObject(0).getString("pageCode"));
        Assertions.assertEquals("api", JSONObject.parseObject(source.getString("pageDefinition")).getJSONArray("body").getJSONObject(0).getString("optApiId"));
    }
    @Test
    void rewritesApplicationMapBindingsAndPreservesLocalActionIdentity() {
        JSONObject result = (JSONObject) WorkspaceReferences.rewrite(JSONObject.of("bindings", JSONArray.of(
            JSONObject.of("type", "file", "refId", "file"),
            JSONObject.of("type", "menu", "refId", "module")),
            "sourceKey", "action:file:action-id"), Map.of("file", Map.of("file", "target-file"),
                "module", Map.of("module", "target-module")));
        Assertions.assertEquals("target-file", result.getJSONArray("bindings").getJSONObject(0).getString("refId"));
        Assertions.assertEquals("target-module", result.getJSONArray("bindings").getJSONObject(1).getString("refId"));
        Assertions.assertEquals("action:target-file:action-id", result.getString("sourceKey"));
    }
}
