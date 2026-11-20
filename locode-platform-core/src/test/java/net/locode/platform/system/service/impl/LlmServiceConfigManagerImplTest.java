package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.config.LlmPlatformProperties;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.dao.LlmServiceConfigDao;
import net.locode.platform.system.dto.LlmServiceConfigUpdateRequest;
import net.locode.platform.system.dto.LlmServiceConfigView;
import net.locode.platform.system.po.LlmServiceConfig;
import net.locode.platform.system.utils.LlmServiceConfigCrypto;
import net.locode.platform.system.utils.LlmServiceConfigRules;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

class LlmServiceConfigManagerImplTest {
    private static final String SECRET = "sk-test-tenant-secret";
    private static final String PLATFORM_SECRET = "sk-test-platform-secret";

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
        ReflectionTestUtils.setField(manager, "llmPlatformProperties", new LlmPlatformProperties());
        Mockito.when(dao.findByTopUnitAndProvider(Mockito.anyString(), Mockito.anyString())).thenAnswer(invocation ->
                store.get(key(invocation.getArgument(0), invocation.getArgument(1))));
        Mockito.when(dao.listByTopUnit(Mockito.anyString())).thenAnswer(invocation -> rows(invocation.getArgument(0)));
        Mockito.when(dao.findDefault(Mockito.anyString())).thenAnswer(invocation -> {
            List<LlmServiceConfig> defaults = new ArrayList<>();
            for (LlmServiceConfig row : rows(invocation.getArgument(0))) {
                if (row.getIsDefault() != null && row.getIsDefault() == LlmServiceConfig.DEFAULT_ROW) {
                    defaults.add(row);
                }
            }
            defaults.sort(Comparator.comparing(LlmServiceConfig::getProvider));
            return defaults.isEmpty() ? null : defaults.get(0);
        });
        Mockito.doAnswer(invocation -> {
            LlmServiceConfig row = invocation.getArgument(0);
            store.put(key(row.getTopUnit(), row.getProvider()), row);
            return null;
        }).when(dao).insertConfig(Mockito.any());
        Mockito.doAnswer(invocation -> {
            LlmServiceConfig row = invocation.getArgument(0);
            store.put(key(row.getTopUnit(), row.getProvider()), row);
            return null;
        }).when(dao).updateConfig(Mockito.any());
        Mockito.doAnswer(invocation -> {
            store.remove(key(invocation.getArgument(0), invocation.getArgument(1)));
            return null;
        }).when(dao).deleteConfig(Mockito.anyString(), Mockito.anyString());
        Mockito.doAnswer(invocation -> {
            String topUnit = invocation.getArgument(0);
            for (LlmServiceConfig row : rows(topUnit)) {
                row.setIsDefault(LlmServiceConfig.NOT_DEFAULT_ROW);
            }
            return null;
        }).when(dao).clearDefault(Mockito.anyString());
    }

    @Test
    void setsDefaultIndependentlyAndSerializesTenantUpdates() {
        manager.saveTenant("tenant-a", "openai", request("openai", "https://one.example", "one"), "owner");
        var other = request("deepseek", "https://two.example", "two");
        other.setDefaultConfig(false);
        manager.saveTenant("tenant-a", "deepseek", other, "owner");
        Mockito.clearInvocations(dao);
        manager.setTenantDefault("tenant-a", "deepseek", true, "owner");
        var order = Mockito.inOrder(dao);
        order.verify(dao).lockTenant("tenant-a");
        order.verify(dao).findByTopUnitAndProvider("tenant-a", "deepseek");
        order.verify(dao).clearDefault("tenant-a");
        order.verify(dao).updateConfig(Mockito.any());
        Assertions.assertEquals("deepseek", manager.resolve("tenant-a", null).getProvider());
        Assertions.assertFalse(manager.getTenant("tenant-a", "openai").isDefaultConfig());
        manager.setTenantDefault("tenant-a", "deepseek", false, "owner");
        Assertions.assertThrows(ObjectException.class, () -> manager.resolve("tenant-a", null));
    }

    @Test
    void reusesDiscoveryKeyOnlyForSameTenantProviderAndEndpoint() {
        var config = request("openai", "https://model.example/v1", "one");
        config.setApiKey(SECRET);
        manager.saveTenant("tenant-a", "openai", config, "owner");
        Assertions.assertEquals(SECRET, manager.discoveryKey("tenant-a", "openai", "https://model.example/v1/", "openai"));
        Assertions.assertThrows(ObjectException.class,
                () -> manager.discoveryKey("tenant-a", "openai", "https://model.example/v2", "openai"));
        Assertions.assertThrows(ObjectException.class,
                () -> manager.discoveryKey("tenant-b", "openai", "https://model.example/v1", "openai"));
    }

    @Test
    void managesGlobalDefaultsSeparatelyFromTenantDefaultsAndDeployment() {
        usePlatform("openai", "https://deployment.example/v1", "deployment-model", PLATFORM_SECRET, null);
        manager.saveTenant("system", "openai", request("openai", "https://system.example/v1", "system-model"), "owner");
        Assertions.assertEquals("deployment-model", manager.resolve("tenant-b", null).getDefaultModel());

        var global = request("deepseek", "https://api.deepseek.com", "global-model");
        global.setApiKey(SECRET);
        var saved = manager.savePlatform("deepseek", global, "owner");
        Assertions.assertEquals(LlmServiceConfig.SOURCE_PLATFORM, saved.getSource());
        Assertions.assertNull(saved.getTopUnit());
        Assertions.assertTrue(saved.isManaged());
        Assertions.assertEquals("global-model", manager.getPlatform().getDefaultModel());
        Assertions.assertEquals(SECRET, manager.resolveAgentConnection("tenant-b", null).getApiKey());
        Assertions.assertEquals(SECRET, manager.resolveSelectedAgentConnection("tenant-b", "deepseek", "PLATFORM").getApiKey());
        Assertions.assertEquals(SECRET, manager.resolveSelectedAgentConnection("system", "deepseek", "PLATFORM").getApiKey());
        Assertions.assertEquals(SECRET, manager.platformDiscoveryKey("deepseek", "https://api.deepseek.com/", "openai"));
        Assertions.assertEquals("system-model", manager.resolve("system", null).getDefaultModel());
        Assertions.assertThrows(ObjectException.class,
                () -> manager.listTenant(LlmServiceConfigRules.PLATFORM_STORAGE_SCOPE));
        Mockito.verify(dao, Mockito.atLeastOnce()).lockTenant("system");

        manager.setPlatformDefault("deepseek", false, "owner");
        Assertions.assertEquals(PLATFORM_SECRET, manager.resolveAgentConnection("tenant-b", null).getApiKey());
        Assertions.assertEquals("global-model", manager.listPlatform().get(0).getDefaultModel());
    }

    @Test
    void distinguishesExplicitGlobalAndDeploymentSelectionsWithTheSameProvider() {
        usePlatform("openai", "https://deployment.example/v1", "deployment-model", PLATFORM_SECRET, null);
        var saved = request("openai", "https://api.openai.com/v1", "global-model");
        saved.setDefaultConfig(false);
        saved.setApiKey(SECRET);
        manager.savePlatform("openai", saved, "owner");
        manager.saveTenant("tenant-a", "openai", request("openai", "https://tenant.example/v1", "tenant-model"), "owner");

        Assertions.assertEquals("tenant-model", manager.resolveAgentConnection("tenant-a", null).getConfig().getDefaultModel());
        Assertions.assertEquals(SECRET, manager.resolveSelectedAgentConnection("tenant-a", "openai", "PLATFORM").getApiKey());
        Assertions.assertEquals(PLATFORM_SECRET, manager.resolveSelectedAgentConnection("tenant-a", "openai", "DEPLOYMENT").getApiKey());
        manager.clearPlatform("openai");
        Assertions.assertThrows(ObjectException.class,
                () -> manager.resolveSelectedAgentConnection("tenant-a", "openai", "PLATFORM"));
    }

    @Test
    void savesModelDisplayNamesAndStillReadsExistingModelIds() {
        var config = request("openai", "https://model.example/v1", "model-1");
        config.setModels(List.of("model-1", "model-2"));
        manager.saveTenant("tenant-a", "openai", config, "owner");
        Assertions.assertEquals(List.of("model-1", "model-2"), manager.getTenant("tenant-a", "openai").getModels());
        Assertions.assertTrue(manager.getTenant("tenant-a", "openai").getModelLabels().isEmpty());

        config.setModelLabels(Map.of("model-1", "日常助手", "unused-model", "不在列表中"));
        manager.saveTenant("tenant-a", "openai", config, "owner");
        var saved = manager.resolve("tenant-a", "openai");
        Assertions.assertEquals(List.of("model-1", "model-2"), saved.getModels());
        Assertions.assertEquals("model-1", saved.getDefaultModel());
        Assertions.assertEquals(Map.of("model-1", "日常助手"), saved.getModelLabels());
    }

    @Test
    void resolveUsesTheDefaultTenantRowBeforePlatform() {
        usePlatform("openai", "https://platform.example/v1", "platform-model", null, null);
        LlmServiceConfigUpdateRequest other = request("openai", "https://other.example/v1", "other-model");
        other.setDefaultConfig(false);
        manager.saveTenant("tenant-a", "openai", other, "owner");
        LlmServiceConfigView tenant = manager.saveTenant("tenant-a", "deepseek",
                request("deepseek", "https://tenant.example/v1", "tenant-model"), "owner");

        LlmServiceConfigView resolved = manager.resolve("tenant-a", null);

        Assertions.assertEquals(LlmServiceConfig.SOURCE_TENANT, resolved.getSource());
        Assertions.assertEquals("deepseek", resolved.getProvider());
        Assertions.assertTrue(resolved.isDefaultConfig());
        Assertions.assertEquals("https://tenant.example/v1", resolved.getBaseUrl());
        Assertions.assertEquals(tenant.getBaseUrl(), resolved.getBaseUrl());
        Assertions.assertEquals("https://other.example/v1", manager.resolve("tenant-a", "openai").getBaseUrl());
        Assertions.assertEquals(2, store.size());
        Assertions.assertEquals(LlmServiceConfig.NOT_DEFAULT_ROW,
                store.get(key("tenant-a", "openai")).getIsDefault().intValue());

        manager.saveTenant("tenant-a", "openai",
                request("openai", "https://other.example/v2", "other-model"), "owner");
        Assertions.assertEquals("openai", manager.resolve("tenant-a", null).getProvider());
        Assertions.assertEquals(LlmServiceConfig.NOT_DEFAULT_ROW,
                store.get(key("tenant-a", "deepseek")).getIsDefault().intValue());
        Assertions.assertEquals(LlmServiceConfig.DEFAULT_ROW,
                store.get(key("tenant-a", "openai")).getIsDefault().intValue());
    }

    @Test
    void resolveUsesNamedProviderInsteadOfTheDefaultRow() {
        usePlatform("openai", "https://platform.example/v1", "platform-model", null, null);
        manager.saveTenant("tenant-a", "openai",
                request("openai", "https://default.example/v1", "default-model"), "owner");
        LlmServiceConfigUpdateRequest named = request("deepseek", "https://named.example/v1", "named-model");
        named.setDefaultConfig(false);
        manager.saveTenant("tenant-a", "deepseek", named, "owner");

        LlmServiceConfigView resolved = manager.resolve("tenant-a", "deepseek");

        Assertions.assertEquals("deepseek", resolved.getProvider());
        Assertions.assertEquals("https://named.example/v1", resolved.getBaseUrl());
        Assertions.assertFalse(resolved.isDefaultConfig());
    }

    @Test
    void missingNamedProviderDoesNotUseAnotherTenantRow() {
        usePlatform("openai", "https://platform.example/v1", "platform-model", null, null);
        manager.saveTenant("tenant-a", "openai",
                request("openai", "https://default.example/v1", "default-model"), "owner");

        LlmServiceConfigView resolved = manager.resolve("tenant-a", "deepseek");

        Assertions.assertEquals(LlmServiceConfig.SOURCE_PLATFORM, resolved.getSource());
        Assertions.assertEquals("https://platform.example/v1", resolved.getBaseUrl());
    }

    @Test
    void nonDefaultTenantRowFallsBackToPlatformConfig() {
        usePlatform("openai", "https://platform.example/v1", "platform-model", PLATFORM_SECRET, "platform-model, backup");
        LlmServiceConfigUpdateRequest request = request("deepseek", "https://tenant.example/v1", "tenant-model");
        request.setDefaultConfig(false);
        manager.saveTenant("tenant-b", "deepseek", request, "owner");

        LlmServiceConfigView resolved = manager.resolve("tenant-b", "  ");

        Assertions.assertEquals(LlmServiceConfig.SOURCE_PLATFORM, resolved.getSource());
        Assertions.assertNull(resolved.getTopUnit());
        Assertions.assertEquals("https://platform.example/v1", resolved.getBaseUrl());
        Assertions.assertEquals(List.of("platform-model", "backup"), resolved.getModels());
        Assertions.assertTrue(resolved.isApiKeyConfigured());
        Assertions.assertFalse(resolved.isDefaultConfig());
        Assertions.assertFalse(JSON.toJSONString(resolved).contains(PLATFORM_SECRET));
    }

    @Test
    void resolveFallsBackToPlatformConfigWhenTenantIsUnset() {
        usePlatform("openai", "https://platform.example/v1", "platform-model", null, null);

        LlmServiceConfigView resolved = manager.resolve("tenant-b", null);

        Assertions.assertEquals(LlmServiceConfig.SOURCE_PLATFORM, resolved.getSource());
        Assertions.assertEquals("openai", resolved.getApiFormat());
        Assertions.assertTrue(store.isEmpty());
    }

    @Test
    void resolveSkipsIncompleteDefaultRowAndUsesPlatformConfig() {
        usePlatform("openai", "https://platform.example/v1", null, null, null);
        LlmServiceConfig incomplete = new LlmServiceConfig();
        incomplete.setTopUnit("tenant-c");
        incomplete.setProvider("openai");
        incomplete.setBaseUrl(" ");
        incomplete.setApiFormat("openai");
        incomplete.setIsDefault(LlmServiceConfig.DEFAULT_ROW);
        store.put(key("tenant-c", "openai"), incomplete);

        LlmServiceConfigView resolved = manager.resolve("tenant-c", null);

        Assertions.assertEquals(LlmServiceConfig.SOURCE_PLATFORM, resolved.getSource());
    }

    @Test
    void resolveReportsStructuredEmptyErrorWhenNeitherIsSet() {
        ObjectException error = Assertions.assertThrows(ObjectException.class,
                () -> manager.resolve("tenant-empty", null));

        Assertions.assertEquals(ResponseData.ERROR_SYSTEM_CONFIG, error.getExceptionCode());
        JSONObject data = Assertions.assertInstanceOf(JSONObject.class, error.getObjectData());
        Assertions.assertEquals(LlmServiceConfig.UNCONFIGURED, data.getString("code"));
        Assertions.assertEquals(Boolean.FALSE, data.getBoolean("tenantConfigured"));
        Assertions.assertEquals(Boolean.FALSE, data.getBoolean("platformConfigured"));
        Assertions.assertFalse(error.getMessage().isBlank());
    }

    @Test
    void clearingOneProviderLeavesTheOtherRow() {
        usePlatform("openai", "https://platform.example/v1", "platform-model", null, null);
        manager.saveTenant("tenant-a", "openai",
                request("openai", "https://tenant.example/v1", "tenant-model"), "owner");
        LlmServiceConfigUpdateRequest other = request("deepseek", "https://other.example/v1", "other-model");
        other.setDefaultConfig(false);
        manager.saveTenant("tenant-a", "deepseek", other, "owner");

        manager.clearTenant("tenant-a", "openai");

        Assertions.assertNull(manager.getTenant("tenant-a", "openai"));
        Assertions.assertEquals("deepseek", manager.getTenant("tenant-a", "deepseek").getProvider());
        Assertions.assertEquals(LlmServiceConfig.SOURCE_PLATFORM, manager.resolve("tenant-a", null).getSource());
        Assertions.assertEquals("https://other.example/v1", manager.resolve("tenant-a", "deepseek").getBaseUrl());
        Assertions.assertEquals(1, manager.listTenant("tenant-a").size());
    }

    @Test
    void platformReadDoesNotTouchTheTenantTable() {
        usePlatform("anthropic", "https://platform.example/v1", "platform-model", PLATFORM_SECRET, null);

        LlmServiceConfigView view = manager.getPlatform();

        Assertions.assertEquals(LlmServiceConfig.SOURCE_PLATFORM, view.getSource());
        Assertions.assertEquals("anthropic", view.getApiFormat());
        Assertions.assertTrue(view.isApiKeyConfigured());
        Assertions.assertFalse(view.isDefaultConfig());
        Assertions.assertNull(view.getLastUpdateTime());
        Assertions.assertFalse(JSON.toJSONString(view).contains(PLATFORM_SECRET));
        Mockito.verify(dao, Mockito.never()).findByTopUnitAndProvider(Mockito.any(), Mockito.any());
        Mockito.verify(dao, Mockito.never()).listByTopUnit(Mockito.any());
        Mockito.verify(dao, Mockito.never()).insertConfig(Mockito.any());
        Mockito.verify(dao, Mockito.never()).updateConfig(Mockito.any());
        Mockito.verify(dao, Mockito.never()).deleteConfig(Mockito.any(), Mockito.any());
    }

    @Test
    void invalidPlatformConfigIsTreatedAsUnset() {
        usePlatform("openai", "https://user:secret@platform.example/v1", "m", PLATFORM_SECRET, null);

        Assertions.assertNull(manager.getPlatform());
        ObjectException error = Assertions.assertThrows(ObjectException.class, () -> manager.resolve("tenant-a", null));
        Assertions.assertEquals(LlmServiceConfig.UNCONFIGURED,
                ((JSONObject) error.getObjectData()).getString("code"));
        Assertions.assertFalse(JSON.toJSONString(error.getObjectData()).contains(PLATFORM_SECRET));
    }

    @Test
    void storedKeyIsCiphertextAndAbsentFromTheView() {
        LlmServiceConfigUpdateRequest request = request("openai", "https://tenant.example/v1", "tenant-model");
        request.setCredentialAction("REPLACE");
        request.setApiKey(SECRET);
        request.setModels(List.of("tenant-model", "tenant-model", "backup-model"));

        LlmServiceConfigView view = manager.saveTenant("tenant-a", "openai", request, "owner");

        Assertions.assertTrue(view.isApiKeyConfigured());
        Assertions.assertTrue(view.isDefaultConfig());
        Assertions.assertEquals(List.of("tenant-model", "backup-model"), view.getModels());
        Assertions.assertFalse(JSON.toJSONString(view).contains(SECRET));
        LlmServiceConfig stored = store.get(key("tenant-a", "openai"));
        Assertions.assertEquals("tenant-a", stored.getTopUnit());
        Assertions.assertEquals("openai", stored.getProvider());
        Assertions.assertTrue(stored.getApiKeyCipher().startsWith("aescbc:"));
        Assertions.assertTrue(stored.getApiKeyCipher().length() <= LlmServiceConfigCrypto.MAX_CIPHERTEXT_LENGTH);
        Assertions.assertFalse(stored.getApiKeyCipher().contains(SECRET));
        Assertions.assertEquals(SECRET, crypto.decrypt(stored.getApiKeyCipher()));

        LlmServiceConfigUpdateRequest keep = request("openai", "https://tenant.example/v2", "tenant-model");
        keep.setCredentialAction("KEEP");
        keep.setDefaultConfig(null);
        manager.saveTenant("tenant-a", "openai", keep, "owner");
        Assertions.assertEquals(stored.getApiKeyCipher(), store.get(key("tenant-a", "openai")).getApiKeyCipher());
        Assertions.assertEquals(LlmServiceConfig.DEFAULT_ROW,
                store.get(key("tenant-a", "openai")).getIsDefault().intValue());
        Assertions.assertTrue(manager.resolve("tenant-a", null).isApiKeyConfigured());
        Assertions.assertFalse(JSON.toJSONString(manager.resolve("tenant-a", "openai")).contains(SECRET));
    }

    @Test
    void rejectsCredentialEmbeddedInBaseUrl() {
        LlmServiceConfigUpdateRequest request = request("openai", "https://user:secret@tenant.example/v1", "m");
        Assertions.assertThrows(ObjectException.class,
                () -> manager.saveTenant("tenant-a", "openai", request, "owner"));
        Assertions.assertTrue(store.isEmpty());
    }

    @Test
    void rejectsProviderThatDoesNotMatchThePath() {
        LlmServiceConfigUpdateRequest request = request("deepseek", "https://tenant.example/v1", "m");
        Assertions.assertThrows(ObjectException.class,
                () -> manager.saveTenant("tenant-a", "openai", request, "owner"));
        Assertions.assertTrue(store.isEmpty());
    }

    @Test
    void apiKeyLongerThan200CharactersIsRejected() {
        LlmServiceConfigUpdateRequest request = request("openai", "https://tenant.example/v1", "m");
        request.setCredentialAction("REPLACE");
        request.setApiKey("k".repeat(LlmServiceConfigCrypto.MAX_PLAINTEXT_LENGTH + 1));

        Assertions.assertThrows(ObjectException.class,
                () -> manager.saveTenant("tenant-a", "openai", request, "owner"));
        Assertions.assertTrue(store.isEmpty());
    }

    @Test
    void apiKeyOf200CharactersFitsTheCipherColumn() {
        String apiKey = "k".repeat(LlmServiceConfigCrypto.MAX_PLAINTEXT_LENGTH);
        String cipher = crypto.encrypt(apiKey);

        Assertions.assertTrue(cipher.startsWith("aescbc:"));
        Assertions.assertTrue(cipher.length() <= LlmServiceConfigCrypto.MAX_CIPHERTEXT_LENGTH);
        Assertions.assertEquals(apiKey, crypto.decrypt(cipher));
    }

    private void usePlatform(String provider, String baseUrl, String model, String apiKey, String models) {
        LlmPlatformProperties properties = new LlmPlatformProperties();
        properties.setProvider(provider);
        properties.setBaseUrl(baseUrl);
        properties.setDefaultModel(model);
        properties.setApiKey(apiKey);
        properties.setModels(models);
        if ("anthropic".equals(provider)) {
            properties.setApiFormat("anthropic");
        }
        ReflectionTestUtils.setField(manager, "llmPlatformProperties", properties);
    }

    private static LlmServiceConfigUpdateRequest request(String provider, String baseUrl, String model) {
        LlmServiceConfigUpdateRequest request = new LlmServiceConfigUpdateRequest();
        request.setProvider(provider);
        request.setBaseUrl(baseUrl);
        request.setDefaultModel(model);
        request.setDefaultConfig(true);
        return request;
    }

    private List<LlmServiceConfig> rows(String topUnit) {
        List<LlmServiceConfig> rows = new ArrayList<>();
        for (LlmServiceConfig row : store.values()) {
            if (topUnit.equals(row.getTopUnit())) {
                rows.add(row);
            }
        }
        rows.sort(Comparator.comparing(LlmServiceConfig::getProvider));
        return rows;
    }

    private static String key(String topUnit, String provider) {
        return topUnit + "\0" + provider;
    }
}
