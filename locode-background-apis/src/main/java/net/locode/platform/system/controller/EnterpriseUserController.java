package net.locode.platform.system.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.image.CaptchaImageUtil;
import com.centit.support.security.SecurityOptUtils;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.EnterpriseUserManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

/**
 * @author codefan@sina.com
 * 企业用户：和企业自己的用户对接，目前仅支持LDAP协议的企业用户目录
 * 企业用户接口，包括：用户同步（同步用户和组织），用户登录，登录时自动创建用户
 * 创建时间：2018年5月17日 下午5:05:05
 */
@Tag(name = "企业用户接口：用户和机构同步、登录、创建", description = "和企业自己的用户目录对接，目前仅支持LDAP协议的企业用户目录")
@Controller
@RequestMapping("/sys/enterprise")
public class EnterpriseUserController extends BaseController {

    @Autowired
    private EnterpriseUserManager enterpriseUserManager;

    //TODO 接口列表
    // 1. 新建租户的企业用户目录，类型ldap

    // 2. 删除租户的企业用户目录

    // 3. 修改租户的企业用户目录

    // 4. 获取租户的企业用户目录

    // 5. 同步用户和机构

    // 6. 查询系统中支持登录的用户目录，用户企业登录页面

    // 7. 登录, 登录时可以自动创建用户
    @Operation(summary = "LDAP用户登录", description = "使用活动目录用户名密码登录")
    @RequestMapping(value = "/login", method = RequestMethod.POST)
    @WrapUpResponseBody
    public JSONObject enterpriseLogin(@RequestBody LoginDto loginInfo, HttpServletRequest request) {
        boolean ajaxCheckResult = BooleanBaseOpt.castObjectToBoolean(
                request.getSession().getAttribute(SessionDataUtils.AJAX_CHECK_CAPTCHA_RESULT), false);
        if(! ajaxCheckResult) {
            String sessionCheckCode = StringBaseOpt.castObjectToString(
                    request.getSession().getAttribute(CaptchaImageUtil.SESSIONCHECKCODE));
            request.getSession().removeAttribute(CaptchaImageUtil.SESSIONCHECKCODE);
            if (!CaptchaImageUtil.checkcodeMatch(sessionCheckCode, loginInfo.getCheckCode())) {
                throw new ObjectException(701, getI18nMessage("error.701.invalid_check_code", request));
            }
        } else {
            request.getSession().setAttribute(SessionDataUtils.AJAX_CHECK_CAPTCHA_RESULT, false);
        }
        // 记录日志 - 登录
        loginInfo.setUsername(SecurityOptUtils.decodeSecurityString(loginInfo.getUsername()));
        loginInfo.setPassword(SecurityOptUtils.decodeSecurityString(loginInfo.getPassword()));
        UserInfo userInfo = enterpriseUserManager.enterpriseLogin(loginInfo, request);
        return userInfo.toJsonWithoutSensitive();
    }
}
