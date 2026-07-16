package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSON;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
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

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

class ApiClientManagerImplTest {

    @Test
    void createRequestAcceptsSecretButDoesNotSerializeIt() {
        ApiClient request = JSON.parseObject(
                "{\"clientSecret\":\"plain-secret\",\"applicationId\":\"app-1\"}",
                ApiClient.class);

        Assertions.assertEquals("plain-secret", request.getClientSecret());
        Assertions.assertFalse(JSON.toJSONString(request).contains("plain-secret"));
    }

    @Test
    void createClientHashesSecretAndUsesPathTenant() {
        MemoryApiClientDao dao = new MemoryApiClientDao();
        ApplicationInfo application = new ApplicationInfo();
        application.setApplicationId("app-1");
        application.setTopUnit("tenant-1");
        ApiClientManagerImpl manager = manager(dao, applicationManager(application));
        ApiClient request = new ApiClient();
        request.setTopUnit("tenant-1");
        request.setClientId("client-new");
        request.setClientSecret("plain-secret");
        request.setApplicationId("app-1");
        request.setClientName("新客户端");
        request.setClientDesc("用于订单同步");
        request.setBoundRoleCode("ROLE_API");

        ApiClient created = manager.createApiClient( request);

        Assertions.assertEquals("tenant-1", created.getTopUnit());
        Assertions.assertEquals(ConstValueRepo.DATA_VALID_STATUS_TRUE, created.getStatus());
        Assertions.assertNotEquals("plain-secret", created.getClientSecretHash());
        Assertions.assertNotNull(created.getCreateTime());
        UserInfo secretHolder = new UserInfo();
        secretHolder.setUserCode(created.getClientId());
        secretHolder.setUserPin(created.getClientSecretHash());
        Assertions.assertTrue(passwordEncoder().checkPassword(secretHolder, "plain-secret"));
        Assertions.assertSame(created, dao.getObjectById("client-new"));
        Assertions.assertFalse(JSON.toJSONString(created).contains("clientSecretHash"));
    }

    @Test
    void updateClientOnlyChangesAllowedFields() {
        ApiClient persisted = apiClient();
        persisted.setClientDesc("旧说明");
        MemoryApiClientDao dao = new MemoryApiClientDao(persisted);
        ApiClientManagerImpl manager = manager(dao, null);
        ApiClient request = new ApiClient();
        request.setClientName("新名称");
        request.setClientDesc("新说明");
        request.setTopUnit("tenant-1");
        request.setClientId("client-1");
        request.setStatus(ConstValueRepo.DATA_VALID_STATUS_FALSE);

        ApiClient updated = manager.updateApiClient(request);

        Assertions.assertEquals("新名称", updated.getClientName());
        Assertions.assertEquals("新说明", updated.getClientDesc());
        Assertions.assertEquals(ConstValueRepo.DATA_VALID_STATUS_FALSE, updated.getStatus());
        Assertions.assertEquals("app-1", updated.getApplicationId());
        Assertions.assertEquals("ROLE_API", updated.getBoundRoleCode());
        Assertions.assertEquals("tenant-1", updated.getTopUnit());
        Assertions.assertEquals(List.of("clientName", "status", "clientDesc", "lastUpdateTime"),
                dao.getUpdatedFields());
    }

    @Test
    void rejectCrossTenantUpdateAndDelete() {
        ApiClient persisted = apiClient();
        MemoryApiClientDao dao = new MemoryApiClientDao(persisted);
        ApiClientManagerImpl manager = manager(dao, null);
        ApiClient request = new ApiClient();
        request.setStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        request.setTopUnit("tenant-other");
        request.setClientId("client-1");

        Assertions.assertThrows(ObjectException.class,
                () -> manager.updateApiClient(request));
        Assertions.assertThrows(ObjectException.class,
                () -> manager.deleteApiClient("tenant-other", "client-1"));

        Assertions.assertTrue(dao.getUpdatedFields().isEmpty());
        Assertions.assertFalse(dao.isDeleted());
    }

