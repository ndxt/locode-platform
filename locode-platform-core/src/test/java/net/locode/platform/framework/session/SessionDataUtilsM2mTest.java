package net.locode.platform.framework.session;

import net.locode.platform.framework.certification.ApiClientAuthenticationContext;
import net.locode.platform.framework.certification.JwtTokenServiceTest;
import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class SessionDataUtilsM2mTest {

    @Test
    void requestScopedApiClientTakesPriorityWithoutReplacingSession() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        UserInfo sessionUser = new UserInfo();
        sessionUser.setUserCode("user-1");
        SessionDataUtils.setSessionUser(request, sessionUser);
        ApiClientAuthenticationContext.setPrincipal(request, JwtTokenServiceTest.principal());

        UserInfo current = SessionDataUtils.getSessionUser(request);

        Assertions.assertEquals("m2mApi:client-1", current.getUserCode());
        Assertions.assertEquals("user-1",
                ((UserInfo) request.getSession().getAttribute("userInfo")).getUserCode());
    }

    @Test
    void existingSessionBehaviorIsUnchangedWithoutBearerIdentity() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        UserInfo sessionUser = new UserInfo();
        sessionUser.setUserCode("user-1");
        SessionDataUtils.setSessionUser(request, sessionUser);

        Assertions.assertEquals("user-1", SessionDataUtils.getSessionUserCode(request));
    }

    @Test
    void apiClientIdentityDoesNotCreateHttpSession() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        ApiClientAuthenticationContext.setPrincipal(request, JwtTokenServiceTest.principal());

        Assertions.assertEquals("m2mApi:client-1",
                SessionDataUtils.getSessionUserCode(request));
        Assertions.assertNull(SessionDataUtils.getSessionLoginInfo(request));
        Assertions.assertNull(request.getSession(false));
    }

    @Test
    void mcpPatUsesRealUserWithoutCreatingHttpSession() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        UserInfo userInfo = new UserInfo();
        userInfo.setUserCode("user-pat");
        userInfo.setUserName("PAT用户");
        userInfo.setUserPin("sensitive");
        McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal();
        principal.setTokenId("token-1");
        principal.setUserInfo(userInfo);
        McpAccessTokenAuthenticationContext.setPrincipal(request, principal);

        UserInfo current = SessionDataUtils.getSessionUser(request);

        Assertions.assertEquals("user-pat", current.getUserCode());
        Assertions.assertNull(current.getUserPin());
        Assertions.assertNull(SessionDataUtils.getSessionLoginInfo(request));
        Assertions.assertNull(request.getSession(false));
    }
}
