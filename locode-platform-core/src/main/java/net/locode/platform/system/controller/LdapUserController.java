package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.image.CaptchaImageUtil;
import com.centit.support.security.SecurityOptUtils;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ResponseSingleData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.TenantUserDirectory;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.EnterpriseUserManager;
import net.locode.platform.system.utils.UserInfoUtil;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * @author codefan@sina.com
 * 企业用户：和企业自己的用户对接，目前仅支持LDAP协议的企业用户目录
 * 企业用户接口，包括：用户同步（同步用户和组织），用户登录，登录时自动创建用户
 * 创建时间：2018年5月17日 下午5:05:05
 */
@Tag(name = "企业用户接口：用户和机构同步、登录、创建", description = "和企业自己的用户目录对接，目前仅支持LDAP协议的企业用户目录")
@RestController
@RequestMapping("/sys/ldap")
public class LdapUserController extends BaseController {

    @Autowired
    private EnterpriseUserManager enterpriseUserManager;

    @Operation(summary = "新建租户的企业用户目录")
    @PostMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "directory.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    public void createDirectory(@RequestBody TenantUserDirectory directory, HttpServletRequest request) {
        if (StringUtils.isBlank(directory.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.topunit_required"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        directory.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        directory.setLastUpdator(currentUser.getUserCode());
        enterpriseUserManager.saveTenantUserDirectory(directory);
    }

    @Operation(summary = "删除租户的企业用户目录")
    @DeleteMapping("/{directoryId}")
    @WrapUpResponseBody
    public void deleteDirectory(@Parameter(description = "目录ID") @PathVariable String directoryId,
                                HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        TenantUserDirectory directory = enterpriseUserManager.getTenantUserDirectoryById(directoryId);
        SecurityMetadata.assertTenantAdmin(directory.getTopUnit(), currentUser.getUserCode());
        enterpriseUserManager.deleteTenantUserDirectoryById(directoryId);
    }

    @Operation(summary = "修改租户的企业用户目录")
    @PutMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "directory.topUnit", groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    public void updateDirectory(@RequestBody TenantUserDirectory directory,
                                HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        directory.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        directory.setLastUpdator(currentUser.getUserCode());
        enterpriseUserManager.updateTenantUserDirectory(directory);
    }

    @Operation(summary = "获取租户的企业用户目录列表")
    @GetMapping("list/{topUnit}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN)
    public List<TenantUserDirectory> listDirectory(@Parameter(description = "租户代码") @PathVariable String topUnit) {
        return enterpriseUserManager.listTenantUserDirectory(topUnit);
    }

    @Operation(summary = "同步用户和机构")
    @PostMapping("/sync/{directoryId}")
    @WrapUpResponseBody
    public ResponseData synchroniseDirectory(@Parameter(description = "目录ID") @PathVariable String directoryId,
                                             HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        TenantUserDirectory directory = enterpriseUserManager.getTenantUserDirectoryById(directoryId);
        SecurityMetadata.assertTenantAdmin(directory.getTopUnit(), currentUser.getUserCode());
        int result = enterpriseUserManager.synchroniseUserDirectory(directory);
        ResponseSingleData response = ResponseData.makeResponseData(result);
        if (result < 0) {
            response.setCode(ResponseData.ERROR_PROCESS_FAILED);
            response.setMessage(getI18nMessage("error.704.ldap_sync_failed", request));
        }
        return response;
    }

    @Operation(summary = "查询系统中支持登录的用户目录")
    @GetMapping("/listCanLogin")
    @WrapUpResponseBody
    public List<TenantUserDirectory> listLoginDirectory() {
        return enterpriseUserManager.listLoginUserDirectory();
    }

    @Operation(summary = "LDAP用户登录", description = "使用活动目录用户名密码登录")
    @RequestMapping(value = "/login", method = RequestMethod.POST)
    @WrapUpResponseBody
    public JSONObject enterpriseLogin(@RequestBody LoginDto loginInfo, HttpServletRequest request) {
        boolean ajaxCheckResult = BooleanBaseOpt.castObjectToBoolean(
                request.getSession().getAttribute(ConstValueRepo.AJAX_CHECK_CAPTCHA_RESULT), false);
        if(! ajaxCheckResult) {
            String sessionCheckCode = StringBaseOpt.castObjectToString(
                    request.getSession().getAttribute(CaptchaImageUtil.SESSIONCHECKCODE));
            request.getSession().removeAttribute(CaptchaImageUtil.SESSIONCHECKCODE);
            if (!CaptchaImageUtil.checkcodeMatch(sessionCheckCode, loginInfo.getCheckCode())) {
                throw new ObjectException(701, getI18nMessage("error.701.invalid_check_code", request));
            }
        } else {
            request.getSession().setAttribute(ConstValueRepo.AJAX_CHECK_CAPTCHA_RESULT, false);
        }
        // 记录日志 - 登录
        loginInfo.setUsername(SecurityOptUtils.decodeSecurityString(loginInfo.getUsername()));
        loginInfo.setPassword(SecurityOptUtils.decodeSecurityString(loginInfo.getPassword()));
        UserInfo userInfo = enterpriseUserManager.enterpriseLogin(loginInfo, request);
        return UserInfoUtil.toJsonWithoutSensitive(userInfo);
    }
}
