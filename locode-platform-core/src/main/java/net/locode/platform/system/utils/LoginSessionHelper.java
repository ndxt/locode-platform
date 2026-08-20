package net.locode.platform.system.utils;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dto.LoginContext;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;

/**
 * 统一的登录收尾逻辑：构建 {@link LoginInfo}、写入 Session、落库登录记录。
 * 各认证方式（密码、LDAP、第三方 OAuth、后续的 USBKey/生物识别等）在完成身份校验后，
 * 统一调用这里完成登录收尾，避免各自手写重复且容易漂移的收尾代码。
 */
public final class LoginSessionHelper {

    private LoginSessionHelper() {
    }

    public static UserInfo completeLogin(HttpServletRequest request, UserInfo userInfo, LoginContext ctx,
                                          SessionDataManager sessionDataManager, LoginInfoDao loginInfoDao) {
        LoginInfo loginInfo = LoginUtil.createLoginInfo(request, userInfo, ctx.getLoginSource(),
                ctx.isAutoLogin(), ctx.getTopUnit(), ctx.getApplicationId());
        loginInfo.setLoginType(ctx.getMethodCode());
        loginInfo.setAuthLevel(ctx.getAuthLevel());
        sessionDataManager.setSessionData(request, userInfo, loginInfo);
        loginInfoDao.saveLoginInfo(loginInfo);
        OperationLogCenter.log(OperationLog.create()
                .module("auth").method("login")
                .user(userInfo.getUserCode())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("用户登录("+loginInfo.getLoginType()+")：" + userInfo.getUserName() + "(" + userInfo.getUserCode() + ")"));

        return userInfo;
    }

    /**
     * 自动登录场景下 {@link LoginInfo} 是已有记录（复用 accessToken 换出的那一行），
     * 只需要写 Session 并落库更新，不需要重新构建。
     */
    public static UserInfo completeAutoLogin(HttpServletRequest request, UserInfo userInfo, LoginInfo loginInfo,
                                              SessionDataManager sessionDataManager, LoginInfoDao loginInfoDao) {
        sessionDataManager.setSessionData(request, userInfo, loginInfo);
        loginInfoDao.updateLoginInfo(loginInfo);
        OperationLogCenter.log(OperationLog.create()
                .module("auth").method("autoLogin")
                .user(userInfo.getUserCode())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("用户根据token自动登录：" + userInfo.getUserName() + "(" + userInfo.getUserCode() + ")"));
        return userInfo;
    }
}
