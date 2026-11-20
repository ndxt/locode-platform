package net.locode.platform.system.controller;

import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Hidden;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.config.LlmPlatformProperties;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.LlmServiceConfigUpdateRequest;
import net.locode.platform.system.dto.LlmServiceConfigView;
import net.locode.platform.system.dto.LlmAgentConnection;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.LlmServiceConfigManager;
import net.locode.platform.system.utils.LlmServiceConfigRules;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.util.List;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

@Tag(name = "大模型服务配置", description = "支持租户配置和平台全局配置。租户默认优先，平台全局配置兜底。")
@Controller
@RequestMapping("/sys/llm")
public class LlmServiceConfigController extends BaseController {
    private static final String BRIDGE_HEADER = "X-Locode-Llm-Bridge";

    public record AgentCatalog(List<LlmServiceConfigView> tenant, List<LlmServiceConfigView> platformProviders,
                               LlmServiceConfigView platform) {}

    public record DiscoveryTarget(String provider, String baseUrl, String apiFormat, boolean useStoredKey) {}
    @Autowired
    private LlmServiceConfigManager llmServiceConfigManager;
    @Autowired
    private ApplicationManager applicationManager;
    @Autowired
    private LlmPlatformProperties llmPlatformProperties;

    @Operation(summary = "读取生效的平台级大模型服务", description = "平台全局默认优先，其次读取部署配置。不返回密钥。")
    @GetMapping("/platform")
    @WrapUpResponseBody
    @CertificateFilter
    public LlmServiceConfigView getPlatform(HttpServletRequest request) {
        assertPlatformAdmin(request);
        return llmServiceConfigManager.getPlatform();
    }

    @Operation(summary = "列出页面管理的平台全局供应商")
    @GetMapping("/platform/providers")
    @WrapUpResponseBody
    @CertificateFilter
    public List<LlmServiceConfigView> listPlatform(HttpServletRequest request) {
        assertPlatformAdmin(request);
        return llmServiceConfigManager.listPlatform();
    }

    @Operation(summary = "保存平台全局供应商")
    @PutMapping("/platform/providers/{provider}")
    @WrapUpResponseBody
    @CertificateFilter
    public LlmServiceConfigView savePlatform(@PathVariable String provider,
                                             @RequestBody LlmServiceConfigUpdateRequest body,
                                             HttpServletRequest request) {
        UserInfo user = assertPlatformAdmin(request);
        return llmServiceConfigManager.savePlatform(provider, body, user.getUserCode());
    }

    @Operation(summary = "设置或取消平台全局默认供应商")
    @PutMapping("/platform/providers/{provider}/default")
    @WrapUpResponseBody
    @CertificateFilter
    public LlmServiceConfigView setPlatformDefault(@PathVariable String provider,
                                                    @RequestParam boolean enabled, HttpServletRequest request) {
        UserInfo user = assertPlatformAdmin(request);
        return llmServiceConfigManager.setPlatformDefault(provider, enabled, user.getUserCode());
    }

    @Operation(summary = "删除平台全局供应商")
    @DeleteMapping("/platform/providers/{provider}")
    @WrapUpResponseBody
    @CertificateFilter
    public void clearPlatform(@PathVariable String provider, HttpServletRequest request) {
        assertPlatformAdmin(request);
        llmServiceConfigManager.clearPlatform(provider);
    }

    @Operation(summary = "列出租户级大模型服务", description = "按租户列出已保存的供应商配置。不返回密钥。")
    @GetMapping("/tenant/{topUnit}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public List<LlmServiceConfigView> listTenant(@PathVariable String topUnit, HttpServletRequest request) {
        assertTenantAdmin(topUnit, request);
        return llmServiceConfigManager.listTenant(topUnit);
    }

    @Operation(summary = "读取一条租户级大模型服务", description = "按租户和供应商定位。未配置时 data 为空。不返回密钥。")
    @GetMapping("/tenant/{topUnit}/{provider}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public LlmServiceConfigView getTenant(@PathVariable String topUnit,
                                          @PathVariable String provider,
                                          HttpServletRequest request) {
        assertTenantAdmin(topUnit, request);
        return llmServiceConfigManager.getTenant(topUnit, provider);
    }

    @Operation(summary = "保存租户级大模型服务", description = "按租户和供应商保存服务地址与密钥密文。defaultConfig 为 true 时将该行设为租户默认，并取消同租户其他默认。平台级配置不走此接口。")
    @PutMapping("/tenant/{topUnit}/{provider}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public LlmServiceConfigView saveTenant(@PathVariable String topUnit,
                                           @PathVariable String provider,
                                           @RequestBody LlmServiceConfigUpdateRequest request,
                                           HttpServletRequest httpRequest) {
        UserInfo user = assertTenantAdmin(topUnit, httpRequest);
        return llmServiceConfigManager.saveTenant(topUnit, provider, request, user.getUserCode());
    }

    @Operation(summary = "设置或取消租户默认供应商")
    @PutMapping("/tenant/{topUnit}/{provider}/default")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public LlmServiceConfigView setDefault(@PathVariable String topUnit, @PathVariable String provider,
                                            @RequestParam boolean enabled, HttpServletRequest request) {
        UserInfo user = assertTenantAdmin(topUnit, request);
        return llmServiceConfigManager.setTenantDefault(topUnit, provider, enabled, user.getUserCode());
    }

    @Operation(summary = "清除一条租户级大模型服务", description = "删除该供应商的行。若租户默认行已删除，则使用平台级兜底配置。")
    @DeleteMapping("/tenant/{topUnit}/{provider}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public void clearTenant(@PathVariable String topUnit,
                            @PathVariable String provider,
                            HttpServletRequest request) {
        assertTenantAdmin(topUnit, request);
        llmServiceConfigManager.clearTenant(topUnit, provider);
    }

