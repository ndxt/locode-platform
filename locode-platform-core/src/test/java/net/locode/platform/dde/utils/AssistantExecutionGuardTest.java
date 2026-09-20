package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.po.OptApiInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class AssistantExecutionGuardTest {
    private OptApiInfo api() {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("api"); api.setTopUnit("tenant"); api.setApplicationId("app");
        api.setTaskType("G");
        api.setExtProps(JSONObject.parseObject("{\"x-agent\":{\"execution\":{\"effect\":\"read\"}}}"));
        api.setDataOptDescJson(JSONObject.of("nodes", JSONObject.of("read", "select")));
        return api;
    }

    @Test
    void onlyMarkedCallsAreGuardedAndTheValidatedSnapshotIsIndependent() {
        OptApiInfo api = api();
        MockHttpServletRequest request = new MockHttpServletRequest();
        Assertions.assertSame(api, AssistantExecutionGuard.prepare(api, ConstantValue.RUN_TYPE_NORMAL, request));
        JSONObject row = (JSONObject) JSON.toJSON(api);
        request.addHeader(AssistantExecutionGuard.DEFINITION_HEADER, ApiDefinitionDigest.compute(row));
        OptApiInfo snapshot = (OptApiInfo) AssistantExecutionGuard.prepare(api, ConstantValue.RUN_TYPE_NORMAL, request);
        api.getDataOptDescJson().put("nodes", "changed-after-check");
        Assertions.assertNotSame(api, snapshot);
        Assertions.assertInstanceOf(JSONObject.class, snapshot.getDataOptDescJson().get("nodes"));
        Assertions.assertThrows(ObjectException.class,
            () -> AssistantExecutionGuard.prepare(api, ConstantValue.RUN_TYPE_NORMAL, request));
    }

    @Test
    void jdbcBooleanRepresentationMatchesEntityAndWriteOrAsyncCallsAreRejected() {
        OptApiInfo api = api(); api.setExitWhenError(true); api.setAsyncRun(false);
        JSONObject entity = (JSONObject) JSON.toJSON(api);
        JSONObject jdbc = JSON.parseObject(entity.toJSONString());
        jdbc.put("exitWhenError", "T"); jdbc.put("asyncRun", "F");
        Assertions.assertEquals(ApiDefinitionDigest.compute(entity), ApiDefinitionDigest.compute(jdbc));
        for (String effect : new String[]{"write", "unknown", "read"}) {
            api.getExtProps().getJSONObject("x-agent").getJSONObject("execution").put("effect", effect);
            api.setAsyncRun("read".equals(effect));
            MockHttpServletRequest request = new MockHttpServletRequest();
            request.addHeader(AssistantExecutionGuard.DEFINITION_HEADER,
                ApiDefinitionDigest.compute((JSONObject) JSON.toJSON(api)));
            Assertions.assertThrows(ObjectException.class,
                () -> AssistantExecutionGuard.prepare(api, ConstantValue.RUN_TYPE_NORMAL, request));
        }
    }
}
