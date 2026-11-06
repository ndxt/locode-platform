package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.dao.LlmServiceConfigDao;
import net.locode.platform.system.dto.LlmServiceConfigUpdateRequest;
import net.locode.platform.system.dto.LlmServiceConfigView;
import net.locode.platform.system.po.LlmServiceConfig;
import net.locode.platform.system.utils.LlmServiceConfigCrypto;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

class LlmServiceConfigManagerImplTest {
    private static final String SECRET = "sk-test-tenant-secret";

    private final Map<String, LlmServiceConfig> store = new HashMap<>();
    private LlmServiceConfigDao dao;
    private LlmServiceConfigCrypto crypto;
    private LlmServiceConfigManagerImpl manager;

    @BeforeEach
    void setUp() {
        dao = Mockito.mock(LlmServiceConfigDao.class);
        crypto = new LlmServiceConfigCrypto();
        manager = new LlmServiceConfigManagerImpl();
        ReflectionTestUtils.setField(manager, "llmServiceConfigDao", dao);
        ReflectionTestUtils.setField(manager, "crypto", crypto);
        Mockito.when(dao.findByScopeAndOwner(Mockito.anyString(), Mockito.anyString())).thenAnswer(invocation ->
                store.get(key(invocation.getArgument(0), invocation.getArgument(1))));
        Mockito.doAnswer(invocation -> {
            LlmServiceConfig row = invocation.getArgument(0);
            store.put(key(row.getConfigScope(), row.getTopUnit()), row);
            return null;
        }).when(dao).insertConfig(Mockito.any());
        Mockito.doAnswer(invocation -> {
            LlmServiceConfig row = invocation.getArgument(0);
            store.put(key(row.getConfigScope(), row.getTopUnit()), row);
            return null;
        }).when(dao).updateConfig(Mockito.any());
        Mockito.doAnswer(invocation -> {
            String configId = invocation.getArgument(0);
            store.entrySet().removeIf(entry -> configId.equals(entry.getValue().getConfigId()));
            return null;
        }).when(dao).deleteConfig(Mockito.anyString());
    }

    @Test
    void resolveUsesTenantBeforePlatform() {
        manager.savePlatform(request("openai", "https://platform.example/v1", "platform-model"), "admin");
        LlmServiceConfigView tenant = manager.saveTenant("tenant-a",
                request("deepseek", "https://tenant.example/v1", "tenant-model"), "owner");

        LlmServiceConfigView resolved = manager.resolve("tenant-a");

        Assertions.assertEquals(LlmServiceConfig.SOURCE_TENANT, resolved.getSource());
        Assertions.assertEquals("tenant-a", resolved.getTopUnit());
        Assertions.assertEquals("https://tenant.example/v1", resolved.getBaseUrl());
        Assertions.assertEquals("tenant-model", resolved.getDefaultModel());
        Assertions.assertEquals(tenant.getBaseUrl(), resolved.getBaseUrl());
        Assertions.assertNotEquals("https://platform.example/v1", resolved.getBaseUrl());
    }

    @Test
    void resolveFallsBackToPlatformWhenTenantIsUnset() {
        manager.savePlatform(request("openai", "https://platform.example/v1", "platform-model"), "admin");

        LlmServiceConfigView resolved = manager.resolve("tenant-b");

        Assertions.assertEquals(LlmServiceConfig.SOURCE_PLATFORM, resolved.getSource());
        Assertions.assertNull(resolved.getTopUnit());
        Assertions.assertEquals("https://platform.example/v1", resolved.getBaseUrl());
        Assertions.assertEquals("openai", resolved.getApiFormat());
    }

    @Test
    void resolveSkipsIncompleteTenantRowAndUsesPlatform() {
        manager.savePlatform(request("openai", "https://platform.example/v1", null), "admin");
        LlmServiceConfig incomplete = new LlmServiceConfig();
        incomplete.setConfigId("incomplete");
        incomplete.setConfigScope(LlmServiceConfig.SCOPE_TENANT);
        incomplete.setTopUnit("tenant-c");
        incomplete.setProvider("openai");
        incomplete.setBaseUrl(" ");
        incomplete.setApiFormat("openai");
        store.put(key(LlmServiceConfig.SCOPE_TENANT, "tenant-c"), incomplete);

        LlmServiceConfigView resolved = manager.resolve("tenant-c");

        Assertions.assertEquals(LlmServiceConfig.SOURCE_PLATFORM, resolved.getSource());
    }

