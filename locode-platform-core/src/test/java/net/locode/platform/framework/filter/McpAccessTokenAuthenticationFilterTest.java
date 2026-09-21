package net.locode.platform.framework.filter;

import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.system.dto.McpAccessTokenCreateRequest;
import net.locode.platform.system.dto.McpAccessTokenCreateResponse;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.dto.McpAccessTokenView;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.McpAccessTokenManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

class McpAccessTokenAuthenticationFilterTest {

    @Test
    void authenticatesBearerPatWithoutCreatingSession() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("GET", "/apis/app/module/list/app-1");
        request.addHeader("Authorization", "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertNotNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
        Assertions.assertNull(request.getSession(false));
        Assertions.assertEquals(1, manager.calls.get());
    }

    @Test
    void allowsApplicationDocumentSummaryReadForContextWithoutCreatingSession() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("GET", "/apis/app/document/list/app-1");
        request.addHeader("Authorization",
                "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertNotNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
        Assertions.assertNull(request.getSession(false));
        Assertions.assertEquals(1, manager.calls.get());
    }

    @Test
    void rejectsDocumentWritesAndPathsOutsideTheSummaryEndpoint() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"POST", "/apis/app/document/list/app-1"},
                {"PUT", "/apis/app/document/list/app-1"},
                {"PATCH", "/apis/app/document/list/app-1"},
                {"DELETE", "/apis/app/document/list/app-1"},
                {"GET", "/apis/app/document/list/"},
                {"GET", "/apis/app/document/list/app-1/extra"},
                {"GET", "/apis/app/document/listing/app-1"},
                {"GET", "/apis/app/document/doc-1"},
                {"POST", "/apis/app/document"},
                {"PUT", "/apis/app/document/test-stats/app-1/target-1"}
        };

        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization",
                    "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(request, response, new MockFilterChain());
            Assertions.assertEquals(403, response.getStatus(), item[0] + " " + item[1]);
            Assertions.assertNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
        }
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void allowsPostingApplicationResourceAssociationForPat() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("POST", "/apis/app/info/resources");
        request.addHeader("Authorization",
                "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertEquals(1, manager.calls.get());
    }

    @Test
    void rejectsOtherApplicationMutationsForPat() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"POST", "/apis/app/info"},
                {"PUT", "/apis/app/info"},
                {"DELETE", "/apis/app/info/resources/app-1/resource-1"},
                {"POST", "/apis/app/info/resources/extra"}
        };

        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization",
                    "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(request, response, new MockFilterChain());
            Assertions.assertEquals(403, response.getStatus(), item[0] + " " + item[1]);
        }
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void allowsPatchGatewayRunsWithinTheMcpScope() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("PATCH", "/apis/dde/run/api-1");
        request.addHeader("Authorization",
                "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertEquals(1, manager.calls.get());
    }

    @Test
    void allowsOnlyWorkspaceV2ReadAndCommitEndpointsForPat() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"GET", "/apis/app/workspace/app-1/snapshot"},
                {"GET", "/apis/app/workspace/app-1/changes"},
                {"POST", "/apis/app/workspace/app-1/contents:batch"},
                {"POST", "/apis/app/workspace/app-1/commit"}
        };

        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization",
                    "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(request, response, new MockFilterChain());
            Assertions.assertEquals(200, response.getStatus(), item[0] + " " + item[1]);
        }
        Assertions.assertEquals(requests.length, manager.calls.get());
    }

    @Test
    void rejectsWorkspaceModeWrongMethodsAndUnknownWorkspaceEndpointsForPat() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        String[][] requests = {
                {"POST", "/apis/app/workspace/app-1/mode"},
                {"POST", "/apis/app/workspace/app-1/snapshot"},
                {"GET", "/apis/app/workspace/app-1/commit"},
                {"DELETE", "/apis/app/workspace/app-1/changes"},
                {"GET", "/apis/app/workspace/app-1/unknown"},
                {"GET", "/apis/app/workspace/app-1/snapshot/extra"},
                {"GET", "/apis/app/workspace//snapshot"}
        };

        for (String[] item : requests) {
            MockHttpServletRequest request = request(item[0], item[1]);
            request.addHeader("Authorization",
                    "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(request, response, new MockFilterChain());
            Assertions.assertEquals(403, response.getStatus(), item[0] + " " + item[1]);
        }
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void passesExistingSessionHeaderWithoutCallingPatManager() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("GET", "/apis/sys/auth/currentUser");
        request.addHeader("x-auth-token", "6726b5d9-8905-4272-95ab-c9044fe8fd8a");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(200, response.getStatus());
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void passesCookieOnlyNoCredentialAndM2mRequestsWithoutCallingPatManager() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        List<MockHttpServletRequest> requests = List.of(
                request("GET", "/apis/sys/auth/currentUser"),
                requestWithHeader("Cookie", "SESSION=browser-session"),
                requestWithHeader("Authorization", "Bearer ordinary-m2m-jwt"));

        for (MockHttpServletRequest request : requests) {
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(request, response, new MockFilterChain());
            Assertions.assertEquals(200, response.getStatus());
            Assertions.assertNull(request.getSession(false));
        }
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void rejectsPatOutsideMcpScope() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("POST", "/apis/sys/mcp/tokens");
        request.addHeader("x-auth-token",
                "loc_pat_token1234567890.secret12345678901234567890123456789012");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(403, response.getStatus());
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void rejectsMixedPatAndSessionCredentials() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("GET", "/apis/sys/auth/currentUser");
        request.addHeader("Authorization",
                "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
        request.addHeader("x-auth-token", "6726b5d9-8905-4272-95ab-c9044fe8fd8a");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(400, response.getStatus());
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void rejectsPatTogetherWithBrowserCookies() throws Exception {
        StubManager manager = new StubManager();
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("GET", "/apis/sys/auth/currentUser");
        request.addHeader("Authorization",
                "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
        request.addHeader("Cookie", "SESSION=browser-session");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(400, response.getStatus());
        Assertions.assertEquals(0, manager.calls.get());
    }

    @Test
    void rejectsInvalidPatWithoutFallingBack() throws Exception {
        StubManager manager = new StubManager();
        manager.valid = false;
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("GET", "/apis/sys/auth/currentUser");
        request.addHeader("x-auth-token",
                "loc_pat_token1234567890.secret12345678901234567890123456789012");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        Assertions.assertEquals(401, response.getStatus());
        Assertions.assertNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
    }

    @Test
    void returns503ForPatWhenRedisIsUnavailableWithoutFallingBackOrCreatingSession()
            throws Exception {
        StubManager manager = new StubManager();
        manager.redisUnavailable = true;
        McpAccessTokenAuthenticationFilter filter = new McpAccessTokenAuthenticationFilter(manager);
        MockHttpServletRequest request = request("GET", "/apis/sys/auth/currentUser");
        request.addHeader("Authorization",
                "Bearer loc_pat_token1234567890.secret12345678901234567890123456789012");
        MockHttpServletResponse response = new MockHttpServletResponse();
        AtomicInteger chainCalls = new AtomicInteger();

        filter.doFilter(request, response, (req, res) -> chainCalls.incrementAndGet());

        Assertions.assertEquals(503, response.getStatus());
        Assertions.assertTrue(response.getContentAsString().contains("temporarily_unavailable"));
        Assertions.assertEquals(0, chainCalls.get());
        Assertions.assertNull(request.getSession(false));
        Assertions.assertNull(McpAccessTokenAuthenticationContext.getPrincipal(request));
    }

    private static MockHttpServletRequest request(String method, String uri) {
        MockHttpServletRequest request = new MockHttpServletRequest(method, uri);
        request.setContextPath("/apis");
        return request;
    }

    private static MockHttpServletRequest requestWithHeader(String name, String value) {
        MockHttpServletRequest request = request("GET", "/apis/sys/auth/currentUser");
        request.addHeader(name, value);
        return request;
    }

    private static class StubManager implements McpAccessTokenManager {

        private final AtomicInteger calls = new AtomicInteger();
        private boolean valid = true;
        private boolean redisUnavailable;

        @Override
        public McpAccessTokenCreateResponse createToken(
                String userCode, McpAccessTokenCreateRequest request, String createIp) {
            throw new UnsupportedOperationException();
        }

        @Override
        public List<McpAccessTokenView> listTokens(String userCode) {
            throw new UnsupportedOperationException();
        }

        @Override
        public void revokeToken(String userCode, String tokenId) {
            throw new UnsupportedOperationException();
        }

        @Override
        public McpAccessTokenPrincipal authenticate(String rawToken, String lastUsedIp) {
            calls.incrementAndGet();
            if (redisUnavailable) {
                throw new DataAccessResourceFailureException("redis unavailable");
            }
            if (!valid) {
                return null;
            }
            UserInfo userInfo = new UserInfo();
            userInfo.setUserCode("user-1");
            McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal();
            principal.setTokenId("token-1");
            principal.setUserInfo(userInfo);
            return principal;
        }
    }
}
