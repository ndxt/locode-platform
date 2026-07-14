package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSON;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.dto.OAuthErrorResponse;
import net.locode.platform.system.dto.OAuthTokenResponse;
import net.locode.platform.system.service.ApiClientManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;

class OAuthTokenControllerTest {

    @Test
    void returnStandardTokenFieldNames() {
        OAuthTokenController controller = controller((grantType, clientId, clientSecret) -> {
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
        OAuthTokenController unsupportedController = controller((grantType, clientId, clientSecret) -> null);

        ResponseEntity<?> unsupported = unsupportedController.token("password", "client-1", "secret");

        Assertions.assertEquals(400, unsupported.getStatusCode().value());
        Assertions.assertEquals("unsupported_grant_type",
                ((OAuthErrorResponse) unsupported.getBody()).getError());

        OAuthTokenController invalidClientController = controller((grantType, clientId, clientSecret) -> {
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
        OAuthTokenController controller = controller((grantType, clientId, clientSecret) -> null);

        ResponseEntity<?> response = controller.token(null, "client-1", "secret");

        Assertions.assertEquals(400, response.getStatusCode().value());
        Assertions.assertEquals("invalid_request",
                ((OAuthErrorResponse) response.getBody()).getError());
    }

    private static OAuthTokenController controller(ApiClientManager manager) {
        OAuthTokenController controller = new OAuthTokenController();
        ReflectionTestUtils.setField(controller, "apiClientManager", manager);
        return controller;
    }
}
