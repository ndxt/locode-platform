package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.config.LlmPlatformProperties;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dao.LlmServiceConfigDao;
import net.locode.platform.system.dto.LlmServiceConfigUpdateRequest;
import net.locode.platform.system.dto.LlmServiceConfigView;
import net.locode.platform.system.dto.LlmAgentConnection;
import net.locode.platform.system.po.LlmServiceConfig;
import net.locode.platform.system.service.LlmServiceConfigManager;
import net.locode.platform.system.utils.LlmServiceConfigCrypto;
import net.locode.platform.system.utils.LlmServiceConfigRules;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

@Service("llmServiceConfigManager")
@Transactional
public class LlmServiceConfigManagerImpl implements LlmServiceConfigManager {
    private static final String PLATFORM_SCOPE = LlmServiceConfigRules.PLATFORM_STORAGE_SCOPE;
    @Autowired
    private LlmServiceConfigDao llmServiceConfigDao;
    @Autowired
    private LlmServiceConfigCrypto crypto;
    @Autowired
    private LlmPlatformProperties llmPlatformProperties;

    @Override
    @Transactional(readOnly = true)
    public LlmServiceConfigView getPlatform() {
        LlmServiceConfigView saved = toView(llmServiceConfigDao.findDefault(PLATFORM_SCOPE));
        return saved == null ? deploymentPlatformView() : saved;
    }

    @Override
    @Transactional(readOnly = true)
    public List<LlmServiceConfigView> listPlatform() {
        return list(PLATFORM_SCOPE);
    }

    @Override
    public LlmServiceConfigView savePlatform(String provider, LlmServiceConfigUpdateRequest request, String userCode) {
        return save(PLATFORM_SCOPE, LlmServiceConfigRules.provider(provider), request, userCode);
    }

    @Override
    public void clearPlatform(String provider) {
        clear(PLATFORM_SCOPE, LlmServiceConfigRules.provider(provider));
    }

    @Override
    public LlmServiceConfigView setPlatformDefault(String provider, boolean enabled, String userCode) {
        return setDefault(PLATFORM_SCOPE, LlmServiceConfigRules.provider(provider), enabled, userCode);
    }

    @Override
    @Transactional(readOnly = true)
    public List<LlmServiceConfigView> listTenant(String topUnit) {
        return list(LlmServiceConfigRules.requireTenantId(topUnit));
    }

    private List<LlmServiceConfigView> list(String scope) {
        List<LlmServiceConfigView> views = new ArrayList<>();
        for (LlmServiceConfig row : llmServiceConfigDao.listByTopUnit(scope)) {
            LlmServiceConfigView view = toView(row);
            if (view != null) {
                views.add(view);
            }
        }
        return views;
    }

    @Override
    @Transactional(readOnly = true)
    public LlmServiceConfigView getTenant(String topUnit, String provider) {
        String tenant = LlmServiceConfigRules.requireTenantId(topUnit);
        String providerId = LlmServiceConfigRules.provider(provider);
        return toView(llmServiceConfigDao.findByTopUnitAndProvider(tenant, providerId));
    }

    @Override
    public LlmServiceConfigView saveTenant(String topUnit, String provider,
                                           LlmServiceConfigUpdateRequest request, String userCode) {
        return save(LlmServiceConfigRules.requireTenantId(topUnit),
                LlmServiceConfigRules.provider(provider), request, userCode);
    }

    @Override
    public void clearTenant(String topUnit, String provider) {
        clear(LlmServiceConfigRules.requireTenantId(topUnit), LlmServiceConfigRules.provider(provider));
    }

    private void clear(String scope, String provider) {
        lockScope(scope);
        llmServiceConfigDao.deleteConfig(scope, provider);
    }

    @Override
    public LlmServiceConfigView setTenantDefault(String topUnit, String provider, boolean enabled, String userCode) {
        return setDefault(LlmServiceConfigRules.requireTenantId(topUnit),
                LlmServiceConfigRules.provider(provider), enabled, userCode);
    }

