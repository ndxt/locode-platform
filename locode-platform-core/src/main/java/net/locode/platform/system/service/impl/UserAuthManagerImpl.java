package net.locode.platform.system.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.common.TreeNode;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.dde.dao.RolePowerDao;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.CheckFailLogs;
import net.locode.platform.framework.session.SessionDataManager;
import net.locode.platform.framework.utils.DataValidateUtils;
import net.locode.platform.system.auth.PasswordAuthenticationMethod;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dao.UserBindInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserRoleDao;
import net.locode.platform.system.dto.LoginContext;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.LoginInfo;
import net.locode.platform.system.po.UserBindInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UserAuthManager;
import net.locode.platform.system.service.CurrentUserPasswordManager;
import net.locode.platform.system.utils.LoginSessionHelper;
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
    private ModuleInfoDao moduleInfoDao;

    @Autowired
    private UserRoleDao userRoleDao;

    @Autowired
    protected PasswordEncoder passwordEncoder;

    @Autowired
    private SessionDataManager sessionDataManager;

    @Autowired
    private CurrentUserPasswordManager currentUserPasswordManager;

    @Override
    public UserInfo fetchLoginUser(String userId) {
        if(StringUtils.isBlank(userId)){
            return null;
        }
        if(userId.indexOf('@') >=0 ){//邮箱
            return userInfoDao.getUserByEmailId(userId);
        }
        if(DataValidateUtils.isCellPhoneNumber(userId)){//手机
            return userInfoDao.getUserByPhoneNumber(userId);
        }
        return userInfoDao.getUserByLoginName(userId);
    }

    @Override
    public boolean checkUserId(String userId){
        UserInfo userInfo = fetchLoginUser(userId);
        return userInfo == null;
    }

    @Override
    public UserInfo userLogin(LoginDto loginUser, HttpServletRequest request){
        currentUserPasswordManager.clearPasswordChangeChallenge(request);
        UserInfo userInfo = validatePasswordCredential(loginUser, request);
        String topUnit = StringUtils.isBlank(loginUser.getTopUnit())
                ? ConstValueRepo.SYSTEM_TENANT_TOP_UNIT : loginUser.getTopUnit();

        // 记录登录信息
        UserBindInfo userBindInfo = StringUtils.isBlank(loginUser.getLoginSource())? null :
                userBindInfoDao.getBindInfoByID(userInfo.getUserCode(), loginUser.getLoginSource());
        LoginContext ctx = LoginContext.builder()
                .loginSource(StringUtils.isBlank(loginUser.getLoginSource())?
                        ConstValueRepo.USER_LOGIN_DEFAULT_SOURCE : loginUser.getLoginSource())
                .autoLogin(loginUser.getAutoLogin())
                .topUnit(topUnit)
                .applicationId(loginUser.getApplicationId())
                .methodCode(userBindInfo != null ? ConstValueRepo.USER_LOGIN_TYPE_DEVICE : ConstValueRepo.USER_LOGIN_TYPE_PWD)
                .authLevel(userBindInfo != null ? 2 : 1)
                .build();
        return LoginSessionHelper.completeLogin(request, userInfo, ctx, sessionDataManager, loginInfoDao);
    }

    /**
     * 校验用户名/手机号/邮箱 + 密码凭证，返回校验通过的用户；不写 Session、不落登录记录。
     * 供 {@link PasswordAuthenticationMethod} 复用，避免和 {@link #userLogin} 重复实现校验逻辑。
     */
    @Override
    public UserInfo validatePasswordCredential(LoginDto loginUser) {
        return validatePasswordCredential(loginUser, null);
    }

    private UserInfo validatePasswordCredential(LoginDto loginUser, HttpServletRequest request) {
        UserInfo userInfo = this.fetchLoginUser(loginUser.getUsername());
        if(userInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.user_not_exist"));
        }
        if(ConstValueRepo.DATA_VALID_STATUS_FALSE.equals(userInfo.getUserStatus())){
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                I18nSupport.getMessage("error.611.user_deregistered"));
        }
        if(CheckFailLogs.isLocked(userInfo.getUserCode())){
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                I18nSupport.getMessage("error.302.user_is_locked"));
        }
        if(!passwordEncoder.checkPassword(userInfo, loginUser.getPassword())){

            CheckFailLogs.plusCheckFail(userInfo.getUserCode());
            int hasTryTimes = CheckFailLogs.getHasTriedTimes(userInfo.getUserCode());
            if(hasTryTimes > 0){
                throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                    I18nSupport.getMessage("error.611.password_not_match_with_tries", hasTryTimes));
            }
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                I18nSupport.getMessage("error.611.password_not_match"));
        }
        CheckFailLogs.removeCheckFail(userInfo.getUserCode());

        if(userInfo.getPwdExpiredTime() != null && userInfo.getPwdExpiredTime().before(DatetimeOpt.currentUtilDate())){
            if (request != null) {
                currentUserPasswordManager.issuePasswordChangeChallenge(request, userInfo.getUserCode());
            }
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                I18nSupport.getMessage("error.611.password_expired"));
        }
        return userInfo;
    }

    @Override
    public UserInfo userAutoLogin(LoginDto loginUser, HttpServletRequest request){
        LoginInfo loginInfo = loginInfoDao.fetchLoginInfo(loginUser.getUserCode(), loginUser.getAccessToken());
        if(loginInfo == null){
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                I18nSupport.getMessage("error.611.autologin_error"));
        }
        // 自动登录凭证已经通过 userCode + accessToken 校验；必须以凭证中的
        // userCode 取用户，不能再信任客户端提交的 username，否则有效 token
        // 持有者可以把另一个用户写入当前 Session。
        UserInfo userInfo = userInfoDao.getObjectById(loginInfo.getUserCode());
        if(userInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.user_not_exist"));
        }
        if(StringUtils.isNotBlank(loginUser.getTopUnit())) {
            loginInfo.setTopUnit(loginUser.getTopUnit());
        }
        if(StringUtils.isNotBlank(loginUser.getApplicationId())) {
            loginInfo.setApplicationId(loginUser.getApplicationId());
        }
        loginInfo.setLoginIp(WebOptUtils.getRequestAddr(request));
        loginInfo.setLoginType(ConstValueRepo.USER_LOGIN_TYPE_AUTO_LOGIN);
        loginInfo.setAuthLevel(1);
        return LoginSessionHelper.completeAutoLogin(request, userInfo, loginInfo, sessionDataManager, loginInfoDao);
    }

    @Override
    public void userLogout(LoginInfo loginInfo){
        loginInfoDao.closeAutoLogin(loginInfo.getUserCode(), loginInfo.getLoginSource());
    }

    @Override
    public Set<String> listUserOptPowers(String userCode, String applicationId) {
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

    @Override
    public JSONArray listUserApplications(String topUnit, String userCode) {
        return userRoleDao.listUserApplications(topUnit, userCode);
    }

    @Override
    public List<TreeNode<ModuleInfo>> listUserOptModules(String userCode, String applicationId) {
        ApplicationInfo application = applicationInfoDao.getObjectById(applicationId);
        if (application == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.application_not_found"));
        }
        List<String> roles = SecurityMetadata.getUserRolesByTopUnit(application.getTopUnit(), userCode);
        List<ModuleInfo> modules = moduleInfoDao.listUserOptModules(applicationId, roles);
        // 补齐纯目录祖先，但未授权祖先不能借此开放入口页面。
        java.util.Map<String, ModuleInfo> ancestors = new java.util.LinkedHashMap<>();
        for (ModuleInfo module : moduleInfoDao.listModulesByApp(applicationId, false)) {
            ancestors.put(module.getModuleId(), module);
        }
        // Migration is an administrative entry, with the same scope enforced again by its Gateway.
        if (net.locode.platform.migration.service.MigrationPolicy.APPLICATION.equals(applicationId)) {
            modules = new java.util.ArrayList<>(modules);
            modules.removeIf(module -> net.locode.platform.migration.service.MigrationPolicy.MENU_IDS.contains(module.getModuleId()));
            if (net.locode.platform.migration.service.MigrationPolicy.TENANT.equals(application.getTopUnit())
                    && SecurityMetadata.isTenantAdmin(application.getTopUnit(), userCode)) {
                for (ModuleInfo module : ancestors.values()) {
                    if (java.util.Set.of("P5r46zx8-bdm", "P5r46zx8-bdm-overview").contains(module.getModuleId())) { modules.add(module); }
                }
            }
        }
        return completeModuleTree(modules, ancestors);
    }

    @Override
    public List<TreeNode<ModuleInfo>> listAnonymousOptModules(String applicationId) {
        ApplicationInfo application = applicationInfoDao.getObjectById(applicationId);
        if (application == null || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(application.getAppStatus())) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.application_not_found"));
        }
        List<ModuleInfo> modules = moduleInfoDao.listUserOptModules(applicationId, List.of(ConstValueRepo.ROLE_CODE_ANONYMOUS));
        if (net.locode.platform.migration.service.MigrationPolicy.APPLICATION.equals(applicationId)) {
            modules = new java.util.ArrayList<>(modules);
            modules.removeIf(module -> net.locode.platform.migration.service.MigrationPolicy.MENU_IDS.contains(module.getModuleId()));
        }
        java.util.Map<String, ModuleInfo> ancestors = new java.util.LinkedHashMap<>();
        for (ModuleInfo module : moduleInfoDao.listModulesByApp(applicationId, false)) ancestors.put(module.getModuleId(), module);
        return completeModuleTree(modules, ancestors);
    }

    private static List<TreeNode<ModuleInfo>> completeModuleTree(List<ModuleInfo> modules, java.util.Map<String, ModuleInfo> ancestors) {
        java.util.Set<String> included = new java.util.HashSet<>();
        modules.forEach(module -> included.add(module.getModuleId()));
        java.util.List<ModuleInfo> treeModules = new java.util.ArrayList<>(modules);
        for (ModuleInfo module : modules) {
            String parentId = module.getPreModuleId();
            while (StringUtils.isNotBlank(parentId) && included.add(parentId)) {
                ModuleInfo parent = ancestors.get(parentId);
                if (parent == null) {
                    break;
                }
                parent.setPageCode(null);
                treeModules.add(parent);
                parentId = parent.getPreModuleId();
            }
        }
        return CollectionsOpt.storedAsTree(treeModules,
                CollectionsOpt.mapParentAndChild(ModuleInfo::getModuleId , ModuleInfo::getPreModuleId));
    }
}
