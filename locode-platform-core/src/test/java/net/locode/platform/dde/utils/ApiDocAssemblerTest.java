package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.dto.ApiDocView;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * ApiDocAssembler 单测：方法映射、gateway 路径、组装。
 */
class ApiDocAssemblerTest {

    @Test
    void mapTaskTypeToHttp() {
        assertEquals("GET", ApiDocAssembler.mapTaskTypeToHttp("G"));
        assertEquals("POST", ApiDocAssembler.mapTaskTypeToHttp("p")); // 大小写不敏感
        assertEquals("PUT", ApiDocAssembler.mapTaskTypeToHttp("U"));
        assertEquals("DELETE", ApiDocAssembler.mapTaskTypeToHttp("D"));
        assertNull(ApiDocAssembler.mapTaskTypeToHttp("T")); // 非 HTTP
        assertNull(ApiDocAssembler.mapTaskTypeToHttp(null));
    }

    @Test
    void buildGatewayUrl() {
        assertEquals("/dde/gateway/AppHR/user/{userId}", ApiDocAssembler.buildGatewayUrl("AppHR", "/user/{userId}"));
        assertEquals("/dde/gateway/AppHR/user", ApiDocAssembler.buildGatewayUrl("AppHR", "user")); // 补 /
        assertEquals("/dde/gateway/AppHR/a/b", ApiDocAssembler.buildGatewayUrl("AppHR", "/a//b")); // 去重复 /
        assertEquals("/dde/gateway/AppHR/user", ApiDocAssembler.buildGatewayUrl("AppHR", "/user/")); // 去尾 /
        assertEquals("/dde/gateway/AppHR/apphr/user", ApiDocAssembler.buildGatewayUrl("AppHR", "/apphr/user"));
        assertEquals("/dde/gateway/App%2BCase/orders", ApiDocAssembler.buildGatewayUrl("App+Case", "/orders"));
        assertEquals("/dde/gateway/App%20Case/orders", ApiDocAssembler.buildGatewayUrl("App Case", "/orders"));
        assertEquals("/dde/gateway/App%2FCase/orders", ApiDocAssembler.buildGatewayUrl("App/Case", "/orders"));
        assertNull(ApiDocAssembler.buildGatewayUrl("AppHR", null));
        assertNull(ApiDocAssembler.buildGatewayUrl("AppHR", ""));
        assertNull(ApiDocAssembler.buildGatewayUrl(null, "/user"));
        assertNull(ApiDocAssembler.buildGatewayUrl(" ", "/user"));
    }

    @Test
    void buildApiDoc_basics() {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("abc123");
        api.setApplicationId("AppHR");
        api.setOptName("查询用户");
        api.setTaskType("G");
        api.setRouteUrl("/user/{userId}");
        api.setApiTag("用户");
        JSONObject extProps = new JSONObject();
        JSONArray params = new JSONArray();
        JSONObject p = new JSONObject();
        p.put("paramName", "userId");
        p.put("paramIn", "path");
        params.add(p);
        extProps.put("params", params);
        api.setExtProps(extProps);

        ApiDocView view = ApiDocAssembler.buildApiDoc(api, null, null);
        assertEquals("查询用户", view.getOptName());
        assertEquals("GET", view.getHttpMethod());
        assertEquals("/dde/gateway/AppHR/user/{userId}", view.getGatewayUrl());
        assertEquals("/user/{userId}", view.getRouteUrl());
        assertEquals("/dde/run/abc123", view.getRunUrl());
        assertNotNull(view.getParameters());
        assertEquals(1, view.getParameters().size());
    }

    @Test
    void parseFakeData_jsonString() {
        Object parsed = ApiDocAssembler.parseFakeData("{\"code\":0}");
        assertNotNull(parsed);
    }

    @Test
    void parseFakeData_null() {
        assertNull(ApiDocAssembler.parseFakeData(null));
        assertNull(ApiDocAssembler.parseFakeData(""));
    }

    @Test
    void historicalParameterMapIsReadableWithoutChangingTheApi() {
        OptApiInfo api = new OptApiInfo();
        JSONObject extProps = JSONObject.of("params", JSONObject.of("fromDate", "Inclusive start"));
        api.setExtProps(extProps);
        ApiDocView view = ApiDocAssembler.buildApiDoc(api, null, null);
        assertEquals("fromDate", view.getParameters().getJSONObject(0).getString("paramName"));
        assertTrue(api.getExtProps().get("params") instanceof JSONObject);
    }

