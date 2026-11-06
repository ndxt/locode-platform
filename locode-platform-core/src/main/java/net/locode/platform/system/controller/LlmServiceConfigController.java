package net.locode.platform.system.controller;

import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.LlmServiceConfigUpdateRequest;
import net.locode.platform.system.dto.LlmServiceConfigView;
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
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;

@Tag(name = "大模型服务配置", description = "平台级与租户级大模型服务。个人密钥只留在本机进程，不通过这些接口上传。")
@Controller
@RequestMapping("/sys/llm")
public class LlmServiceConfigController extends BaseController {
    @Autowired
    private LlmServiceConfigManager llmServiceConfigManager;

    @Operation(summary = "读取平台级大模型服务", description = "未配置时 data 为空。不返回密钥，只标明是否已保存密钥。")
    @GetMapping("/platform")
    @WrapUpResponseBody
    @CertificateFilter
    public LlmServiceConfigView getPlatform(HttpServletRequest request) {
        assertPlatformAdmin(request);
        return llmServiceConfigManager.getPlatform();
    }

    @Operation(summary = "保存平台级大模型服务", description = "provider 与 baseUrl 必填。apiFormat 缺省为 openai。credentialAction 取 KEEP、REPLACE 或 CLEAR；缺省时传入 apiKey 则替换，否则保留原密钥。")
    @PutMapping("/platform")
    @WrapUpResponseBody
    @CertificateFilter
    public LlmServiceConfigView savePlatform(@RequestBody LlmServiceConfigUpdateRequest request,
                                             HttpServletRequest httpRequest) {
        UserInfo user = assertPlatformAdmin(httpRequest);
        return llmServiceConfigManager.savePlatform(request, user.getUserCode());
    }

    @Operation(summary = "清除平台级大模型服务", description = "删除平台级配置，不影响各租户自己的配置。")
    @DeleteMapping("/platform")
    @WrapUpResponseBody
    @CertificateFilter
    public void clearPlatform(HttpServletRequest request) {
        assertPlatformAdmin(request);
        llmServiceConfigManager.clearPlatform();
    }

    @Operation(summary = "读取租户级大模型服务", description = "未配置时 data 为空。租户管理员或系统管理员可读取。不返回密钥。")
    @GetMapping("/tenant/{topUnit}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public LlmServiceConfigView getTenant(@PathVariable String topUnit, HttpServletRequest request) {
        assertTenantAdmin(topUnit, request);
        return llmServiceConfigManager.getTenant(topUnit);
    }

    @Operation(summary = "保存租户级大模型服务", description = "只保存该租户的服务地址与密钥密文。个人本机配置不走此接口。")
    @PutMapping("/tenant/{topUnit}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public LlmServiceConfigView saveTenant(@PathVariable String topUnit,
                                           @RequestBody LlmServiceConfigUpdateRequest request,
                                           HttpServletRequest httpRequest) {
        UserInfo user = assertTenantAdmin(topUnit, httpRequest);
        return llmServiceConfigManager.saveTenant(topUnit, request, user.getUserCode());
    }

    @Operation(summary = "清除租户级大模型服务", description = "删除后，解析接口回退到平台级配置。")
    @DeleteMapping("/tenant/{topUnit}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public void clearTenant(@PathVariable String topUnit, HttpServletRequest request) {
        assertTenantAdmin(topUnit, request);
        llmServiceConfigManager.clearTenant(topUnit);
    }

    @Operation(summary = "解析可用的大模型服务", description = "按租户上下文解析：已配置的租户级服务优先，否则使用平台级服务。两者都未配置时返回错误码 712，data.object.code 为 LLM_SERVICE_UNCONFIGURED。响应不含密钥。")
    @GetMapping("/resolve")
    @WrapUpResponseBody
    @CertificateFilter
    public LlmServiceConfigView resolve(
            @Parameter(description = "租户代码；缺省时使用当前登录租户")
            @RequestParam(required = false) String topUnit,
            HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        String tenant = tenantContext(topUnit, request);
        if (!SecurityMetadata.isSystemAdmin(user.getUserCode())) {
            SecurityMetadata.assertTenantUser(tenant, user.getUserCode());
        }
        return llmServiceConfigManager.resolve(tenant);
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
