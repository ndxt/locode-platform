package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.service.ResourceIdentityManager;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.DataOptResult;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.dde.service.impl.OptApiInfoCache;
import net.locode.platform.dde.utils.ApiDefinitionDigest;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Locale;
import java.util.Date;

class RecycledApiExecutionTest {
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void publishedExecutionUsesTheCachedDefinitionAndExistingAuthorization(boolean allowed) {
        OptApiInfo published = new OptApiInfo();
        published.setOptApiId("api"); published.setApplicationId("app");
        published.setTaskType(ConstantValue.TASK_TYPE_GET);
        published.setDataOptDescJson(com.alibaba.fastjson2.JSONObject.of("version", "current"));
        DoApiController controller = new DoApiController() {
            @Override protected void judgePower(String unit, IOptApiInfo api, UserInfo user, HttpServletRequest request) {
                Assertions.assertSame(published, api);
                if (!allowed) throw new ObjectException(403, "forbidden");
            }
            @Override protected DataOptContext makeDataOptContext(UserInfo user, IOptApiInfo api, String runType,
                    String taskType, List<String> params, HttpServletRequest request) {
                Assertions.assertSame(published, api);
                return new DataOptContext(Locale.ROOT);
            }
        };
        controller.optApiInfoCache = Mockito.mock(OptApiInfoCache.class);
        controller.runOptApi = Mockito.mock(RunOptApi.class);
        Mockito.when(controller.optApiInfoCache.get("api")).thenReturn(published);
        Mockito.when(controller.runOptApi.callOptApi(Mockito.same(published), Mockito.any()))
            .thenThrow(new IllegalStateException("execution reached"));
        MockHttpServletRequest request = new MockHttpServletRequest();
        // An older client's execution marker has no special meaning on the ordinary DDE path.
        request.addHeader("X-Locode-Assistant-Definition", "obsolete-client-version");
        Class<? extends RuntimeException> expected = allowed ? IllegalStateException.class : ObjectException.class;
        Assertions.assertThrows(expected, () -> controller.returnObject("api",
            ConstantValue.RUN_TYPE_NORMAL, ConstantValue.TASK_TYPE_GET, List.of(), request, new MockHttpServletResponse()));
        Mockito.verify(controller.runOptApi, Mockito.times(allowed ? 1 : 0)).callOptApi(Mockito.same(published), Mockito.any());
    }

