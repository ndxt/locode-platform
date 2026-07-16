package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSON;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dto.OAuthErrorResponse;
import net.locode.platform.system.dto.OAuthTokenResponse;
import net.locode.platform.system.po.ApiClient;
import net.locode.platform.system.service.ApiClientManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class M2MClientControllerTest {

    @Test
    void clientMaintenanceRequiresTenantAdmin() throws NoSuchMethodException {
        assertTenantAdmin("createRequest.topUnit", "createApiClient", ApiClient.class);
        assertTenantAdmin("updateRequest.topUnit", "updateApiClient", ApiClient.class);
        assertTenantAdmin("topUnit", "deleteApiClient", String.class, String.class);
        assertTenantAdmin("topUnit", "listApiClients", String.class, PageDesc.class);
    }

    @Test
    void returnStandardTokenFieldNames() {
        M2MClientController controller = controller((grantType, clientId, clientSecret) -> {
            OAuthTokenResponse response = new OAuthTokenResponse();
            response.setAccessToken("token-value");
            response.setExpiresIn(3600);
            return response;
        });

        ResponseEntity<?> response = controller.token("client_credentials", "client-1", "secret");
        String json = JSON.toJSONString(response.getBody());

        Assertions.assertEquals(200, response.getStatusCode().value());
        Assertions.assertEquals("no-store", response.getHeaders().getCacheControl());
        Assertions.assertTrue(json.contains("\"access_token\":\"token-value\""));
        Assertions.assertTrue(json.contains("\"token_type\":\"Bearer\""));
        Assertions.assertTrue(json.contains("\"expires_in\":3600"));
    }

    @Test
    void returnRfcErrorForUnsupportedGrantAndInvalidClient() {
        M2MClientController unsupportedController = controller((grantType, clientId, clientSecret) -> null);

        ResponseEntity<?> unsupported = unsupportedController.token("password", "client-1", "secret");

        Assertions.assertEquals(400, unsupported.getStatusCode().value());
        Assertions.assertEquals("unsupported_grant_type",
                ((OAuthErrorResponse) unsupported.getBody()).getError());

        M2MClientController invalidClientController = controller((grantType, clientId, clientSecret) -> {
            throw new ObjectException(ResponseData.ERROR_UNAUTHORIZED, "invalid");
        });

        ResponseEntity<?> invalidClient = invalidClientController.token(
                "client_credentials", "client-1", "wrong");

        Assertions.assertEquals(400, invalidClient.getStatusCode().value());
        Assertions.assertEquals("invalid_client",
                ((OAuthErrorResponse) invalidClient.getBody()).getError());
    }

    @Test
    void returnInvalidRequestWhenGrantTypeIsMissing() {
        M2MClientController controller = controller((grantType, clientId, clientSecret) -> null);

        ResponseEntity<?> response = controller.token(null, "client-1", "secret");

        Assertions.assertEquals(400, response.getStatusCode().value());
        Assertions.assertEquals("invalid_request",
                ((OAuthErrorResponse) response.getBody()).getError());
    }

    private static M2MClientController controller(TokenIssuer tokenIssuer) {
        M2MClientController controller = new M2MClientController();
        ApiClientManager manager = new ApiClientManager() {
            @Override
            public ApiClient createApiClient( ApiClient createRequest) {
                throw new UnsupportedOperationException();
            }

            @Override
            public ApiClient updateApiClient(ApiClient updateRequest) {
                throw new UnsupportedOperationException();
            }

            @Override
            public void deleteApiClient(String topUnit, String clientId) {
                throw new UnsupportedOperationException();
            }

            @Override
            public List<ApiClient> listApiClients(String topUnit, PageDesc pageDesc) {
                throw new UnsupportedOperationException();
            }

            @Override
            public OAuthTokenResponse issueClientCredentialsToken(String grantType, String clientId,
                                                                   String clientSecret) {
                return tokenIssuer.issue(grantType, clientId, clientSecret);
            }
        };
        ReflectionTestUtils.setField(controller, "apiClientManager", manager);
        return controller;
    }

    private static void assertTenantAdmin(String topUnit, String methodName, Class<?>... parameterTypes)
            throws NoSuchMethodException {
        CertificateFilter filter = M2MClientController.class
                .getDeclaredMethod(methodName, parameterTypes)
                .getAnnotation(CertificateFilter.class);
        Assertions.assertNotNull(filter);
        Assertions.assertEquals(topUnit, filter.topUnit());
        Assertions.assertEquals(ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, filter.groupRole());
    }

    @FunctionalInterface
    private interface TokenIssuer {
        OAuthTokenResponse issue(String grantType, String clientId, String clientSecret);
    }
}
