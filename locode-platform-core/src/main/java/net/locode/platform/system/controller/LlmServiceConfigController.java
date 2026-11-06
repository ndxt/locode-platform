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

import java.util.List;

@Tag(name = "大模型服务配置", description = "租户级大模型服务按租户和供应商保存在数据库。平台级只读取应用配置或环境变量，不提供数据库写入。个人密钥只留在本机进程，不通过这些接口上传。")
@Controller
@RequestMapping("/sys/llm")
public class LlmServiceConfigController extends BaseController {
    @Autowired
    private LlmServiceConfigManager llmServiceConfigManager;

    @Operation(summary = "读取平台级大模型服务", description = "读取应用配置或环境变量。未配置或配置不可用时 data 为空。不读取、不写入数据库。不返回密钥，只标明环境中是否设置了密钥。")
    @GetMapping("/platform")
    @WrapUpResponseBody
    @CertificateFilter
    public LlmServiceConfigView getPlatform(HttpServletRequest request) {
        assertPlatformAdmin(request);
        return llmServiceConfigManager.getPlatform();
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

    @Operation(summary = "清除一条租户级大模型服务", description = "删除该供应商的行。解析未指定供应商时，若默认行已删除则回退到应用配置或环境变量中的平台级服务。")
    @DeleteMapping("/tenant/{topUnit}/{provider}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public void clearTenant(@PathVariable String topUnit,
                            @PathVariable String provider,
                            HttpServletRequest request) {
        assertTenantAdmin(topUnit, request);
        llmServiceConfigManager.clearTenant(topUnit, provider);
    }

    @Operation(summary = "解析可用的大模型服务", description = "指定 provider 时使用该租户的对应行；未指定时使用 IS_DEFAULT=1 的行。该行不可用时使用应用配置或环境变量中的平台级服务。仍未配置时返回错误码 712，data.object.code 为 LLM_SERVICE_UNCONFIGURED。响应不含密钥。")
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
