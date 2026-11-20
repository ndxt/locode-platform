package net.locode.platform.system.service;

import net.locode.platform.system.dto.LlmServiceConfigUpdateRequest;
import net.locode.platform.system.dto.LlmServiceConfigView;
import net.locode.platform.system.dto.LlmAgentConnection;

import java.util.List;

public interface LlmServiceConfigManager {
    /** 读取应用配置或环境变量中的平台级服务。未配置时返回 null。不写数据库。 */
    LlmServiceConfigView getPlatform();

    List<LlmServiceConfigView> listTenant(String topUnit);

    LlmServiceConfigView getTenant(String topUnit, String provider);

    LlmServiceConfigView saveTenant(String topUnit, String provider, LlmServiceConfigUpdateRequest request, String userCode);

    void clearTenant(String topUnit, String provider);

    LlmServiceConfigView setTenantDefault(String topUnit, String provider, boolean enabled, String userCode);

    String discoveryKey(String topUnit, String provider, String baseUrl, String apiFormat);

    /**
     * 指定 provider 时使用该行；否则使用该租户 IS_DEFAULT=1 的行。
     * 所选租户行不可用时使用应用配置或环境变量中的平台配置。
     * 仍不可用时抛出带 {@code LLM_SERVICE_UNCONFIGURED} 的结构化错误。
     */
    LlmServiceConfigView resolve(String topUnit, String provider);

    LlmAgentConnection resolveAgentConnection(String topUnit, String provider);

    LlmAgentConnection resolveSelectedAgentConnection(String topUnit, String provider, String source);
}
