package net.locode.platform.system.utils;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;

public abstract class LoginInfoUtil {

    public static LoginInfo createLoginInfo(HttpServletRequest request, UserInfo userInfo,
                                            String loginSource ,boolean autoLogin,
                                            String topUnit, String applicationId) {
        LoginInfo logInfo = new LoginInfo();
        logInfo.setUserCode(userInfo.getUserCode());
        logInfo.setLoginSource(StringUtils.isBlank(loginSource) ?
                ConstValueRepo.USER_LOGIN_DEFAULT_SOURCE : loginSource);
        logInfo.setLoginType(ConstValueRepo.USER_LOGIN_TYPE_ENTERPRISE);
        logInfo.setAuthLevel(1);
        logInfo.setAccessToken(request.getSession().getId());
        logInfo.setTopUnit(topUnit);
        logInfo.setApplicationId(applicationId);
        logInfo.setLoginIp(WebOptUtils.getRequestAddr(request));
        logInfo.setAutoLogin(autoLogin);
        return logInfo;
    }
}
