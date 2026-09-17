package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.vo.ApiDocView;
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
        assertEquals("/dde/gateway/user/{userId}", ApiDocAssembler.buildGatewayUrl("/user/{userId}"));
        assertEquals("/dde/gateway/user", ApiDocAssembler.buildGatewayUrl("user")); // 补 /
        assertEquals("/dde/gateway/a/b", ApiDocAssembler.buildGatewayUrl("/a//b")); // 去重复 /
        assertEquals("/dde/gateway/user", ApiDocAssembler.buildGatewayUrl("/user/")); // 去尾 /
        assertNull(ApiDocAssembler.buildGatewayUrl(null));
        assertNull(ApiDocAssembler.buildGatewayUrl(""));
    }

    @Test
    void buildApiDoc_basics() {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("abc123");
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
        assertEquals("/dde/gateway/user/{userId}", view.getGatewayUrl());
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
}
