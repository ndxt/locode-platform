package net.locode.platform.dde.controller;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.application.service.ResourceIdentityManager;
import net.locode.platform.system.po.UserInfo;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import java.util.Locale;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.dde.service.impl.OptApiInfoCache;
import net.locode.platform.dde.utils.ConstantValue;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.List;

class RecycledApiExecutionTest {
    @org.junit.jupiter.api.Test
    void assistantExecutionUsesTheCheckedSnapshotEvenIfPublicationChangesAfterValidation() {
        OptApiInfo published = new OptApiInfo();
        published.setOptApiId("api"); published.setApplicationId("app");
        published.setTaskType(ConstantValue.TASK_TYPE_GET);
        published.setExtProps(com.alibaba.fastjson2.JSONObject.parseObject(
            "{\"x-agent\":{\"execution\":{\"effect\":\"read\"}}}"));
        published.setDataOptDescJson(com.alibaba.fastjson2.JSONObject.of("version", "checked"));
        DoApiController controller = new DoApiController() {
            @Override protected void judgePower(String unit, IOptApiInfo api, UserInfo user, HttpServletRequest request) {
                Assertions.assertSame(published, api);
            }
            @Override protected DataOptContext makeDataOptContext(UserInfo user, IOptApiInfo api, String runType,
                    String taskType, List<String> params, HttpServletRequest request) {
                Assertions.assertNotSame(published, api);
                published.getDataOptDescJson().put("version", "republished");
                return new DataOptContext(Locale.ROOT);
            }
        };
        controller.optApiInfoCache = Mockito.mock(OptApiInfoCache.class);
        controller.runOptApi = Mockito.mock(RunOptApi.class);
        Mockito.when(controller.optApiInfoCache.get("api")).thenReturn(published);
        Mockito.when(controller.runOptApi.callOptApi(Mockito.any(), Mockito.any())).thenAnswer(invocation -> {
            OptApiInfo executed = invocation.getArgument(0);
            Assertions.assertEquals("checked", executed.getDataOptDescJson().getString("version"));
            throw new IllegalStateException("execution reached");
        });
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader(net.locode.platform.dde.utils.AssistantExecutionGuard.DEFINITION_HEADER,
            net.locode.platform.dde.utils.ApiDefinitionDigest.compute(
                (com.alibaba.fastjson2.JSONObject) com.alibaba.fastjson2.JSON.toJSON(published)));
        Assertions.assertThrows(IllegalStateException.class, () -> controller.returnObject("api",
            ConstantValue.RUN_TYPE_NORMAL, ConstantValue.TASK_TYPE_GET, List.of(), request, new MockHttpServletResponse()));
        Mockito.verify(controller.runOptApi).callOptApi(Mockito.any(), Mockito.any());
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
