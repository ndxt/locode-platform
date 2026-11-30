package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.dde.service.impl.ApiMetaDataServiceImpl;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

class ApiMetaControllerTest {
    private ApiMetaController controller;
    private ApiMetaDataServiceImpl service;
    private MockHttpServletRequest request;

    @BeforeEach
    void setUp() {
        controller = new ApiMetaController();
        service = Mockito.mock(ApiMetaDataServiceImpl.class);
        ReflectionTestUtils.setField(controller, "apiMetaDataService", service);
        request = new MockHttpServletRequest();
        UserInfo user = new UserInfo();
        user.setUserCode("applicant");
        request.getSession().setAttribute("userInfo", user);
        LoginInfo login = new LoginInfo();
        login.setTopUnit("tenant");
        request.getSession().setAttribute("loginInfo", login);
    }

    @Test
    void personalizedDiscoveryAndDetailsDisallowHttpCaching() {
        Mockito.when(service.listUserApis("tenant", "applicant", "app", null, null, null, null, null, 50))
            .thenReturn(JSONObject.of("apis", new JSONArray(), "hasMore", false));
        MockHttpServletResponse listResponse = new MockHttpServletResponse();
        controller.listUserTools("tenant", "app", null, null, null, null, "summary", null, 50,
            request, listResponse);
        Assertions.assertEquals("private, no-store", listResponse.getHeader("Cache-Control"));
        MockHttpServletResponse deniedResponse = new MockHttpServletResponse();
        Assertions.assertThrows(ObjectException.class,
            () -> controller.getUserTool("hidden", "full", "tenant", "app", request, deniedResponse));
        Assertions.assertEquals("private, no-store", deniedResponse.getHeader("Cache-Control"));
    }

    @Test
    void identityComesFromSessionAndToolUsesOwningTenant() {
        request.addHeader("x-user-code", "reviewer");
        OptApiInfoManager apiManager = Mockito.mock(OptApiInfoManager.class);
        ReflectionTestUtils.setField(controller, "optApiInfoManager", apiManager);
        OptApiInfo target = new OptApiInfo();
        target.setTopUnit("tool-tenant");
        Mockito.when(apiManager.getOptApiInfo("api")).thenReturn(target);
        Mockito.when(service.getUserApiById("tool-tenant", "applicant", null, "api"))
            .thenReturn(JSONObject.of("optApiId", "api", "taskType", "G"));
        JSONObject tool = controller.getUserTool("api", "full", null, null, request, new MockHttpServletResponse());
        Assertions.assertEquals("api", tool.getJSONObject("_meta").getString("optApiId"));
        Mockito.verify(service).getUserApiById("tool-tenant", "applicant", null, "api");
    }

    @Test
    void missingOrUnauthorizedIdsAreDeniedRatherThanReturningMetadata() {
        Assertions.assertThrows(ObjectException.class,
            () -> controller.getUserTool("hidden", "full", "tenant", "app", request, new MockHttpServletResponse()));
        Mockito.verify(service).getUserApiById("tenant", "applicant", "app", "hidden");
    }

    @Test
    void anonymousDetailRequestsNeverReachTheCatalogService() {
        Assertions.assertThrows(ObjectException.class,
            () -> controller.getUserTool("api", "full", "tenant", "app", new MockHttpServletRequest(), new MockHttpServletResponse()));
        Mockito.verifyNoInteractions(service);
    }

    @Test
    void outputOnlyDoesNotAccidentallyExposeTheFullInputContract() {
        JSONObject extProps = JSONObject.of("responses", JSONArray.of(JSONObject.of("statusCode", "200", "schema", JSONObject.of("type", "object"))));
        Mockito.when(service.getUserApiById("tenant", "applicant", "app", "api"))
            .thenReturn(JSONObject.of("optApiId", "api", "taskType", "G", "extProps", extProps));
        JSONObject result = controller.getUserTool("api", "output-only", "tenant", "app", request, new MockHttpServletResponse());
        Assertions.assertTrue(result.containsKey("outputSchema"));
        Assertions.assertFalse(result.containsKey("inputSchema"));
    }
}