    @Test
    void resolveReportsStructuredEmptyErrorWhenNeitherScopeIsSet() {
        ObjectException error = Assertions.assertThrows(ObjectException.class, () -> manager.resolve("tenant-empty"));

        Assertions.assertEquals(ResponseData.ERROR_SYSTEM_CONFIG, error.getExceptionCode());
        JSONObject data = Assertions.assertInstanceOf(JSONObject.class, error.getObjectData());
        Assertions.assertEquals(LlmServiceConfig.UNCONFIGURED, data.getString("code"));
        Assertions.assertEquals(Boolean.FALSE, data.getBoolean("tenantConfigured"));
        Assertions.assertEquals(Boolean.FALSE, data.getBoolean("platformConfigured"));
        Assertions.assertFalse(error.getMessage().isBlank());
    }

    @Test
    void clearingTenantFallsBackThenClearingPlatformIsEmpty() {
        manager.savePlatform(request("openai", "https://platform.example/v1", "platform-model"), "admin");
        manager.saveTenant("tenant-a", request("openai", "https://tenant.example/v1", "tenant-model"), "owner");

        manager.clearTenant("tenant-a");
        Assertions.assertEquals(LlmServiceConfig.SOURCE_PLATFORM, manager.resolve("tenant-a").getSource());
        Assertions.assertNull(manager.getTenant("tenant-a"));

        manager.clearPlatform();
        Assertions.assertNull(manager.getPlatform());
        ObjectException error = Assertions.assertThrows(ObjectException.class, () -> manager.resolve("tenant-a"));
        Assertions.assertEquals(LlmServiceConfig.UNCONFIGURED,
                ((JSONObject) error.getObjectData()).getString("code"));
    }

    @Test
    void storedKeyIsCiphertextAndAbsentFromTheView() {
        LlmServiceConfigUpdateRequest request = request("openai", "https://tenant.example/v1", "tenant-model");
        request.setCredentialAction("REPLACE");
        request.setApiKey(SECRET);
        request.setModels(List.of("tenant-model", "tenant-model", "backup-model"));

        LlmServiceConfigView view = manager.saveTenant("tenant-a", request, "owner");

        Assertions.assertTrue(view.isApiKeyConfigured());
        Assertions.assertEquals(List.of("tenant-model", "backup-model"), view.getModels());
        String viewJson = JSON.toJSONString(view);
        Assertions.assertFalse(viewJson.contains(SECRET));
        LlmServiceConfig stored = store.get(key(LlmServiceConfig.SCOPE_TENANT, "tenant-a"));
        Assertions.assertTrue(stored.getApiKeyCipher().startsWith("aescbc:"));
        Assertions.assertFalse(stored.getApiKeyCipher().contains(SECRET));
        Assertions.assertEquals(SECRET, crypto.decrypt(stored.getApiKeyCipher()));

        LlmServiceConfigUpdateRequest keep = request("openai", "https://tenant.example/v2", "tenant-model");
        keep.setCredentialAction("KEEP");
        manager.saveTenant("tenant-a", keep, "owner");
        Assertions.assertEquals(stored.getApiKeyCipher(),
                store.get(key(LlmServiceConfig.SCOPE_TENANT, "tenant-a")).getApiKeyCipher());
        Assertions.assertTrue(manager.resolve("tenant-a").isApiKeyConfigured());
        Assertions.assertFalse(JSON.toJSONString(manager.resolve("tenant-a")).contains(SECRET));
    }

    @Test
    void rejectsCredentialEmbeddedInBaseUrl() {
        LlmServiceConfigUpdateRequest request = request("openai", "https://user:secret@tenant.example/v1", "m");
        Assertions.assertThrows(ObjectException.class, () -> manager.saveTenant("tenant-a", request, "owner"));
        Assertions.assertTrue(store.isEmpty());
    }

    private static LlmServiceConfigUpdateRequest request(String provider, String baseUrl, String model) {
        LlmServiceConfigUpdateRequest request = new LlmServiceConfigUpdateRequest();
        request.setProvider(provider);
        request.setBaseUrl(baseUrl);
        request.setDefaultModel(model);
        return request;
    }

    private static String key(String scope, String owner) {
        return scope + ":" + owner;
    }
}
