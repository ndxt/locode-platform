package net.locode.platform.system.service;

import net.locode.platform.system.dto.LlmServiceConfigUpdateRequest;
import net.locode.platform.system.dto.LlmServiceConfigView;

public interface LlmServiceConfigManager {
    /** 读取应用配置或环境变量中的平台级服务。未配置时返回 null。不写数据库。 */
    LlmServiceConfigView getPlatform();

    LlmServiceConfigView getTenant(String topUnit);

    LlmServiceConfigView saveTenant(String topUnit, LlmServiceConfigUpdateRequest request, String userCode);

    void clearTenant(String topUnit);

    /**
     * 租户行可用则返回租户配置，否则返回应用配置或环境变量中的平台配置。
     * 两者都不可用时抛出带 {@code LLM_SERVICE_UNCONFIGURED} 的结构化错误。
     */
    LlmServiceConfigView resolve(String topUnit);
}