    @Test
    void listClientsAlwaysFiltersByTopUnit() {
        ApiClient otherTenantClient = apiClient();
        otherTenantClient.setClientId("client-other");
        otherTenantClient.setTopUnit("tenant-other");
        MemoryApiClientDao dao = new MemoryApiClientDao(apiClient(), otherTenantClient);
        PageDesc pageDesc = new PageDesc(1, 20);
        ApiClientManagerImpl manager = manager(dao, null);

        List<ApiClient> clients = manager.listApiClients("tenant-1", pageDesc);

        Assertions.assertEquals(1, clients.size());
        Assertions.assertEquals(Map.of("topUnit", "tenant-1"), dao.getLastFilter());
    }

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
        ReflectionTestUtils.setField(manager, "passwordEncoder", passwordEncoder());
        JwtTokenService tokenService = JwtTokenServiceTest.createService("locode-test");
        ReflectionTestUtils.setField(manager, "jwtTokenService", tokenService);
        return manager;
    }

    private static ApiClientManagerImpl manager(ApiClientDao dao, ApplicationManager applicationManager) {
        ApiClientManagerImpl manager = new ApiClientManagerImpl();
        ReflectionTestUtils.setField(manager, "apiClientDao", dao);
        ReflectionTestUtils.setField(manager, "applicationManager", applicationManager);
        ReflectionTestUtils.setField(manager, "passwordEncoder", passwordEncoder());
        return manager;
    }

    private static DefaultPasswordEncoder passwordEncoder() {
        return new DefaultPasswordEncoder(ConstValueRepo.PSW_ENCRYPT_TYPE_SHA1_SALT);
    }

    private static ApplicationManager applicationManager(ApplicationInfo application) {
        return (ApplicationManager) Proxy.newProxyInstance(
                ApplicationManager.class.getClassLoader(),
                new Class<?>[]{ApplicationManager.class},
                (proxy, method, args) -> {
                    if ("getApplicationInfoById".equals(method.getName())) {
                        return application.getApplicationId().equals(args[0]) ? application : null;
                    }
                    throw new UnsupportedOperationException(method.getName());
                });
    }

    private static ApiClient apiClient() {
        DefaultPasswordEncoder encoder = passwordEncoder();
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

    private static class MemoryApiClientDao extends ApiClientDao {

        private final Map<String, ApiClient> store = new LinkedHashMap<>();
        private List<String> updatedFields = List.of();
        private Map<String, Object> lastFilter = Map.of();
        private boolean deleted;

        MemoryApiClientDao(ApiClient... apiClients) {
            for (ApiClient apiClient : apiClients) {
                store.put(apiClient.getClientId(), apiClient);
            }
        }

        @Override
        public ApiClient getObjectById(Object clientId) {
            return store.get(clientId);
        }

        @Override
        public void saveNewObject(ApiClient apiClient) {
            store.put(apiClient.getClientId(), apiClient);
        }

        @Override
        public int updateObject(String[] fields, ApiClient apiClient) {
            updatedFields = List.of(fields);
            store.put(apiClient.getClientId(), apiClient);
            return 1;
        }

        @Override
        public int deleteObjectById(Object clientId) {
            deleted = store.remove(clientId) != null;
            return deleted ? 1 : 0;
        }

        @Override
        public List<ApiClient> listObjectsByProperties(Map<String, Object> properties, PageDesc pageDesc) {
            lastFilter = new LinkedHashMap<>(properties);
            List<ApiClient> result = new ArrayList<>();
            for (ApiClient apiClient : store.values()) {
                if (properties.get("topUnit").equals(apiClient.getTopUnit())) {
                    result.add(apiClient);
                }
            }
            return result;
        }

        List<String> getUpdatedFields() {
            return updatedFields;
        }

        Map<String, Object> getLastFilter() {
            return lastFilter;
        }

        boolean isDeleted() {
            return deleted;
        }
    }
}
