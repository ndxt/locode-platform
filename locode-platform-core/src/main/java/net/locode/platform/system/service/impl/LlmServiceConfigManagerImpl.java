package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.dao.LlmServiceConfigDao;
import net.locode.platform.system.dto.LlmServiceConfigUpdateRequest;
import net.locode.platform.system.dto.LlmServiceConfigView;
import net.locode.platform.system.po.LlmServiceConfig;
import net.locode.platform.system.service.LlmServiceConfigManager;
import net.locode.platform.system.utils.LlmServiceConfigCrypto;
import net.locode.platform.system.utils.LlmServiceConfigRules;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;

@Service("llmServiceConfigManager")
@Transactional
public class LlmServiceConfigManagerImpl implements LlmServiceConfigManager {
    @Autowired
    private LlmServiceConfigDao llmServiceConfigDao;
    @Autowired
    private LlmServiceConfigCrypto crypto;

    @Override
    @Transactional(readOnly = true)
    public LlmServiceConfigView getPlatform() {
        return toView(llmServiceConfigDao.findByScopeAndOwner(
                LlmServiceConfig.SCOPE_PLATFORM, LlmServiceConfig.PLATFORM_OWNER));
    }

    @Override
    public LlmServiceConfigView savePlatform(LlmServiceConfigUpdateRequest request, String userCode) {
        return save(LlmServiceConfig.SCOPE_PLATFORM, LlmServiceConfig.PLATFORM_OWNER, request, userCode);
    }

    @Override
    public void clearPlatform() {
        clear(LlmServiceConfig.SCOPE_PLATFORM, LlmServiceConfig.PLATFORM_OWNER);
    }

    @Override
    @Transactional(readOnly = true)
    public LlmServiceConfigView getTenant(String topUnit) {
        return toView(llmServiceConfigDao.findByScopeAndOwner(
                LlmServiceConfig.SCOPE_TENANT, LlmServiceConfigRules.requireTenantId(topUnit)));
    }

    @Override
    public LlmServiceConfigView saveTenant(String topUnit, LlmServiceConfigUpdateRequest request, String userCode) {
        return save(LlmServiceConfig.SCOPE_TENANT, LlmServiceConfigRules.requireTenantId(topUnit), request, userCode);
    }

    @Override
    public void clearTenant(String topUnit) {
        clear(LlmServiceConfig.SCOPE_TENANT, LlmServiceConfigRules.requireTenantId(topUnit));
    }

    @Override
    @Transactional(readOnly = true)
    public LlmServiceConfigView resolve(String topUnit) {
        String tenant = LlmServiceConfigRules.requireTenantId(topUnit);
        LlmServiceConfig tenantConfig = llmServiceConfigDao.findByScopeAndOwner(LlmServiceConfig.SCOPE_TENANT, tenant);
        if (isUsable(tenantConfig)) {
            return toView(tenantConfig);
        }
        LlmServiceConfig platformConfig = llmServiceConfigDao.findByScopeAndOwner(
                LlmServiceConfig.SCOPE_PLATFORM, LlmServiceConfig.PLATFORM_OWNER);
        if (isUsable(platformConfig)) {
            return toView(platformConfig);
        }
        JSONObject data = new JSONObject();
        data.put("code", LlmServiceConfig.UNCONFIGURED);
        data.put("tenantConfigured", false);
        data.put("platformConfigured", false);
        throw new ObjectException(data, ResponseData.ERROR_SYSTEM_CONFIG,
                I18nSupport.getMessage("error.712.llm_service_unconfigured"));
    }

    private LlmServiceConfigView save(String scope, String owner, LlmServiceConfigUpdateRequest request, String userCode) {
        if (request == null) {
            throw LlmServiceConfigRules.invalid("error.611.llm_config_invalid");
        }
        LlmServiceConfig current = llmServiceConfigDao.findByScopeAndOwner(scope, owner);
        LlmServiceConfig target = current == null ? new LlmServiceConfig() : current;
        if (current == null) {
            target.setConfigId(UuidOpt.getUuidAsString22());
            target.setConfigScope(scope);
            target.setTopUnit(owner);
        }
        target.setProvider(LlmServiceConfigRules.provider(request.getProvider()));
        target.setBaseUrl(LlmServiceConfigRules.baseUrl(request.getBaseUrl()));
        target.setApiFormat(LlmServiceConfigRules.apiFormat(request.getApiFormat()));
        target.setDefaultModel(LlmServiceConfigRules.optionalModel(request.getDefaultModel()));
        target.setModelsJson(LlmServiceConfigRules.modelsJson(request.getModels()));
        target.setApiKeyCipher(resolveCipher(current, request));
        target.setLastUpdator(StringUtils.trimToNull(userCode));
        target.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        if (current == null) {
            llmServiceConfigDao.insertConfig(target);
        } else {
            llmServiceConfigDao.updateConfig(target);
        }
        return toView(target);
    }

    private void clear(String scope, String owner) {
        LlmServiceConfig current = llmServiceConfigDao.findByScopeAndOwner(scope, owner);
        if (current != null && StringUtils.isNotBlank(current.getConfigId())) {
            llmServiceConfigDao.deleteConfig(current.getConfigId());
        }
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
        boolean platform = LlmServiceConfig.SCOPE_PLATFORM.equals(row.getConfigScope());
        view.setSource(platform ? LlmServiceConfig.SOURCE_PLATFORM : LlmServiceConfig.SOURCE_TENANT);
        view.setTopUnit(platform ? null : row.getTopUnit());
        view.setProvider(row.getProvider());
        view.setBaseUrl(row.getBaseUrl());
        view.setApiFormat(row.getApiFormat());
        view.setDefaultModel(row.getDefaultModel());
        view.setModels(LlmServiceConfigRules.readModels(row.getModelsJson()));
        view.setApiKeyConfigured(crypto.isCiphertext(row.getApiKeyCipher()));
        view.setLastUpdateTime(row.getLastUpdateTime());
        return view;
    }

    static boolean isUsable(LlmServiceConfig row) {
        return row != null
                && StringUtils.isNotBlank(row.getProvider())
                && StringUtils.isNotBlank(row.getBaseUrl())
                && ("openai".equals(row.getApiFormat()) || "anthropic".equals(row.getApiFormat()));
    }
}
