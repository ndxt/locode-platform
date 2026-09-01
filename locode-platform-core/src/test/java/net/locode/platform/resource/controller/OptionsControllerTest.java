package net.locode.platform.resource.controller;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.certification.ApiClientAuthenticationContext;
import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.resource.dto.OptionQueryRequest;
import net.locode.platform.resource.service.OptionQueryManager;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dto.ApiClientPrincipal;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.same;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class OptionsControllerTest {

    @Mock
    private OptionQueryManager optionQueryManager;

    @Mock
    private UserUnitDao userUnitDao;

    @Mock
    private ApplicationManager applicationManager;

    private OptionsController controller;

    @BeforeEach
    void setUp() {
        controller = new OptionsController();
        ReflectionTestUtils.setField(controller, "optionQueryManager", optionQueryManager);
        ReflectionTestUtils.setField(controller, "userUnitDao", userUnitDao);
        ReflectionTestUtils.setField(controller, "applicationManager", applicationManager);
    }

    @Test
    void patUsesAuthorizedApplicationTenantInsteadOfAmbiguousTenantList() {
        MockHttpServletRequest request = patRequest("developer-1");
        OptionQueryRequest query = query(" app-a ");
        ApplicationInfo application = application("app-a", "tenant-a");
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application);

        controller.queryOptions(query, request);

        verify(applicationManager).checkApplicationDeveloper(application, "developer-1");
        verify(optionQueryManager).queryOptions(eq("tenant-a"), anyString(), same(query));
        verifyNoInteractions(userUnitDao);
    }

    @Test
    void sessionUsesAuthorizedApplicationTenantBeforeLoginTenant() {
        MockHttpServletRequest request = sessionRequest("developer-1", "login-tenant");
        OptionQueryRequest query = query("app-a");
        ApplicationInfo application = application("app-a", "tenant-a");
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application);

        controller.queryOptions(query, request);

        verify(applicationManager).checkApplicationDeveloper(application, "developer-1");
        verify(optionQueryManager).queryOptions(eq("tenant-a"), anyString(), same(query));
        verifyNoInteractions(userUnitDao);
    }

    @Test
    void patCannotUseApplicationWithoutDeveloperPermission() {
        MockHttpServletRequest request = patRequest("outsider");
        OptionQueryRequest query = query("app-a");
        ApplicationInfo application = application("app-a", "tenant-a");
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application);
        doThrow(new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "无应用权限"))
                .when(applicationManager).checkApplicationDeveloper(application, "outsider");

        assertThrows(ObjectException.class, () -> controller.queryOptions(query, request));

        verify(optionQueryManager, never()).queryOptions(anyString(), anyString(), same(query));
        verifyNoInteractions(userUnitDao);
    }

    @Test
    void m2mUsesApplicationTenantWhenAudienceAndTenantBothMatch() {
        MockHttpServletRequest request = m2mRequest("app-a", "tenant-a");
        OptionQueryRequest query = query("app-a");
        ApplicationInfo application = application("app-a", "tenant-a");
        when(applicationManager.getApplicationInfoById("app-a")).thenReturn(application);

        controller.queryOptions(query, request);

        verify(applicationManager, never()).checkApplicationDeveloper(application, "m2mApi:client-1");
        verify(optionQueryManager).queryOptions(eq("tenant-a"), anyString(), same(query));
        verifyNoInteractions(userUnitDao);
    }

    @Test
    void m2mRejectsApplicationOutsideSignedAudience() {
        MockHttpServletRequest request = m2mRequest("app-b", "tenant-a");
        OptionQueryRequest query = query("app-a");
        when(applicationManager.getApplicationInfoById("app-a"))
                .thenReturn(application("app-a", "tenant-a"));

        assertThrows(ObjectException.class, () -> controller.queryOptions(query, request));

        verify(optionQueryManager, never()).queryOptions(anyString(), anyString(), same(query));
        verifyNoInteractions(userUnitDao);
    }

    @Test
    void m2mRejectsApplicationFromDifferentTenant() {
        MockHttpServletRequest request = m2mRequest("app-a", "tenant-b");
        OptionQueryRequest query = query("app-a");
        when(applicationManager.getApplicationInfoById("app-a"))
                .thenReturn(application("app-a", "tenant-a"));

        assertThrows(ObjectException.class, () -> controller.queryOptions(query, request));

        verify(optionQueryManager, never()).queryOptions(anyString(), anyString(), same(query));
        verifyNoInteractions(userUnitDao);
    }

    @Test
    void missingApplicationIsRejectedBeforeQueryingOptions() {
        MockHttpServletRequest request = patRequest("developer-1");
        OptionQueryRequest query = query("missing-app");

        assertThrows(ObjectException.class, () -> controller.queryOptions(query, request));

        verify(applicationManager, never()).checkApplicationDeveloper(
                any(ApplicationInfo.class), anyString());
        verify(optionQueryManager, never()).queryOptions(anyString(), anyString(), same(query));
        verifyNoInteractions(userUnitDao);
    }

    @Test
    void requestWithoutApplicationKeepsSessionTenantResolution() {
        MockHttpServletRequest request = sessionRequest("user-1", "tenant-a");
        OptionQueryRequest query = query(null);

        try (MockedStatic<SecurityMetadata> security = mockStatic(SecurityMetadata.class)) {
            controller.queryOptions(query, request);

            security.verify(() -> SecurityMetadata.assertTenantUser("tenant-a", "user-1"));
        }

        verify(optionQueryManager).queryOptions(eq("tenant-a"), anyString(), same(query));
        verifyNoInteractions(applicationManager, userUnitDao);
    }

    @Test
    void requestWithoutApplicationKeepsPatUniqueTenantFallback() {
        MockHttpServletRequest request = patRequest("developer-1");
        OptionQueryRequest query = query(null);
        when(userUnitDao.listUserTenantCodes("developer-1")).thenReturn(List.of("tenant-a"));

        controller.queryOptions(query, request);

        verify(optionQueryManager).queryOptions(eq("tenant-a"), anyString(), same(query));
        verifyNoInteractions(applicationManager);
    }

    @Test
    void requestWithoutApplicationKeepsPatAmbiguousTenantFailure() {
        MockHttpServletRequest request = patRequest("developer-1");
        OptionQueryRequest query = query(null);
        when(userUnitDao.listUserTenantCodes("developer-1"))
                .thenReturn(List.of("tenant-a", "tenant-b"));

        assertThrows(ObjectException.class, () -> controller.queryOptions(query, request));

        verify(optionQueryManager, never()).queryOptions(anyString(), anyString(), same(query));
        verifyNoInteractions(applicationManager);
    }

    private static OptionQueryRequest query(String applicationId) {
        OptionQueryRequest query = new OptionQueryRequest();
        query.setSource("dictionary");
        query.setCatalogCode("status");
        query.setApplicationId(applicationId);
        return query;
    }

    private static ApplicationInfo application(String applicationId, String topUnit) {
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId(applicationId);
        application.setTopUnit(topUnit);
        return application;
    }

    private static MockHttpServletRequest patRequest(String userCode) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        UserInfo user = new UserInfo();
        user.setUserCode(userCode);
        McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal();
        principal.setUserInfo(user);
        McpAccessTokenAuthenticationContext.setPrincipal(request, principal);
        return request;
    }

    private static MockHttpServletRequest sessionRequest(String userCode, String topUnit) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        UserInfo user = new UserInfo();
        user.setUserCode(userCode);
        LoginInfo loginInfo = new LoginInfo();
        loginInfo.setUserCode(userCode);
        loginInfo.setTopUnit(topUnit);
        request.getSession().setAttribute("userInfo", user);
        request.getSession().setAttribute("loginInfo", loginInfo);
        return request;
    }

    private static MockHttpServletRequest m2mRequest(String applicationId, String topUnit) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        ApiClientPrincipal principal = new ApiClientPrincipal();
        principal.setClientId("client-1");
        principal.setClientName("测试客户端");
        principal.setApplicationId(applicationId);
        principal.setTopUnit(topUnit);
        ApiClientAuthenticationContext.setPrincipal(request, principal);
        return request;
    }
}
