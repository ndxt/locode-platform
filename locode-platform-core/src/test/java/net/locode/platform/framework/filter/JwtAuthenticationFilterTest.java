package net.locode.platform.framework.filter;

import net.locode.platform.framework.certification.ApiClientAuthenticationContext;
import net.locode.platform.framework.certification.JwtTokenService;
import net.locode.platform.framework.certification.JwtTokenServiceTest;
import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class JwtAuthenticationFilterTest {

    @Test
    void acceptValidBearerOnGatewayPath() throws Exception {
        JwtTokenService service = JwtTokenServiceTest.createService("locode-test");
        String token = service.issueToken(JwtTokenServiceTest.principal());
        JwtAuthenticationFilter filter = new JwtAuthenticationFilter(service, "/dde/gateway");
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/apis/dde/gateway/app-1/orders");
        request.setContextPath("/apis");
        request.addHeader("Authorization", "Bearer " + token);
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertNotNull(ApiClientAuthenticationContext.getPrincipal(request));
    }

    @Test
    void rejectBearerOutsideGatewayPath() throws Exception {
        JwtTokenService service = JwtTokenServiceTest.createService("locode-test");
        String token = service.issueToken(JwtTokenServiceTest.principal());
        JwtAuthenticationFilter filter = new JwtAuthenticationFilter(service, "/dde/gateway");
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/apis/sys/user/list");
        request.setContextPath("/apis");
        request.addHeader("Authorization", "Bearer " + token);
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(403, response.getStatus());
        Assertions.assertEquals("Bearer error=\"insufficient_scope\"",
                response.getHeader("WWW-Authenticate"));
        Assertions.assertNull(ApiClientAuthenticationContext.getPrincipal(request));
    }

    @Test
    void rejectInvalidBearerWithStandardChallenge() throws Exception {
        JwtAuthenticationFilter filter = new JwtAuthenticationFilter(
                JwtTokenServiceTest.createService("locode-test"), "/dde/gateway");
        MockHttpServletRequest request = new MockHttpServletRequest(
                "GET", "/apis/dde/gateway/app-1/orders");
        request.setContextPath("/apis");
        request.addHeader("Authorization", "Bearer invalid-token");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(401, response.getStatus());
        Assertions.assertEquals("Bearer error=\"invalid_token\"",
                response.getHeader("WWW-Authenticate"));
    }

    @Test
    void passThroughWithoutBearer() throws Exception {
        JwtAuthenticationFilter filter = new JwtAuthenticationFilter(
                JwtTokenServiceTest.createService("locode-test"), "/dde/gateway");
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/apis/sys/auth/currentUser");
        request.setContextPath("/apis");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(200, response.getStatus());
    }

    @Test
    void passThroughWhenMcpPatAlreadyAuthenticated() throws Exception {
        JwtAuthenticationFilter filter = new JwtAuthenticationFilter(
                JwtTokenServiceTest.createService("locode-test"), "/dde/gateway");
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/apis/app/module/list/app-1");
        request.setContextPath("/apis");
        request.addHeader("Authorization", "Bearer loc_pat_token.secret");
        McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal();
        UserInfo userInfo = new UserInfo();
        userInfo.setUserCode("user-1");
        principal.setUserInfo(userInfo);
        McpAccessTokenAuthenticationContext.setPrincipal(request, principal);
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertNull(ApiClientAuthenticationContext.getPrincipal(request));
    }
}
