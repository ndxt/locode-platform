package net.locode.platform.framework.filter;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.support.spring6.http.converter.FastJsonHttpMessageConverter;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.controller.ApplicationController;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.controller.WrapUpResponseBodyReturnValueHandler;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.McpAccessTokenManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerAdapter;

import java.util.ArrayList;

/** Real MVC mapping and PAT filter; token authentication and application authorization are mocked. */
class ApplicationResourceDirectoryControllerMcpTest {
    private static final String ROUTE = "/apis/app/info/resources/services/app-1";
    private static final String DICTIONARY_ROUTE = "/apis/app/info/resources/dictionaries/app-1";
    private static final String FIXTURE_TOKEN = "loc_pat_test.resource_directory_contract";

    private MockMvc mvc;
    private McpAccessTokenManager tokens;
    private ApplicationManager applications;

    @BeforeEach
    void setup() {
        tokens = Mockito.mock(McpAccessTokenManager.class);
        applications = Mockito.mock(ApplicationManager.class);
        UserInfo user = new UserInfo();
        user.setUserCode("user-1");
        McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal();
        principal.setUserInfo(user);
        Mockito.when(tokens.authenticate(Mockito.anyString(), Mockito.any())).thenReturn(principal);
        ApplicationController controller = new ApplicationController();
        ReflectionTestUtils.setField(controller, "applicationManager", applications);
        var converter = new FastJsonHttpMessageConverter();
        mvc = MockMvcBuilders.standaloneSetup(controller)
                .setMessageConverters(converter)
                .addFilters(new McpAccessTokenAuthenticationFilter(tokens)).build();
        RequestMappingHandlerAdapter adapter = mvc.getDispatcherServlet().getWebApplicationContext()
                .getBean(RequestMappingHandlerAdapter.class);
        var handlers = new ArrayList<>(adapter.getReturnValueHandlers());
        handlers.add(0, new WrapUpResponseBodyReturnValueHandler(converter));
        adapter.setReturnValueHandlers(handlers);
    }

    @Test
    void nativeDirectoryMappingAuthenticatesAndChecksTheBoundApplicationBeforeQuerying() throws Exception {
        Mockito.when(applications.listApplicationDataServices(Mockito.eq("app-1"),
                Mockito.eq("D"), Mockito.any(PageDesc.class))).thenAnswer(call -> {
            PageDesc page = call.getArgument(2);
            page.setTotalRows(1);
            return JSONArray.of(JSONObject.of("serviceId", "db-1", "serviceType", "D", "topUnit", "tenant-1"));
        });
        MvcResult result = mvc.perform(MockMvcRequestBuilders.get(ROUTE).contextPath("/apis")
                .param("serviceType", "D").param("pageNo", "1").param("pageSize", "100")
                .header("Authorization", "Bearer " + FIXTURE_TOKEN)).andReturn();
        Assertions.assertEquals(200, result.getResponse().getStatus());
        HandlerMethod handler = Assertions.assertInstanceOf(HandlerMethod.class, result.getHandler());
        Assertions.assertEquals(ApplicationController.class, handler.getBeanType());
        Assertions.assertEquals("listApplicationDataServices", handler.getMethod().getName());
        JSONObject body = JSON.parseObject(result.getResponse().getContentAsString());
        Assertions.assertEquals(0, body.getIntValue("code"));
        JSONObject data = body.getJSONObject("data");
        Assertions.assertEquals("db-1", data.getJSONArray("objList").getJSONObject(0).getString("serviceId"));
        Assertions.assertEquals(1, data.getJSONObject("pageDesc").getIntValue("totalRows"));
        ArgumentCaptor<PageDesc> page = ArgumentCaptor.forClass(PageDesc.class);
        InOrder order = Mockito.inOrder(tokens, applications);
        order.verify(tokens).authenticate(Mockito.eq(FIXTURE_TOKEN), Mockito.any());
        order.verify(applications).checkApplicationDeveloper("app-1", "user-1");
        order.verify(applications).listApplicationDataServices(Mockito.eq("app-1"), Mockito.eq("D"), page.capture());
        order.verifyNoMoreInteractions();
        Assertions.assertEquals(1, page.getValue().getPageNo());
        Assertions.assertEquals(100, page.getValue().getPageSize());
        Assertions.assertNull(result.getRequest().getSession(false));
    }

