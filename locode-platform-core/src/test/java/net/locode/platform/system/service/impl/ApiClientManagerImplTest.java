package net.locode.platform.system.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.certification.DefaultPasswordEncoder;
import net.locode.platform.framework.certification.JwtTokenService;
import net.locode.platform.framework.certification.JwtTokenServiceTest;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dao.ApiClientDao;
import net.locode.platform.system.dto.ApiClientPrincipal;
import net.locode.platform.system.dto.OAuthTokenResponse;
import net.locode.platform.system.po.ApiClient;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

class ApiClientManagerImplTest {

    @Test
    void issueTokenForValidClient() {
        ApiClient apiClient = apiClient();
        ApiClientManagerImpl manager = manager(apiClient);

        OAuthTokenResponse response = manager.issueClientCredentialsToken(
                "client_credentials", apiClient.getClientId(), "correct-secret");

        Assertions.assertNotNull(response.getAccessToken());
        Assertions.assertEquals("Bearer", response.getTokenType());
        Assertions.assertEquals(600, response.getExpiresIn());
        ApiClientPrincipal principal = JwtTokenServiceTest.createService("locode-test")
                .validateToken(response.getAccessToken());
        Assertions.assertEquals(apiClient.getClientId(), principal.getClientId());
        Assertions.assertEquals(apiClient.getBoundRoleCode(), principal.getRoleCode());
    }

    @Test
    void rejectWrongSecretOrGrantType() {
        ApiClient apiClient = apiClient();
        ApiClientManagerImpl manager = manager(apiClient);

        Assertions.assertThrows(ObjectException.class,
                () -> manager.issueClientCredentialsToken(
                        "client_credentials", apiClient.getClientId(), "wrong-secret"));
        Assertions.assertThrows(ObjectException.class,
                () -> manager.issueClientCredentialsToken(
                        "password", apiClient.getClientId(), "correct-secret"));
    }

    private static ApiClientManagerImpl manager(ApiClient apiClient) {
        ApiClientManagerImpl manager = new ApiClientManagerImpl();
        ApiClientDao dao = new ApiClientDao() {
            @Override
            public ApiClient getObjectById(Object clientId) {
                return apiClient.getClientId().equals(clientId) ? apiClient : null;
            }
        };
        ReflectionTestUtils.setField(manager, "apiClientDao", dao);
        ReflectionTestUtils.setField(manager, "passwordEncoder",
                new DefaultPasswordEncoder(ConstValueRepo.PSW_ENCRYPT_TYPE_SHA1_SALT));
        JwtTokenService tokenService = JwtTokenServiceTest.createService("locode-test");
        ReflectionTestUtils.setField(manager, "jwtTokenService", tokenService);
        return manager;
    }

    private static ApiClient apiClient() {
        DefaultPasswordEncoder encoder =
                new DefaultPasswordEncoder(ConstValueRepo.PSW_ENCRYPT_TYPE_SHA1_SALT);
        UserInfo secretHolder = new UserInfo();
        secretHolder.setUserCode("client-1");
        secretHolder.setUserPin(encoder.encodePassword(secretHolder, "correct-secret"));

        ApiClient apiClient = new ApiClient();
        apiClient.setClientId("client-1");
        apiClient.setClientSecretHash(secretHolder.getUserPin());
        apiClient.setClientName("测试客户端");
        apiClient.setApplicationId("app-1");
        apiClient.setTopUnit("tenant-1");
        apiClient.setBoundRoleCode("ROLE_API");
        apiClient.setStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        return apiClient;
    }
}