    @Test
    void appliesRuntimeJsonMediaDefaultsToDeclaredBodiesWithoutMutatingStoredMetadata() {
        JSONObject requestBody = JSONObject.of("schema", JSONObject.of("type", "object",
                "properties", JSONObject.of("name", JSONObject.of("type", "string"))));
        JSONObject schemaResponse = JSONObject.of("statusCode", "200", "contentType", " ",
                "schema", JSONObject.of("type", "object"));
        JSONObject exampleResponse = JSONObject.of("statusCode", "201", "example", JSONObject.of("created", true));
        JSONObject nullExampleResponse = new JSONObject();
        nullExampleResponse.put("statusCode", "202");
        nullExampleResponse.put("example", null);
        JSONObject extProps = JSONObject.of("requestBody", requestBody,
                "responses", JSONArray.of(schemaResponse, exampleResponse, nullExampleResponse));
        String before = extProps.toJSONString();
        OptApiInfo api = new OptApiInfo();
        api.setExtProps(extProps);

        ApiDocView view = ApiDocAssembler.buildApiDoc(api, null, null);

        assertEquals("application/json", view.getRequestBody().getString("contentType"));
        for (int index = 0; index < view.getResponses().size(); index++) {
            assertEquals("application/json", view.getResponses().getJSONObject(index).getString("contentType"));
        }
        assertTrue(view.getResponses().getJSONObject(2).containsKey("example"));
        assertNull(view.getResponses().getJSONObject(2).get("example"));
        assertEquals(before, extProps.toJSONString());
        view.getRequestBody().getJSONObject("schema").getJSONObject("properties").clear();
        view.getResponses().getJSONObject(1).getJSONObject("example").put("created", false);
        assertEquals(before, extProps.toJSONString());
    }

    @Test
    void preservesExplicitMediaTypesAndDoesNotInventContentForBodylessResponses() {
        JSONObject requestBody = JSONObject.of("contentType", "multipart/form-data", "schema", JSONObject.of("type", "object"));
        JSONArray responses = JSONArray.of(
                JSONObject.of("statusCode", "200", "contentType", "text/plain", "example", "ok"),
                JSONObject.of("statusCode", "200", "description", "No contract"),
                JSONObject.of("statusCode", "204", "description", "No content"),
                JSONObject.of("statusCode", "204", "schema", JSONObject.of("type", "object")),
                JSONObject.of("statusCode", "205", "example", "reset"),
                JSONObject.of("statusCode", "304", "example", "cached"),
                JSONObject.of("statusCode", "101", "schema", JSONObject.of("type", "string")));
        OptApiInfo api = new OptApiInfo();
        api.setExtProps(JSONObject.of("requestBody", requestBody, "responses", responses));

        ApiDocView view = ApiDocAssembler.buildApiDoc(api, null, null);

        assertEquals("multipart/form-data", view.getRequestBody().getString("contentType"));
        assertEquals("text/plain", view.getResponses().getJSONObject(0).getString("contentType"));
        for (int index = 1; index < view.getResponses().size(); index++) {
            assertFalse(view.getResponses().getJSONObject(index).containsKey("contentType"));
        }
        assertFalse(view.getResponses().getJSONObject(2).containsKey("schema"));
        assertFalse(view.getResponses().getJSONObject(2).containsKey("example"));
    }

    @Test
    void doesNotCreateAnUndeclaredRequestOrResponseContract() {
        OptApiInfo api = new OptApiInfo();
        api.setExtProps(new JSONObject());
        ApiDocView missing = ApiDocAssembler.buildApiDoc(api, null, null);
        assertNull(missing.getRequestBody());
        assertNull(missing.getResponses());
        api.setExtProps(JSONObject.of("requestBody", JSONObject.of("description", "Not declared"),
                "responses", new JSONArray()));
        ApiDocView empty = ApiDocAssembler.buildApiDoc(api, null, null);
        assertFalse(empty.getRequestBody().containsKey("contentType"));
        assertTrue(empty.getResponses().isEmpty());
    }
}
