package net.locode.platform.system.service.impl;

import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.utils.DataValidateUtils;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserRoleDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.dto.UserInfoDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.TenantManager;
import net.locode.platform.system.service.UserInfoManager;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.List;
import java.util.Map;

@Service
@Transactional
public class UserInfoManagerImpl implements UserInfoManager {

    private final static Logger logger = LoggerFactory.getLogger(UserInfoManagerImpl.class);
    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    protected UserInfoDao userInfoDao;

    @Autowired
    protected WorkGroupDao workGroupDao;

    @Autowired
    protected UserRoleDao userRoleDao;

    @Autowired
    protected UserUnitDao userUnitDao;

    @Autowired
    protected PasswordEncoder passwordEncoder;

    @Autowired
    private TenantManager tenantManager;

    private static void checkLoginName(String loginName) {
        if(loginName.contains("@")) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "登录名不能包含'@'这个特殊符号！");
        }
        if(DataValidateUtils.isCellPhoneNumber(loginName)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "登录名不能是手机号码！");
        }
    }

    @Override
    public UserInfo registerUser(UserInfoDto userInfo) {
        if(StringUtils.isBlank(userInfo.getUserName()) ||
                StringUtils.isBlank(userInfo.getLoginName()) ||
                StringUtils.isBlank(userInfo.getPassword()) ){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "数据校验不通过，请检查用户名、登录名、密码是否填写正确！");
        }
        UserInfo newUser = new UserInfo();
        newUser.setUserName(userInfo.getUserName());
        newUser.setLoginName(userInfo.getLoginName());
        checkLoginName(newUser.getLoginName());
        if(userInfoDao.isExistsLoginName(userInfo.getUserCode(), userInfo.getLoginName())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "登录名已存在，请重新输入！");
        }
        if("P".equals(userInfo.getVerifyChannel())) {
            if (userInfoDao.isExistsPhoneNumber(userInfo.getUserCode(), userInfo.getPhoneNumber())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        "手机号已被别人注册，请重新输入您自己的手机号！");
            }
            newUser.setPhoneNumber(userInfo.getPhoneNumber());
        }

        if("E".equals(userInfo.getVerifyChannel())) {
            if (userInfoDao.isExistsEmailId(userInfo.getUserCode(), userInfo.getEmailId())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        "Email账号已被别人注册，请重新输入您的Email账号！");
            }
            newUser.setEmailId(userInfo.getEmailId());
        }

        newUser.setUserPin(passwordEncoder.encodePassword( newUser, userInfo.getPassword()));
        newUser.setUserType(ConstValueRepo.USER_TYPE_SELF_REGISTER);
        newUser.setPwdExpiredTime(DatetimeOpt.addDays(DatetimeOpt.currentUtilDate(),
                applicationProperties.getApp().getPswValidityPeriod()));
        newUser.setUserStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        userInfoDao.saveUserInfo(newUser);
        return newUser;
    }

    /**
     * 管理员 创建用户同时指定到 部门
     * @param userInfo 用户信息
     * @param userUnit 用户部门信息
     * @return 用户信息
     */
    @Override
    public UserInfo createUser(UserInfo userInfo, UserUnit userUnit) {
        tenantManager.assertCanCreateResource(userUnit.getTopUnit(), "U");
        userInfo.setUserPin("用户根据email或者phone找回密码");
        userInfo.setUserType(ConstValueRepo.USER_TYPE_ADMIN_CREATE);
        userInfo.setPwdExpiredTime(DatetimeOpt.addDays(DatetimeOpt.currentUtilDate(),
                applicationProperties.getApp().getPswValidityPeriod()));
        userInfo.setUserStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);

        userInfo.setPwdExpiredTime(DatetimeOpt.addDays(DatetimeOpt.currentUtilDate(),
                applicationProperties.getApp().getPswValidityPeriod()));

        userInfoDao.saveUserInfo(userInfo);
        userUnit.setUserCode(userInfo.getUserCode());
        userUnitDao.saveNewObject(userUnit);
        //刷新缓存
        CodeRepositoryCache.evictCache("UserInfo", userUnit.getTopUnit());
        CodeRepositoryCache.evictCache("UserUnit", userUnit.getTopUnit());
        return userInfo;
    }


    @Override
    public void blankOut(String userCode) {
        UserInfo userInfo = userInfoDao.getUserByCode(userCode);
        if(userInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "找不到对应的用户！");
        }
        if(! ConstValueRepo.USER_TYPE_SELF_REGISTER.equals(userInfo.getUserType())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "用户不是自行组册的，不能注销！");
        }
        userInfo.setUserStatus(ConstValueRepo.DATA_VALID_STATUS_FALSE);
        userInfoDao.updateObject(new String[]{"lastAccessToken", "userStatus"}, userInfo);
    }

    @Override
    public void updateUserInfo(UserInfo userInfo) {
        userInfoDao.updateUserInfo(userInfo);
    }

    @Override
    public void changeLoginName(String userCode, String loginName) {
        if(StringUtils.isBlank(loginName) || userInfoDao.isExistsLoginName(userCode, loginName)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "登录名已存在，请重新输入！");
        }
        checkLoginName(loginName);
        UserInfo userInfo = new UserInfo();
        userInfo.setUserCode(userCode);
        userInfo.setLoginName(loginName);
        userInfoDao.updateObject(new String[]{"loginName"}, userInfo);
    }

    @Override
    public void changePhoneNumber(String userCode, String phoneNumber) {
        if(StringUtils.isBlank(phoneNumber) || userInfoDao.isExistsPhoneNumber(userCode, phoneNumber)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "手机号已绑定到其他用户，请重新输入您自己的手机号！");
        }
        UserInfo userInfo = new UserInfo();
        userInfo.setUserCode(userCode);
        userInfo.setPhoneNumber(phoneNumber);
        userInfoDao.updateObject(new String[]{"phoneNumber"}, userInfo);
    }

    @Override
    public void changeEmailId(String userCode, String emailId) {
        if(StringUtils.isBlank(emailId) || userInfoDao.isExistsEmailId(userCode, emailId)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "Email账号绑定到其他用户，请重新输入您的Email账号！");
        }
        UserInfo userInfo = new UserInfo();
        userInfo.setUserCode(userCode);
        userInfo.setEmailId(emailId);
        userInfoDao.updateObject(new String[]{"emailId"}, userInfo);
    }

    /**
     * 修改密码
     * @param loginDto 登录信息
     * @param changType 1:用户修改， 2:后台修改 3：找回密码
     */
    @Override
    public void changeUserPassword(LoginDto loginDto, int changType) {
        UserInfo userInfo = userInfoDao.getUserByCode(loginDto.getUserCode());
        if(userInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "找不到对应的用户！");
        }
        if(changType == 1  && !passwordEncoder.checkPassword(userInfo, loginDto.getPassword())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "用户名和密码不匹配！");
        }

        if (passwordEncoder.isWeakPassword(loginDto.getNewPassword(), 6)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "新的密码强度太低，请输入符合要求的密码！");
        }
        userInfo.setUserPin(passwordEncoder.encodePassword(userInfo, loginDto.getNewPassword()));
        if(changType == 2) {
            userInfo.setPwdExpiredTime(DatetimeOpt.addDays(DatetimeOpt.currentUtilDate(), -1));
        } else {
            userInfo.setPwdExpiredTime(DatetimeOpt.addDays(DatetimeOpt.currentUtilDate(),
                    applicationProperties.getApp().getPswValidityPeriod()));
        }
        userInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        userInfoDao.updateObject(new String[]{"userPin","pwdExpiredTime","lastUpdateTime"}, userInfo);
    }

    @Override
    public void changeUserStatus(String userCode, String userStatus) {
        UserInfo userInfo = userInfoDao.getUserByCode(userCode);
        if(userInfo == null || ConstValueRepo.USER_TYPE_SELF_REGISTER.equals(userInfo.getUserType())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "用户不存在，或者自行组册的用户不能删除！");
        }
        if(! StringUtils.equalsAny(userStatus, ConstValueRepo.DATA_VALID_STATUS_TRUE,
                ConstValueRepo.DATA_VALID_STATUS_FALSE)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "请传入正确的用户状态！");
        }
        DatabaseOptUtils.doExecuteSql(userInfoDao,
                "update F_USER_INFO set USER_STATUS = ? where USER_CODE = ?",
                new Object[]{userStatus, userCode});
    }

    @Override
    public List<UserInfo> listUsersByProperties(Map<String, Object> filterMap, PageDesc pageDesc) {
        return userInfoDao.listUsersByProperties(filterMap, pageDesc);
    }

    @Override
    public List<UserInfo> listUsersByProperties(Map<String, Object> filterMap) {
        return userInfoDao.listObjectsByProperties(filterMap);
    }

    @Override
    public List<UserInfo> listUsersByCodes(Collection<String> userCodes) {
        return userInfoDao.listObjectsByProperties(
                CollectionsOpt.createHashMap("userCode_in", userCodes));
    }

    @Override
    public UserInfo getUserByCode(String userCode){
        return userInfoDao.getUserByCode(userCode);
    }

    /**
     * 删除用户 或者将 用户从租户中移除
     * @param topUnit 租户代码
     * @param userCode 用户代码
     * @param force 强制删除
     */
    @Override
    public void deleteUser(String topUnit, String userCode, boolean force) {
        UserInfo userInfo = userInfoDao.getUserByCode(userCode);
        if(userInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "找不到对应的用户！");
        }
        //判断用户和租户的关系
        WorkGroup workGroup = workGroupDao.getMember(topUnit, userCode);
        if(workGroup!=null && workGroup.getRoleCode().equals(ConstValueRepo.GROUP_ROLE_TENANT_OWNER)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "不能移出租户归属人！");
        }

        if(ConstValueRepo.USER_TYPE_SELF_REGISTER.equals(userInfo.getUserType())){
            userUnitDao.deleteUserUnitByUser(topUnit, userCode);
            workGroupDao.deleteUserFromTenant(topUnit, userCode);
            userRoleDao.deleteUserRoleByUserCode(topUnit, userCode);
            logger.info("自行注册的用户已从本租户中移除，不能直接删除！");
            return;
        }
        List<String> allTenants = userUnitDao.listUserTenantCodes(userCode);
        if(allTenants == null || allTenants.size() > 1 || !allTenants.contains(topUnit)){
            userUnitDao.deleteUserUnitByUser(topUnit, userCode);
            workGroupDao.deleteUserFromTenant(topUnit, userCode);
            userRoleDao.deleteUserRoleByUserCode(topUnit, userCode);
            logger.info("用户属于多个租户，已从本租户中移除，不能直接删除！");
            return;
        }
        if(force){
            userUnitDao.deleteUserUnitByUser(topUnit, userCode);
            workGroupDao.deleteUserFromTenant(topUnit, userCode);
            userRoleDao.deleteUserRoleByUserCode(topUnit, userCode);
            userInfoDao.deleteObjectById(userCode);
        } else {
            userInfo.setUserStatus(ConstValueRepo.DATA_VALID_STATUS_FALSE);
            userInfoDao.updateObject(new String[]{"userStatus"}, userInfo);
        }
        //刷新缓存
        CodeRepositoryCache.evictCache("UserInfo", topUnit);
        CodeRepositoryCache.evictCache("UnitInfo", topUnit);
        CodeRepositoryCache.evictCache("UserUnit", topUnit);
        CodeRepositoryCache.evictCache("RoleUser", topUnit);
    }

}
