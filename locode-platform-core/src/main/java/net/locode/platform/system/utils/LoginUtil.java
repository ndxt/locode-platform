package net.locode.platform.system.utils;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.image.CaptchaImageUtil;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;

public abstract class LoginUtil {

    public static LoginInfo createLoginInfo(HttpServletRequest request, UserInfo userInfo,
                                            String loginSource ,boolean autoLogin,
                                            String topUnit, String applicationId) {
        LoginInfo logInfo = new LoginInfo();
        logInfo.setUserCode(userInfo.getUserCode());
        logInfo.setLoginSource(StringUtils.isBlank(loginSource) ?
                ConstValueRepo.USER_LOGIN_DEFAULT_SOURCE : loginSource);
        logInfo.setLoginType(ConstValueRepo.USER_LOGIN_TYPE_ENTERPRISE);
        logInfo.setAuthLevel(1);
        logInfo.setTopUnit(topUnit);
        logInfo.setApplicationId(applicationId);
        logInfo.setLoginIp(WebOptUtils.getRequestAddr(request));
        logInfo.setAutoLogin(autoLogin);
        return logInfo;
    }

    /**
     * 校验图形验证码。校验通过则直接返回；不通过则抛出 {@link ObjectException}。
     *
     * @param request   当前 HTTP 请求，用于读写 session 中的验证码相关信息
     * @param checkCode 用户提交的验证码
     */
    public static void verifyCheckCode(HttpServletRequest request, String checkCode) {
        boolean ajaxCheckResult = BooleanBaseOpt.castObjectToBoolean(
                request.getSession().getAttribute(ConstValueRepo.AJAX_CHECK_CAPTCHA_RESULT), false);
        if (!ajaxCheckResult) {
            String sessionCheckCode = StringBaseOpt.castObjectToString(
                    request.getSession().getAttribute(CaptchaImageUtil.SESSIONCHECKCODE));
            request.getSession().removeAttribute(CaptchaImageUtil.SESSIONCHECKCODE);
            if (!CaptchaImageUtil.checkcodeMatch(sessionCheckCode, checkCode)) {
                throw new ObjectException(701, I18nSupport.getMessage(
                        "error.701.invalid_check_code", WebOptUtils.getCurrentLocale(request)));
            }
        } else {
            request.getSession().setAttribute(ConstValueRepo.AJAX_CHECK_CAPTCHA_RESULT, false);
        }
    }
}
