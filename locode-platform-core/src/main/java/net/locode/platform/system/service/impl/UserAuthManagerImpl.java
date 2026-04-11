package net.locode.platform.system.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.CheckFailLogs;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.framework.utils.DataValidateUtils;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dao.UserBindInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserBindInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UserAuthManager;
import net.locode.platform.system.utils.LoginInfoUtil;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Set;

@Service
@Transactional
public class UserAuthManagerImpl implements UserAuthManager {

    @Autowired
    protected UserInfoDao userInfoDao;

    @Autowired
    protected LoginInfoDao loginInfoDao;

    @Autowired
    protected UserBindInfoDao userBindInfoDao;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private RolePowerDao rolePowerDao;

    @Autowired
    protected PasswordEncoder passwordEncoder;

    @Override
    public UserInfo fetchLoginUser(String userId) {
        if(StringUtils.isBlank(userId)){
            return null;
        }
        if(userId.indexOf('@') >=0 ){//邮箱
            return userInfoDao.getObjectByProperties(
                    CollectionsOpt.createHashMap("emailId", userId));
        }
        if(DataValidateUtils.isCellPhoneNumber(userId)){//手机
            return userInfoDao.getObjectByProperties(
                    CollectionsOpt.createHashMap("phoneNumber", userId));
        }
        return userInfoDao.getObjectByProperties(
                CollectionsOpt.createHashMap("loginName", userId));
    }

    @Override
    public boolean checkUserId(String userId){
        UserInfo userInfo = fetchLoginUser(userId);
        return userInfo == null;
    }

    @Override
    public UserInfo userLogin(LoginDto loginUser, HttpServletRequest request){
        UserInfo userInfo = this.fetchLoginUser(loginUser.getUsername());
        if(userInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.user_not_exist"));
        }
        if(ConstValueRepo.DATA_VALID_STATUS_FALSE.equals(userInfo.getUserStatus())){
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                    "该用户已被注销！");
        }
        if(CheckFailLogs.isLocked(userInfo.getUserCode())){
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                    "该用户因多次输入错误密码，已被锁定，请稍后再试！");
        }
        if(!passwordEncoder.checkPassword(userInfo, loginUser.getPassword())){

            CheckFailLogs.plusCheckFail(userInfo.getUserCode());
            int hasTryTimes = CheckFailLogs.getHasTriedTimes(userInfo.getUserCode());
            if(hasTryTimes > 0){
                throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                        "用户名和密码不匹配，这是第" + hasTryTimes + "尝试！");
            }
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                    "用户名和密码不匹配！");
        }
        CheckFailLogs.removeCheckFail(userInfo.getUserCode());

        if(userInfo.getPwdExpiredTime() != null && userInfo.getPwdExpiredTime().before(DatetimeOpt.currentUtilDate())){
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                    "密码已过期，请重新设置密码！");
        }

        // 记录登录信息
        UserBindInfo userBindInfo = StringUtils.isBlank(loginUser.getLoginSource())? null :
                userBindInfoDao.getBindInfoByID(userInfo.getUserCode(), loginUser.getLoginSource());
        LoginInfo loginInfo = LoginInfoUtil.createLoginInfo(request, userInfo,
                StringUtils.isBlank(loginUser.getLoginSource())?
                        ConstValueRepo.USER_LOGIN_DEFAULT_SOURCE :loginUser.getLoginSource(),
                loginUser.getAutoLogin(),
                StringUtils.isBlank(loginUser.getTopUnit())?
                        ConstValueRepo.SYSTEM_TENANT_TOP_UNIT : loginUser.getTopUnit(),
                loginUser.getApplicationId());
        if(userBindInfo != null){
            loginInfo.setLoginType(ConstValueRepo.USER_LOGIN_TYPE_DEVICE);
            loginInfo.setAuthLevel(2);
        }else{
            loginInfo.setLoginType(ConstValueRepo.USER_LOGIN_TYPE_PWD);
            loginInfo.setAuthLevel(1);
        }
        // 保存 session 数据
        SessionDataUtils.setSessionUser(request, userInfo);
        SessionDataUtils.setSessionLoginInfo(request, loginInfo);
        loginInfoDao.saveLoginInfo(loginInfo);
        return userInfo;
    }

    @Override
    public UserInfo userAutoLogin(LoginDto loginUser, HttpServletRequest request){
        LoginInfo loginInfo = loginInfoDao.fetchLoginInfo(loginUser.getUserCode(), loginUser.getAccessToken());
        if(loginInfo == null){
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                I18nSupport.getMessage("error.611.autologin_error"));
        }
        UserInfo userInfo = this.fetchLoginUser(loginUser.getUsername());
        if(userInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.user_not_exist"));
        }
        loginInfo.setAuthLevel(1);
        if(StringUtils.isNotBlank(loginUser.getTopUnit())) {
            loginInfo.setTopUnit(loginUser.getTopUnit());
        }
        if(StringUtils.isNotBlank(loginUser.getApplicationId())) {
            loginInfo.setApplicationId(loginUser.getApplicationId());
        }
        loginInfo.setLoginIp(WebOptUtils.getRequestAddr(request));
        loginInfo.setLoginType(ConstValueRepo.USER_LOGIN_TYPE_AUTO_LOGIN);
        loginInfo.setAuthLevel(1);
        // 保存 session 数据
        SessionDataUtils.setSessionUser(request, userInfo);
        SessionDataUtils.setSessionLoginInfo(request, loginInfo);
        loginInfoDao.updateLoginInfo(loginInfo);
        return userInfo;
    }

    @Override
    public void userLogout(LoginInfo loginInfo){
        loginInfoDao.closeAutoLogin(loginInfo.getUserCode(), loginInfo.getLoginSource());
    }

    @Override
    public Set<String> getUserOptPowers(String userCode, String applicationId) {
        ApplicationInfo applicationInfo = applicationInfoDao.getObjectById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(I18nSupport.getMessage("error.604.application_not_found", applicationId));
        }

        List<String> userRoles = SecurityMetadata.getUserRolesByTopUnit(applicationInfo.getTopUnit(), userCode);
        if (userRoles == null || userRoles.isEmpty()) {
            return null;
        }
        return rolePowerDao.listApiIdsByRoleCodesAndAppId(userRoles, applicationId);
    }
}