    @ParameterizedTest
    @ValueSource(strings = {"authorized", "denied", "changedGraph", "changedEffect", "async", "post", "disabled", "unpublished", "foreignOwner"})
    void pageQueryChecksTheActualAuthorizedExecutionSnapshot(String scenario) {
        OptApiInfo api = new OptApiInfo();
        api.setOptApiId("api");
        api.setApplicationId("app");
        api.setTopUnit("tenant");
        api.setPublishTime(new Date());
        api.setTaskType("G");
        api.setDataOptDescJson(JSONObject.of("nodes", List.of("read")));
        api.setExtProps(JSONObject.of("x-agent", JSONObject.of("execution", JSONObject.of("effect", "read"))));
        String expectedDigest = ApiDefinitionDigest.compute(api);
        switch (scenario) {
            case "changedGraph" -> api.setDataOptDescJson(JSONObject.of("nodes", List.of("new graph")));
            case "changedEffect" -> api.getExtProps().getJSONObject("x-agent").getJSONObject("execution").put("effect", "write");
            case "async" -> api.setAsyncRun(true);
            case "post" -> api.setTaskType("P");
            case "disabled" -> api.setOptStatus("F");
            case "unpublished" -> api.setPublishTime(null);
            case "foreignOwner" -> api.setTopUnit("other");
        }
        RunApiController controller = new RunApiController() {
            @Override protected void judgePower(String unit, IOptApiInfo snapshot, UserInfo user, HttpServletRequest request) {
                Assertions.assertSame(api, snapshot);
                if ("denied".equals(scenario)) throw new ObjectException(403, "forbidden");
            }
            @Override protected DataOptContext makeDataOptContext(UserInfo user, IOptApiInfo snapshot, String mode,
                    String method, List<String> params, HttpServletRequest request) {
                Assertions.assertSame(api, snapshot);
                return new DataOptContext(Locale.ROOT);
            }
        };
        controller.optApiInfoCache = Mockito.mock(OptApiInfoCache.class);
        controller.runOptApi = Mockito.mock(RunOptApi.class);
        Mockito.when(controller.optApiInfoCache.get("api")).thenReturn(api);
        Mockito.when(controller.runOptApi.callOptApi(Mockito.same(api), Mockito.any())).thenReturn(new DataOptResult());
        ReflectionTestUtils.setField(controller, "resourceIdentityManager", new ResourceIdentityManager());
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/dde/run/api");
        request.addHeader(ResourceIdentityManager.APPLICATION_HEADER, "app");
        request.addHeader(ResourceIdentityManager.KIND_HEADER, "resource");
        request.addHeader(DoApiController.EXPECTED_API_DIGEST_HEADER, expectedDigest);
        if ("authorized".equals(scenario)) {
            Assertions.assertDoesNotThrow(() -> controller.runGetTaskExchange("api", request, new MockHttpServletResponse()));
            Mockito.verify(controller.runOptApi).callOptApi(Mockito.same(api), Mockito.any());
        } else {
            ObjectException error = Assertions.assertThrows(ObjectException.class,
                () -> controller.runGetTaskExchange("api", request, new MockHttpServletResponse()));
            Assertions.assertEquals("denied".equals(scenario) ? 403 : 409, error.getExceptionCode());
            Mockito.verifyNoInteractions(controller.runOptApi);
        }
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void aliasesKeepTargetAuthorizationAndNeverRetryBusinessExecution(boolean allowed) throws Exception {
        DoApiController controller = new DoApiController() {
            @Override protected void judgeDraftPower(String unit, IOptApiInfo api, UserInfo user, HttpServletRequest request) {
                Assertions.assertEquals("artifact-api", api.getOptApiId());
                Assertions.assertEquals("app", api.getApplicationId());
                if (!allowed) throw new ObjectException(403, "forbidden");
            }
            @Override protected DataOptContext makeDataOptContext(UserInfo user, IOptApiInfo api, String runType,
                    String taskType, List<String> params, HttpServletRequest request) {
                return new DataOptContext(Locale.ROOT);
            }
        };
        ResourceIdentityManager identities = Mockito.mock(ResourceIdentityManager.class);
        ReflectionTestUtils.setField(controller, "resourceIdentityManager", identities);
        controller.optApiInfoManager = Mockito.mock(OptApiInfoManager.class);
        controller.optApiInfoCache = Mockito.mock(OptApiInfoCache.class);
        controller.runOptApi = Mockito.mock(RunOptApi.class);
        OptApiDraft draft = new OptApiDraft();
        draft.setOptApiId("artifact-api"); draft.setApplicationId("app"); draft.setDeleted(false);
        draft.setTaskType(ConstantValue.TASK_TYPE_GET);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader(ResourceIdentityManager.APPLICATION_HEADER, "app");
        Mockito.when(identities.resolve(request, "api", "node-api")).thenReturn("artifact-api");
        Mockito.when(controller.optApiInfoManager.getOptApiDraft("artifact-api")).thenReturn(draft);
        Mockito.when(controller.runOptApi.callOptApi(Mockito.same(draft), Mockito.any()))
            .thenThrow(new IllegalStateException("business failure"));
        Class<? extends RuntimeException> expected = allowed ? IllegalStateException.class : ObjectException.class;
        Assertions.assertThrows(expected,
            () -> controller.returnObject("node-api", ConstantValue.RUN_TYPE_DEBUG, ConstantValue.TASK_TYPE_GET,
                List.of(), request, new MockHttpServletResponse()));
        Mockito.verify(controller.runOptApi, Mockito.times(allowed ? 1 : 0)).callOptApi(Mockito.same(draft), Mockito.any());
        Mockito.verify(controller.optApiInfoManager, Mockito.never()).getOptApiDraft("node-api");
        Mockito.verifyNoInteractions(controller.optApiInfoCache);
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void recycledPublishedAndDraftApisCannotExecute(boolean draft) {
        DoApiController controller = new DoApiController() {};
        controller.optApiInfoManager = Mockito.mock(OptApiInfoManager.class);
        controller.optApiInfoCache = Mockito.mock(OptApiInfoCache.class);
        controller.runOptApi = Mockito.mock(RunOptApi.class);
        OptApiDraft apiDraft = new OptApiDraft();
        apiDraft.setDeleted(true);
        apiDraft.setTaskType(ConstantValue.TASK_TYPE_GET);
        OptApiInfo api = new OptApiInfo();
        api.setDeleted(true);
        api.setTaskType(ConstantValue.TASK_TYPE_GET);
        Mockito.when(controller.optApiInfoManager.getOptApiDraft("api")).thenReturn(apiDraft);
        Mockito.when(controller.optApiInfoCache.get("api")).thenReturn(api);
        ObjectException error = Assertions.assertThrows(ObjectException.class, () -> controller.returnObject("api",
            draft ? ConstantValue.RUN_TYPE_DEBUG : ConstantValue.RUN_TYPE_NORMAL,
            ConstantValue.TASK_TYPE_GET, List.of(), new MockHttpServletRequest(), new MockHttpServletResponse()));
        Assertions.assertTrue(error.getMessage().contains("回收站"));
        Mockito.verifyNoInteractions(controller.runOptApi);
    }
}