    @Operation(summary = "解析可用的大模型服务", description = "指定 provider 时使用该租户的对应行；未指定时读取租户默认行。该行不可用时使用平台级兜底配置。仍未配置时返回错误码 712，data.object.code 为 LLM_SERVICE_UNCONFIGURED。响应不含密钥。")
    @GetMapping("/resolve")
    @WrapUpResponseBody
    @CertificateFilter
    public LlmServiceConfigView resolve(
            @Parameter(description = "租户代码；缺省时使用当前登录租户")
            @RequestParam(required = false) String topUnit,
            @Parameter(description = "供应商标识；缺省时使用该租户的默认行")
            @RequestParam(required = false) String provider,
            HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        String tenant = tenantContext(topUnit, request);
        if (!SecurityMetadata.isSystemAdmin(user.getUserCode())) {
            SecurityMetadata.assertTenantUser(tenant, user.getUserCode());
        }
        return llmServiceConfigManager.resolve(tenant, provider);
    }

    @Hidden
    @PostMapping("/internal/agent-connection")
    @WrapUpResponseBody
    public LlmAgentConnection resolveAgentConnection(
            @RequestHeader(name = BRIDGE_HEADER, required = false) String bridgeToken,
            @RequestParam String applicationId,
            @RequestParam(required = false) String provider,
            @RequestParam(required = false) String source,
            @RequestParam(defaultValue = "false") boolean runtime,
            HttpServletRequest request, HttpServletResponse response) {
        assertBridge(bridgeToken, response);
        String topUnit = assertApplicationAccess(applicationId, runtime, request);
        return source == null || runtime
                ? llmServiceConfigManager.resolveAgentConnection(topUnit, provider)
                : llmServiceConfigManager.resolveSelectedAgentConnection(topUnit, provider, source);
    }

    @Hidden
    @PostMapping("/internal/agent-catalog")
    @WrapUpResponseBody
    public AgentCatalog agentCatalog(@RequestHeader(name = BRIDGE_HEADER, required = false) String bridgeToken,
                                      @RequestParam String applicationId,
                                      HttpServletRequest request, HttpServletResponse response) {
        assertBridge(bridgeToken, response);
        String topUnit = assertApplicationAccess(applicationId, false, request);
        return new AgentCatalog(llmServiceConfigManager.listTenant(topUnit),
                llmServiceConfigManager.listPlatform(), llmServiceConfigManager.getPlatform());
    }

    @Hidden
    @PostMapping("/internal/tenant-discovery/{topUnit}")
    @WrapUpResponseBody
    public LlmAgentConnection tenantDiscoveryAccess(
            @RequestHeader(name = BRIDGE_HEADER, required = false) String bridgeToken,
            @PathVariable String topUnit, @RequestBody DiscoveryTarget target,
            HttpServletRequest request, HttpServletResponse response) {
        assertBridge(bridgeToken, response);
        assertTenantAdmin(topUnit, request);
        String key = target.useStoredKey() ? llmServiceConfigManager.discoveryKey(
                topUnit, target.provider(), target.baseUrl(), target.apiFormat()) : null;
        return new LlmAgentConnection(null, key);
    }

    @Hidden
    @PostMapping("/internal/platform-discovery")
    @WrapUpResponseBody
    public LlmAgentConnection platformDiscoveryAccess(
            @RequestHeader(name = BRIDGE_HEADER, required = false) String bridgeToken,
            @RequestBody DiscoveryTarget target, HttpServletRequest request, HttpServletResponse response) {
        assertBridge(bridgeToken, response);
        assertPlatformAdmin(request);
        String key = target.useStoredKey() ? llmServiceConfigManager.platformDiscoveryKey(
                target.provider(), target.baseUrl(), target.apiFormat()) : null;
        return new LlmAgentConnection(null, key);
    }

    private void assertBridge(String bridgeToken, HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-store");
        String expected = llmPlatformProperties.getAgentBridgeToken();
        if (StringUtils.isBlank(expected) || bridgeToken == null || !MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8), bridgeToken.getBytes(StandardCharsets.UTF_8))) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.llm_platform_admin_required"));
        }
    }

    private String assertApplicationAccess(String applicationId, boolean runtime, HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = runtime
                ? applicationManager.getAppRunningInfoById(applicationId)
                : applicationManager.getApplicationInfoById(applicationId);
        if (application == null) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, I18nSupport.getMessage("error.604.application_not_found"));
        }
        String topUnit = application.getTopUnit();
        if (runtime) {
            SecurityMetadata.assertTenantUser(topUnit, user.getUserCode());
        } else {
            SecurityMetadata.assertAdminOrDeveloper(topUnit, applicationId, user.getUserCode());
        }
        return topUnit;
    }

    private UserInfo assertPlatformAdmin(HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        if (!SecurityMetadata.isSystemAdmin(user.getUserCode())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.llm_platform_admin_required"));
        }
        return user;
    }

    private UserInfo assertTenantAdmin(String topUnit, HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        String tenant = LlmServiceConfigRules.requireTenantId(topUnit);
        SecurityMetadata.assertTenantOrSystemAdmin(tenant, user.getUserCode());
        return user;
    }

    private String tenantContext(String requested, HttpServletRequest request) {
        String explicit = StringUtils.trimToNull(requested);
        if (explicit != null) {
            return LlmServiceConfigRules.requireTenantId(explicit);
        }
        LoginInfo loginInfo = SessionDataUtils.getSessionLoginInfo(request);
        String sessionTenant = loginInfo == null ? null : loginInfo.getTopUnit();
        return LlmServiceConfigRules.requireTenantId(sessionTenant);
    }
}
