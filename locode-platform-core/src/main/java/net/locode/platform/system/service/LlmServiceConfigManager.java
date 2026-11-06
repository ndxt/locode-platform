package net.locode.platform.system.service;

import net.locode.platform.system.dto.LlmServiceConfigUpdateRequest;
import net.locode.platform.system.dto.LlmServiceConfigView;

public interface LlmServiceConfigManager {
    LlmServiceConfigView getPlatform();

    LlmServiceConfigView savePlatform(LlmServiceConfigUpdateRequest request, String userCode);

    void clearPlatform();

    LlmServiceConfigView getTenant(String topUnit);

    LlmServiceConfigView saveTenant(String topUnit, LlmServiceConfigUpdateRequest request, String userCode);

    void clearTenant(String topUnit);

    /**
     * 租户配置可用则返回租户配置，否则返回平台配置。
     * 两者都不可用时抛出带 {@code LLM_SERVICE_UNCONFIGURED} 的结构化错误。
     */
    LlmServiceConfigView resolve(String topUnit);
}
