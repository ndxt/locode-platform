package net.locode.platform.system.controller;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.McpAccessTokenCreateRequest;
import net.locode.platform.system.dto.McpAccessTokenCreateResponse;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.dto.McpAccessTokenView;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.McpAccessTokenManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.stream.Stream;

class McpAccessTokenControllerTest {

    @Test
    void createsTokenOnlyForTheCurrentBrowserSessionUser() {
        CapturingManager manager = new CapturingManager();
        McpAccessTokenController controller = controller(manager);
        MockHttpServletRequest request = new MockHttpServletRequest();
        MockHttpServletResponse response = new MockHttpServletResponse();
        UserInfo userInfo = new UserInfo();
        userInfo.setUserCode("user-1");
        SessionDataUtils.setSessionUser(request, userInfo);
        McpAccessTokenCreateRequest createRequest = new McpAccessTokenCreateRequest();
        createRequest.setClientName("Codex");

        controller.createToken(createRequest, request, response);

        Assertions.assertEquals("user-1", manager.createdForUserCode);
        Assertions.assertEquals("no-store", response.getHeader(HttpHeaders.CACHE_CONTROL));
        Assertions.assertEquals("no-cache", response.getHeader(HttpHeaders.PRAGMA));
    }

    @Test
    void rejectsPatIdentityFromManagingTokens() {
        CapturingManager manager = new CapturingManager();
        McpAccessTokenController controller = controller(manager);
        MockHttpServletRequest request = new MockHttpServletRequest();
        McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal();
        principal.setTokenId("token-1");
        McpAccessTokenAuthenticationContext.setPrincipal(request, principal);

        Assertions.assertThrows(ObjectException.class, () -> controller.listTokens(request));
        Assertions.assertNull(manager.listedForUserCode);
    }

    @ParameterizedTest
    @MethodSource("tokenStoreFailures")
    void mapsPatStoreFailuresTo503(DataAccessException failure) {
        McpAccessTokenController controller = controller(new CapturingManager());

        var response = controller.handlePatStoreUnavailable(failure);

        Assertions.assertEquals(HttpStatus.SERVICE_UNAVAILABLE, response.getStatusCode());
        Assertions.assertNotNull(response.getBody());
        Assertions.assertEquals("temporarily_unavailable", response.getBody().get("error"));
    }

    private static Stream<DataAccessException> tokenStoreFailures() {
        return Stream.of(
                new DataAccessResourceFailureException("PAT storage unavailable"),
                new CannotGetJdbcConnectionException("PAT storage unavailable"));
    }

    private static McpAccessTokenController controller(CapturingManager manager) {
        McpAccessTokenController controller = new McpAccessTokenController();
        ReflectionTestUtils.setField(controller, "mcpAccessTokenManager", manager);
        return controller;
    }

    private static class CapturingManager implements McpAccessTokenManager {

        private String createdForUserCode;
        private String listedForUserCode;

        @Override
        public McpAccessTokenCreateResponse createToken(
                String userCode, McpAccessTokenCreateRequest request, String createIp) {
            createdForUserCode = userCode;
            return new McpAccessTokenCreateResponse();
        }

        @Override
        public List<McpAccessTokenView> listTokens(String userCode) {
            listedForUserCode = userCode;
            return List.of();
        }

        @Override
        public void revokeToken(String userCode, String tokenId) {
            // Not needed by these controller boundary tests.
        }

        @Override
        public McpAccessTokenPrincipal authenticate(String rawToken, String lastUsedIp) {
            return null;
        }
    }
}