    @Test
    void dictionaryDirectoryDistinguishesLoginSessionFromDevelopmentToken() throws Exception {
        Mockito.when(applications.listApplicationDataCatalogs(Mockito.eq("app-1"), Mockito.eq("user-1"),
                Mockito.anyBoolean(), Mockito.any(PageDesc.class))).thenReturn(new JSONArray());
        UserInfo user = new UserInfo();
        user.setUserCode("user-1");
        LoginInfo login = new LoginInfo();
        login.setTopUnit("login-tenant");
        mvc.perform(MockMvcRequestBuilders.get(DICTIONARY_ROUTE).contextPath("/apis")
                .sessionAttr("userInfo", user).sessionAttr("loginInfo", login)
                .param("topUnit", "client-tenant")).andReturn();
        Mockito.verify(applications).listApplicationDataCatalogs(Mockito.eq("app-1"),
                Mockito.eq("user-1"), Mockito.eq(true), Mockito.any(PageDesc.class));
        MvcResult pat = mvc.perform(MockMvcRequestBuilders.get(DICTIONARY_ROUTE).contextPath("/apis")
                .header("Authorization", "Bearer " + FIXTURE_TOKEN)).andReturn();
        Mockito.verify(tokens).authenticate(Mockito.eq(FIXTURE_TOKEN), Mockito.any());
        Mockito.verify(applications).listApplicationDataCatalogs(Mockito.eq("app-1"),
                Mockito.eq("user-1"), Mockito.eq(false), Mockito.any(PageDesc.class));
        Assertions.assertNull(pat.getRequest().getSession(false));
    }

    @Test
    void dictionaryDirectoryRequiresAnAuthenticatedUser() throws Exception {
        MvcResult result = mvc.perform(MockMvcRequestBuilders.get(DICTIONARY_ROUTE)
                .contextPath("/apis").param("topUnit", "client-tenant")).andReturn();
        Assertions.assertEquals(401, result.getResponse().getStatus());
        Mockito.verifyNoInteractions(tokens, applications);
    }

    @Test
    void downstreamApplicationDenialStopsResourceQueryAfterPatAuthentication() throws Exception {
        Mockito.doThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "native denied"))
                .when(applications).checkApplicationDeveloper("app-1", "user-1");
        MvcResult result = mvc.perform(MockMvcRequestBuilders.get(ROUTE).contextPath("/apis")
                .param("serviceType", "D").param("pageNo", "1").param("pageSize", "100")
                .header("Authorization", "Bearer " + FIXTURE_TOKEN)).andReturn();
        JSONObject body = JSON.parseObject(result.getResponse().getContentAsString());
        Assertions.assertEquals(ObjectException.DATA_VALIDATE_ERROR, body.getIntValue("code"));
        Mockito.verify(tokens).authenticate(Mockito.eq(FIXTURE_TOKEN), Mockito.any());
        Mockito.verify(applications).checkApplicationDeveloper("app-1", "user-1");
        Mockito.verifyNoMoreInteractions(tokens, applications);
        Assertions.assertNull(result.getRequest().getSession(false));
    }

    @Test
    void obsoleteDirectoryAndDirectoryPostRemainOutsidePatScope() throws Exception {
        MvcResult obsolete = mvc.perform(MockMvcRequestBuilders
                .get("/apis/app/resources/services/app-1").contextPath("/apis")
                .header("Authorization", "Bearer " + FIXTURE_TOKEN)).andReturn();
        MvcResult post = mvc.perform(MockMvcRequestBuilders.post(ROUTE).contextPath("/apis")
                .header("Authorization", "Bearer " + FIXTURE_TOKEN)).andReturn();
        for (MvcResult result : new MvcResult[]{obsolete, post}) {
            Assertions.assertEquals(403, result.getResponse().getStatus());
            Assertions.assertNull(result.getHandler());
            Assertions.assertEquals("insufficient_scope", JSON.parseObject(
                    result.getResponse().getContentAsString()).getString("error"));
            Assertions.assertNull(result.getRequest().getSession(false));
        }
        Mockito.verifyNoInteractions(tokens, applications);
    }
}
