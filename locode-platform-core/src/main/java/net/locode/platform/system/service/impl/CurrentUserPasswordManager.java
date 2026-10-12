package net.locode.platform.system.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import net.locode.platform.framework.certification.ApiClientAuthenticationContext;
import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.CheckFailLogs;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.PasswordChangeChallengeManager;
import net.locode.platform.system.service.UserAuthManager;
import net.locode.platform.system.service.UserInfoManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 自助改密与当前自动登录凭据撤销在同一事务内完成。 */
@Service
public class CurrentUserPasswordManager {
    @Autowired private UserInfoDao userInfoDao;
    @Autowired private UserInfoManager userInfoManager;
    @Autowired private UserAuthManager userAuthManager;
    @Autowired private LoginInfoDao loginInfoDao;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private PasswordChangeChallengeManager challenges;

    @Transactional
    public void changePassword(LoginDto dto, HttpServletRequest request) {
        if (ApiClientAuthenticationContext.getPrincipal(request) != null
                || McpAccessTokenAuthenticationContext.getPrincipal(request) != null) {
            throw denied();
        }
        HttpSession session = request.getSession(false);
        UserInfo sessionUser = session != null && session.getAttribute("userInfo") instanceof UserInfo user ? user : null;
        LoginInfo login = session != null && session.getAttribute("loginInfo") instanceof LoginInfo info ? info : null;
        boolean authenticated = sessionUser != null && login != null
                && sessionUser.getUserCode().equals(login.getUserCode())
                && session.getId().equals(login.getAccessToken());
        String userCode = authenticated ? sessionUser.getUserCode() : challenges.resolve(request);
        if (StringUtils.isNotBlank(dto.getUserCode()) && !userCode.equals(dto.getUserCode())) {
            throw denied();
        }
        if (StringUtils.isNotBlank(dto.getUsername())) {
            UserInfo requested = userAuthManager.fetchLoginUser(dto.getUsername());
            if (requested == null || !userCode.equals(requested.getUserCode())) {
                throw denied();
            }
        }
        UserInfo user = userInfoDao.getObjectById(userCode);
        if (user == null || ConstValueRepo.DATA_VALID_STATUS_FALSE.equals(user.getUserStatus())) {
            throw denied();
        }
        if (!authenticated && (user.getPwdExpiredTime() == null
                || !user.getPwdExpiredTime().before(DatetimeOpt.currentUtilDate()))) {
            throw denied();
        }
        if (CheckFailLogs.isLocked(userCode)) {
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                    I18nSupport.getMessage("error.302.user_is_locked"));
        }
        if (!passwordEncoder.checkPassword(user, dto.getPassword())) {
            CheckFailLogs.plusCheckFail(userCode);
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.password_not_match"));
        }
        if (passwordEncoder.isWeakPassword(dto.getNewPassword(), 6)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.weak_password"));
        }
        if (!authenticated) {
            challenges.consume(request, userCode);
        }
        dto.setUserCode(userCode);
        dto.setUsername(null);
        userInfoManager.changeUserPassword(dto, 1);
        if (authenticated) {
            loginInfoDao.closeAutoLogin(userCode, login.getLoginSource(), login.getAccessToken());
        }
        CheckFailLogs.removeCheckFail(userCode);
    }

    private ObjectException denied() {
        return new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.can_only_operate_own_account"));
    }
}
