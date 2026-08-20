package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.security.SecurityOptUtils;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ResponseSingleData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.TenantUserDirectory;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.LdapUserManager;
import net.locode.platform.system.service.TenantUserDirectoryManager;
import net.locode.platform.system.utils.LoginUtil;
import net.locode.platform.system.utils.UserInfoUtil;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * LDAP 专属接口，只负责 LDAP 认证和 LDAP 用户、机构同步。
 */
@Tag(name = "LDAP 用户接口", description = "LDAP 用户认证以及用户、机构同步")
@Controller
@RequestMapping("/sys/ldap")
public class LdapUserController extends BaseController {

    @Autowired
    private LdapUserManager ldapUserManager;

    @Autowired
    private TenantUserDirectoryManager tenantUserDirectoryManager;

    @Operation(summary = "同步 LDAP 用户和机构")
    @PostMapping("/sync/{directoryId}")
    @WrapUpResponseBody
    public ResponseData synchroniseDirectory(@Parameter(description = "目录ID") @PathVariable String directoryId,
                                             HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        TenantUserDirectory directory = tenantUserDirectoryManager.getTenantUserDirectoryById(directoryId);
        if (directory == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED, "用户目录不存在");
        }
        SecurityMetadata.assertTenantAdmin(directory.getTopUnit(), currentUser.getUserCode());
        int result = ldapUserManager.synchroniseUserDirectory(directory);
        ResponseSingleData response = ResponseData.makeResponseData(result);
        if (result < 0) {
            response.setCode(ResponseData.ERROR_PROCESS_FAILED);
            response.setMessage(getI18nMessage("error.704.ldap_sync_failed", request));
        }
        return response;
    }

    @Operation(summary = "LDAP 用户登录", description = "使用 LDAP 目录用户名密码登录")
    @PostMapping("/login")
    @WrapUpResponseBody
    public JSONObject enterpriseLogin(@RequestBody LoginDto loginInfo, HttpServletRequest request) {
        LoginUtil.verifyCheckCode(request, loginInfo.getCheckCode());
        loginInfo.setUsername(SecurityOptUtils.decodeSecurityString(loginInfo.getUsername()));
        loginInfo.setPassword(SecurityOptUtils.decodeSecurityString(loginInfo.getPassword()));
        UserInfo userInfo = ldapUserManager.enterpriseLogin(loginInfo, request);
        OperationLogCenter.log(OperationLog.create()
                .module("auth").method("ldapLogin")
                .user(userInfo.getUserCode())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("LDAP 用户登录：" + userInfo.getUserName() + "(" + userInfo.getUserCode() + ")"));
        return UserInfoUtil.toJsonWithoutSensitive(userInfo);
    }
}
