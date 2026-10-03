package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.impl.OptApiInfoCache;
import net.locode.platform.dde.utils.ConstantValue;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class ApiFakeControllerTest {
    @Test
    void responseContainsLiteralNullsAndEvaluatedTemplatesWithoutExecutingBusinessApi() throws Exception {
        OptApiInfo info = new OptApiInfo();
        info.setOptApiId("fake-test-api");
        info.setTaskType(ConstantValue.TASK_TYPE_POST);
        info.setTopUnit("fake-test-tenant");
        info.setFakeData("""
            {"id":"1","flowInstId":null,"decision":null,"reviewedAt":null,
             "nested":{"decision":null},"array":[null,{"decision":null}],"quantity":"=quantity"}
            """);
        ApiFakeController controller = Mockito.spy(new ApiFakeController());
        controller.optApiInfoCache = Mockito.mock(OptApiInfoCache.class);
        controller.runOptApi = Mockito.mock(RunOptApi.class);
        Mockito.when(controller.optApiInfoCache.get(info.getOptApiId())).thenReturn(info);
        DataOptContext context = Mockito.mock(DataOptContext.class);
        Mockito.when(context.toJSONObject()).thenReturn(JSONObject.of("quantity", 5));
        MockHttpServletRequest request = new MockHttpServletRequest();
        MockHttpServletResponse response = new MockHttpServletResponse();
        Mockito.doNothing().when(controller).judgePower(info.getTopUnit(), info, null, request);
        Mockito.doReturn(context).when(controller).makeDataOptContext(null, info,
                ConstantValue.RUN_TYPE_NORMAL, ConstantValue.TASK_TYPE_POST, null, request);

        controller.returnFakeData(info.getOptApiId(), ConstantValue.TASK_TYPE_POST, null, request, response);

        JSONObject payload = JSON.parseObject(response.getContentAsString());
        Assertions.assertEquals(200, response.getStatus());
        for (String field : new String[]{"flowInstId", "decision", "reviewedAt"}) {
            Assertions.assertTrue(payload.containsKey(field));
            Assertions.assertNull(payload.get(field));
        }
        Assertions.assertTrue(payload.getJSONObject("nested").containsKey("decision"));
        Assertions.assertEquals(2, payload.getJSONArray("array").size());
        Assertions.assertNull(payload.getJSONArray("array").get(0));
        Assertions.assertTrue(payload.getJSONArray("array").getJSONObject(1).containsKey("decision"));
        Assertions.assertEquals(5, payload.getIntValue("quantity"));
        Mockito.verify(controller).judgePower(info.getTopUnit(), info, null, request);
        Mockito.verifyNoInteractions(controller.runOptApi);
    }
}
