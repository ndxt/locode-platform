package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.dto.ApiDocView;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class PostmanCollectionExporterTest {
    @Test
    void assembledScopedGatewayUrlIsExportedWithoutRemovingOrAddingApplicationSegments() {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("orders-api");
        api.setApplicationId("AppCase");
        api.setTaskType("G");
        api.setRouteUrl("/appcase/orders");
        ApiDocView view = ApiDocAssembler.buildApiDoc(api, null, null);
        JSONObject request = PostmanCollectionExporter.buildSingleCollection(view)
            .getJSONArray("item").getJSONObject(0).getJSONObject("request");

        Assertions.assertEquals("GET", request.getString("method"));
        Assertions.assertEquals("/dde/gateway/AppCase/appcase/orders", request.getJSONObject("url").getString("raw"));
        Assertions.assertEquals(JSONArray.of("dde", "gateway", "AppCase", "appcase", "orders"),
            request.getJSONObject("url").getJSONArray("path"));
        Assertions.assertEquals("/appcase/orders", api.getRouteUrl());
    }

    @Test
    void routeLessDocumentStillExportsTheStableRunEndpoint() {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("orders-api");
        api.setApplicationId("AppCase");
        api.setTaskType("P");
        ApiDocView view = ApiDocAssembler.buildApiDoc(api, null, null);
        JSONObject request = PostmanCollectionExporter.buildSingleCollection(view)
            .getJSONArray("item").getJSONObject(0).getJSONObject("request");

        Assertions.assertEquals("POST", request.getString("method"));
        Assertions.assertNull(view.getGatewayUrl());
        Assertions.assertEquals("/dde/run/orders-api", request.getJSONObject("url").getString("raw"));
    }
}
