package net.locode.platform.config;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.alibaba.fastjson2.support.spring6.http.converter.FastJsonHttpMessageConverter;

import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.mock.http.MockHttpInputMessage;
import org.springframework.mock.http.MockHttpOutputMessage;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

class PlatformJsonContractTest {

    @Test
    void preservesDeclaredNullableMapFieldsInActualHttpOutput() throws Exception {
        JSONObject row = new JSONObject();
        row.put("id", "isolated-contract-row");
        row.put("flowInstId", null);
        row.put("decision", null);
        row.put("reviewedAt", null);
        JSONObject decoded = roundTrip(JSONObject.of("code", 0, "data", row)).getJSONObject("data");
        for (String key : List.of("flowInstId", "decision", "reviewedAt")) {
            Assertions.assertTrue(decoded.containsKey(key), key + " must retain explicit null");
            Assertions.assertNull(decoded.get(key));
        }
        Assertions.assertFalse(decoded.containsKey("undeclared"));
    }

    @Test
    void preservesNullAndOtherValuesInsidePaginatedContractRows() throws Exception {
        JSONObject row = JSONObject.of("quantity", 0, "accepted", false, "name", "");
        row.put("decision", null);
        JSONObject decoded = roundTrip(JSONObject.of("data", JSONObject.of("objList", List.of(row))));
        JSONObject actual = decoded.getJSONObject("data").getJSONArray("objList").getJSONObject(0);
        Assertions.assertTrue(actual.containsKey("decision"));
        Assertions.assertNull(actual.get("decision"));
        Assertions.assertEquals(0, actual.getIntValue("quantity"));
        Assertions.assertFalse(actual.getBooleanValue("accepted"));
        Assertions.assertEquals("", actual.getString("name"));
    }

    @Test
    void bindsPageCreateUpdateAndFormalHttpObjectsWithoutLosingNullOrSource() throws Exception {
        String source = "export default () => <div>中文</div>;\r\n";
        String module = "export const title = '页面';\r\n";
        JSONObject definition = JSONObject.of("config", JSONObject.of("type", "react-page", "source", source,
                "modules", JSONObject.of("./title.ts", module)));
        JSONObject structure = JSONObject.of("state", JSONObject.of("count", 0, "optional", null));
        JSONObject payload = JSONObject.of("pageId", "http-page", "pageDefinition", definition,
                "appPageDefinition", JSONObject.of("body", List.of()), "dataStructure", structure);
        PageDraft draft = readPageDraft(payload);
        Assertions.assertEquals(definition, draft.getPageDefinition());
        Assertions.assertEquals(structure, draft.getDataStructure());
        JSONObject actual = roundTrip(draft);
        for (String field : List.of("pageDefinition", "appPageDefinition", "dataStructure")) {
            Assertions.assertInstanceOf(JSONObject.class, actual.get(field), field);
        }
        Assertions.assertEquals(source, actual.getJSONObject("pageDefinition").getJSONObject("config").getString("source"));
        Assertions.assertEquals(module, actual.getJSONObject("pageDefinition").getJSONObject("config").getJSONObject("modules").getString("./title.ts"));
        Assertions.assertTrue(actual.getJSONObject("dataStructure").getJSONObject("state").containsKey("optional"));
        Assertions.assertNull(actual.getJSONObject("dataStructure").getJSONObject("state").get("optional"));
        payload.getJSONObject("appPageDefinition").put("updated", true);
        PageDefine formal = new PageDefine();
        formal.copyForm(readPageDraft(payload));
        Assertions.assertEquals(payload.getJSONObject("appPageDefinition"), roundTrip(formal).getJSONObject("appPageDefinition"));
    }

    @Test
    void pageHttpObjectsRetainExplicitNullAndEmptyObject() throws Exception {
        JSONObject payload = JSONObject.of("pageId", "mobile-page", "pageDefinition", null,
                "appPageDefinition", JSONObject.of("body", List.of()), "dataStructure", new JSONObject());
        JSONObject actual = roundTrip(readPageDraft(payload));
        Assertions.assertTrue(actual.containsKey("pageDefinition"));
        Assertions.assertNull(actual.get("pageDefinition"));
        Assertions.assertEquals(new JSONObject(), actual.getJSONObject("dataStructure"));
        payload.put("dataStructure", null);
        Assertions.assertNull(readPageDraft(payload).getDataStructure());
    }

    private PageDraft readPageDraft(JSONObject payload) throws Exception {
        MockHttpInputMessage input = new MockHttpInputMessage(
                payload.toJSONString(JSONWriter.Feature.WriteMapNullValue).getBytes(StandardCharsets.UTF_8));
        input.getHeaders().setContentType(MediaType.APPLICATION_JSON);
        return (PageDraft) converter().read(PageDraft.class, input);
    }

    private FastJsonHttpMessageConverter converter() {
        List<HttpMessageConverter<?>> converters = new ArrayList<>();
        new PlatformWebMvcConfigurer().configureMessageConverters(converters);
        return (FastJsonHttpMessageConverter) converters.get(0);
    }

    private JSONObject roundTrip(Object body) throws Exception {
        MockHttpOutputMessage output = new MockHttpOutputMessage();
        converter().write(body, MediaType.APPLICATION_JSON, output);
        return JSON.parseObject(output.getBodyAsString());
    }
}