    private LlmServiceConfigView setDefault(String scope, String provider, boolean enabled, String userCode) {
        lockScope(scope);
        LlmServiceConfig row = llmServiceConfigDao.findByTopUnitAndProvider(scope, provider);
        if (!isUsable(row)) {
            throw providerUnavailable();
        }
        if (enabled) {
            llmServiceConfigDao.clearDefault(scope);
        }
        row.setIsDefault(enabled ? LlmServiceConfig.DEFAULT_ROW : LlmServiceConfig.NOT_DEFAULT_ROW);
        row.setLastUpdator(userCode);
        row.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        llmServiceConfigDao.updateConfig(row);
        return toView(row);
    }

    @Override
    @Transactional(readOnly = true)
    public String discoveryKey(String topUnit, String provider, String baseUrl, String apiFormat) {
        return discoveryKeyForScope(LlmServiceConfigRules.requireTenantId(topUnit), provider, baseUrl, apiFormat);
    }

    @Override
    @Transactional(readOnly = true)
    public String platformDiscoveryKey(String provider, String baseUrl, String apiFormat) {
        return discoveryKeyForScope(PLATFORM_SCOPE, provider, baseUrl, apiFormat);
    }

    private String discoveryKeyForScope(String scope, String provider, String baseUrl, String apiFormat) {
        String url = LlmServiceConfigRules.baseUrl(baseUrl);
        String format = LlmServiceConfigRules.apiFormat(apiFormat);
        LlmServiceConfig row = llmServiceConfigDao.findByTopUnitAndProvider(scope, LlmServiceConfigRules.provider(provider));
        if (!isUsable(row) || !StringUtils.equals(StringUtils.stripEnd(row.getBaseUrl(), "/"), StringUtils.stripEnd(url, "/"))
                || !StringUtils.equals(row.getApiFormat(), format)) {
            JSONObject error = new JSONObject();
            error.put("code", "LLM_DISCOVERY_KEY_ENDPOINT_CHANGED");
            throw new ObjectException(error, ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.llm_discovery_key_endpoint_changed"));
        }
        return decryptKey(row);
    }

    @Override
    @Transactional(readOnly = true)
    public LlmServiceConfigView resolve(String topUnit, String provider) {
        LlmServiceConfig tenantConfig = findTenantConfiguration(topUnit, provider);
        return isUsable(tenantConfig) ? toView(tenantConfig) : requirePlatformConfiguration();
    }

    @Override
    @Transactional(readOnly = true)
    public LlmAgentConnection resolveAgentConnection(String topUnit, String provider) {
        LlmServiceConfig tenantConfig = findTenantConfiguration(topUnit, provider);
        if (isUsable(tenantConfig)) {
            return new LlmAgentConnection(toView(tenantConfig), decryptKey(tenantConfig));
        }
        LlmAgentConnection platform = platformDefaultConnection();
        if (platform == null) {
            throw unconfigured();
        }
        return platform;
    }

    @Override
    @Transactional(readOnly = true)
    public LlmAgentConnection resolveSelectedAgentConnection(String topUnit, String provider, String source) {
        String providerId = LlmServiceConfigRules.provider(provider);
        if ("TENANT".equals(source)) {
            LlmServiceConfig row = findTenantConfiguration(topUnit, providerId);
            if (isUsable(row)) {
                return new LlmAgentConnection(toView(row), decryptKey(row));
            }
        } else if ("PLATFORM".equals(source)) {
            LlmServiceConfig row = llmServiceConfigDao.findByTopUnitAndProvider(PLATFORM_SCOPE, providerId);
            if (isUsable(row)) {
                return new LlmAgentConnection(toView(row), decryptKey(row));
            }
        } else if ("DEPLOYMENT".equals(source) && !isUsable(llmServiceConfigDao.findDefault(PLATFORM_SCOPE))) {
            LlmAgentConnection deployment = deploymentConnection(providerId);
            if (deployment != null) {
                return deployment;
            }
        }
        throw providerUnavailable();
    }

    private ObjectException providerUnavailable() {
        JSONObject error = new JSONObject();
        error.put("code", "LLM_PROVIDER_UNAVAILABLE");
        return new ObjectException(error, ResponseData.ERROR_SYSTEM_CONFIG,
                I18nSupport.getMessage("error.712.llm_provider_unavailable"));
    }

    private String decryptKey(LlmServiceConfig row) {
        String ciphertext = row.getApiKeyCipher();
        return StringUtils.isBlank(ciphertext) ? null : crypto.decrypt(ciphertext);
    }

    private LlmServiceConfig findTenantConfiguration(String topUnit, String provider) {
        String tenant = LlmServiceConfigRules.requireTenantId(topUnit);
        String named = StringUtils.trimToNull(provider);
        return named == null
                ? llmServiceConfigDao.findDefault(tenant)
                : llmServiceConfigDao.findByTopUnitAndProvider(tenant, LlmServiceConfigRules.provider(named));
    }

    private LlmServiceConfigView requirePlatformConfiguration() {
        LlmServiceConfigView platform = getPlatform();
        if (platform != null) {
            return platform;
        }
        throw unconfigured();
    }

    private LlmAgentConnection platformDefaultConnection() {
        LlmServiceConfig row = llmServiceConfigDao.findDefault(PLATFORM_SCOPE);
        if (isUsable(row)) {
            return new LlmAgentConnection(toView(row), decryptKey(row));
        }
        return deploymentConnection(null);
    }

    private LlmAgentConnection deploymentConnection(String provider) {
        LlmServiceConfigView deployment = deploymentPlatformView();
        return deployment != null && (provider == null || provider.equals(deployment.getProvider()))
                ? new LlmAgentConnection(deployment, llmPlatformProperties.getApiKey()) : null;
    }

    private ObjectException unconfigured() {
        JSONObject data = new JSONObject();
        data.put("code", LlmServiceConfig.UNCONFIGURED);
        data.put("tenantConfigured", false);
        data.put("platformConfigured", false);
        return new ObjectException(data, ResponseData.ERROR_SYSTEM_CONFIG,
                I18nSupport.getMessage("error.712.llm_service_unconfigured"));
    }

    private void lockScope(String scope) {
        llmServiceConfigDao.lockTenant(PLATFORM_SCOPE.equals(scope) ? ConstValueRepo.SYSTEM_TENANT_TOP_UNIT : scope);
    }

    private LlmServiceConfigView save(String topUnit, String provider,
                                      LlmServiceConfigUpdateRequest request, String userCode) {
        if (request == null) {
            throw LlmServiceConfigRules.invalid("error.611.llm_config_invalid");
        }
        if (StringUtils.isNotBlank(request.getProvider())
                && !provider.equals(LlmServiceConfigRules.provider(request.getProvider()))) {
            throw LlmServiceConfigRules.invalid("error.611.llm_provider_invalid");
        }
        String defaultModel = LlmServiceConfigRules.optionalModel(request.getDefaultModel());
        if (PLATFORM_SCOPE.equals(topUnit) && defaultModel == null) {
            throw LlmServiceConfigRules.invalid("error.611.llm_model_invalid");
        }
        lockScope(topUnit);
        LlmServiceConfig current = llmServiceConfigDao.findByTopUnitAndProvider(topUnit, provider);
        LlmServiceConfig target = current == null ? new LlmServiceConfig() : current;
        if (current == null) {
            target.setTopUnit(topUnit);
            target.setProvider(provider);
        }
        target.setBaseUrl(LlmServiceConfigRules.baseUrl(request.getBaseUrl()));
        target.setApiFormat(LlmServiceConfigRules.apiFormat(request.getApiFormat()));
        target.setDefaultModel(defaultModel);
        target.setModelsJson(LlmServiceConfigRules.modelsJson(request.getModels(), request.getModelLabels()));
        target.setApiKeyCipher(resolveCipher(current, request));
        target.setLastUpdator(StringUtils.trimToNull(userCode));
        target.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        boolean makeDefault = Boolean.TRUE.equals(request.getDefaultConfig());
        if (makeDefault) {
            llmServiceConfigDao.clearDefault(topUnit);
            target.setIsDefault(LlmServiceConfig.DEFAULT_ROW);
        } else if (request.getDefaultConfig() != null || current == null) {
            target.setIsDefault(LlmServiceConfig.NOT_DEFAULT_ROW);
        } else if (target.getIsDefault() == null) {
            target.setIsDefault(LlmServiceConfig.NOT_DEFAULT_ROW);
        }
        if (current == null) {
            llmServiceConfigDao.insertConfig(target);
        } else {
            llmServiceConfigDao.updateConfig(target);
        }
        return toView(target);
    }

    private String resolveCipher(LlmServiceConfig current, LlmServiceConfigUpdateRequest request) {
        String action = StringUtils.trimToEmpty(request.getCredentialAction()).toUpperCase(Locale.ROOT);
        boolean hasKey = StringUtils.isNotEmpty(request.getApiKey());
        if (action.isEmpty()) {
            action = hasKey ? "REPLACE" : "KEEP";
        }
        if ("KEEP".equals(action)) {
            if (hasKey) {
                throw LlmServiceConfigRules.invalid("error.611.llm_credential_action_invalid");
            }
            String existing = current == null ? null : current.getApiKeyCipher();
            if (StringUtils.isBlank(existing)) {
                return null;
            }
            if (!crypto.isCiphertext(existing)) {
                throw LlmServiceConfigRules.unavailable("error.712.llm_credential_unavailable");
            }
            return existing;
        }
        if ("REPLACE".equals(action)) {
            return crypto.encrypt(request.getApiKey());
        }
        if ("CLEAR".equals(action)) {
            if (hasKey) {
                throw LlmServiceConfigRules.invalid("error.611.llm_credential_action_invalid");
            }
            return null;
        }
        throw LlmServiceConfigRules.invalid("error.611.llm_credential_action_invalid");
    }

    private LlmServiceConfigView toView(LlmServiceConfig row) {
        if (!isUsable(row)) {
            return null;
        }
        LlmServiceConfigView view = new LlmServiceConfigView();
        boolean platform = PLATFORM_SCOPE.equals(row.getTopUnit());
        view.setSource(platform ? LlmServiceConfig.SOURCE_PLATFORM : LlmServiceConfig.SOURCE_TENANT);
        view.setTopUnit(platform ? null : row.getTopUnit());
        view.setManaged(true);
        view.setProvider(row.getProvider());
        view.setBaseUrl(row.getBaseUrl());
        view.setApiFormat(row.getApiFormat());
        view.setDefaultModel(row.getDefaultModel());
        LlmServiceConfigRules.Models models = LlmServiceConfigRules.readModels(row.getModelsJson());
        view.setModels(models.ids());
        view.setModelLabels(models.labels());
        view.setApiKeyConfigured(crypto.isCiphertext(row.getApiKeyCipher()));
        view.setDefaultConfig(row.getIsDefault() != null && row.getIsDefault() == LlmServiceConfig.DEFAULT_ROW);
        view.setLastUpdateTime(row.getLastUpdateTime());
        return view;
    }

    /**
     * 平台级服务来自配置。字段不完整或地址不合法时视为未配置，解析继续落到 712。
     * 不返回密钥。
     */
    private LlmServiceConfigView deploymentPlatformView() {
        if (llmPlatformProperties == null) {
            return null;
        }
        try {
            LlmServiceConfigView view = new LlmServiceConfigView();
            view.setSource(LlmServiceConfig.SOURCE_PLATFORM);
            view.setProvider(LlmServiceConfigRules.provider(llmPlatformProperties.getProvider()));
            view.setBaseUrl(LlmServiceConfigRules.baseUrl(llmPlatformProperties.getBaseUrl()));
            view.setApiFormat(LlmServiceConfigRules.apiFormat(llmPlatformProperties.getApiFormat()));
            view.setDefaultModel(LlmServiceConfigRules.optionalModel(llmPlatformProperties.getDefaultModel()));
            view.setModels(platformModels(llmPlatformProperties.getModels()));
            view.setApiKeyConfigured(StringUtils.isNotBlank(llmPlatformProperties.getApiKey()));
            view.setDefaultConfig(false);
            return view;
        } catch (ObjectException ignored) {
            return null;
        }
    }

    private List<String> platformModels(String raw) {
        if (StringUtils.isBlank(raw)) {
            return null;
        }
        List<String> models = new ArrayList<>();
        for (String part : raw.split(",")) {
            String text = StringUtils.trimToNull(part);
            if (text != null) {
                models.add(text);
            }
        }
        if (models.isEmpty()) {
            return null;
        }
        return LlmServiceConfigRules.readModels(LlmServiceConfigRules.modelsJson(models, null)).ids();
    }

    static boolean isUsable(LlmServiceConfig row) {
        return row != null
                && StringUtils.isNotBlank(row.getProvider())
                && StringUtils.isNotBlank(row.getBaseUrl())
                && ("openai".equals(row.getApiFormat()) || "anthropic".equals(row.getApiFormat()));
    }
}
