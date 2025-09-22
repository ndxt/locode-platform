package net.locode.platform.system.service.impl;

import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.dicitionary.ConstValueRepo;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.UserInfoDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UserInfoManager;
import net.locode.platform.utils.DataValidateUtils;
import net.locode.platform.utils.PasswordEncoderUtils;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.List;
import java.util.Map;

@Service
@Transactional
public class UserInfoManagerImpl implements UserInfoManager {

    @Autowired
    protected UserInfoDao userInfoDao;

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
            if (userInfoDao.isExistsEmailNo(userInfo.getUserCode(), userInfo.getEmailNo())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        "Email账号已被别人注册，请重新输入您的Email账号！");
            }
            newUser.setEmailNo(userInfo.getEmailNo());
        }

        newUser.setUserCode(UuidOpt.getUuidAsString22());
        newUser.setUserPin(PasswordEncoderUtils.encodePasswordUsBCrypt(newUser, userInfo.getPassword()));
        newUser.setUserType(ConstValueRepo.USER_TYPE_NORMAL);
        Date currentTime = DatetimeOpt.currentUtilDate();

        newUser.setPwdExpiredTime( DatetimeOpt.addMonths(currentTime, 6));
        newUser.setUserStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        userInfoDao.saveNewObject(newUser);
        return newUser;
    }

    @Override
    public void blankOut(String userCode) {
        UserInfo userInfo = userInfoDao.getObjectById(userCode);
        if(userInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "找不到对应的用户！");
        }

        //userInfo.setLastAccessToken(UuidOpt.randomString(32));
        //userInfo.setLoginName(null);
        //userInfo.setPhoneNumber(null);
        //userInfo.setEmailNo(null);
        //"loginName", "phoneNumber", "emailNo",
        userInfo.setUserStatus(ConstValueRepo.DATA_VALID_STATUS_FALSE);
        userInfoDao.updateObject(new String[]{"lastAccessToken", "userStatus"}, userInfo);
    }

    @Override
    public void updateUserInfo(UserInfo userInfo) {
        userInfoDao.updateObject( userInfo);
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
    public void changeEmailNo(String userCode, String emailNo) {
        if(StringUtils.isBlank(emailNo) || userInfoDao.isExistsEmailNo(userCode, emailNo)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "Email账号绑定到其他用户，请重新输入您的Email账号！");
        }
        UserInfo userInfo = new UserInfo();
        userInfo.setUserCode(userCode);
        userInfo.setEmailNo(emailNo);
        userInfoDao.updateObject(new String[]{"emailNo"}, userInfo);
    }

    @Override
    public void changeUserPassword(String userCode, String password) {
        if(StringUtils.isBlank(password)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "数据校验不通过，请检查用户密码是否填写正确！");
        }
        UserInfo userInfo = userInfoDao.getObjectById(userCode);
        if(userInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "找不到对应的用户！");
        }
        userInfo.setUserPin(PasswordEncoderUtils
                .encodePasswordUsBCrypt(userInfo, password));
        userInfoDao.updateObject(new String[]{"userPin"}, userInfo);
    }

    @Override
    public void changeUserType(String userCode, String innerDesc, String userType) {
        if(! StringUtils.equalsAny(userType,ConstValueRepo.USER_TYPE_NORMAL,
                ConstValueRepo.USER_TYPE_THIRD_APP, ConstValueRepo.USER_TYPE_ROBOT)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "请设置正确的用户类型！");
        }
        DatabaseOptUtils.doExecuteSql(userInfoDao,
                "update F_USER_INFO set USER_TYPE= ?, INNER_DESC = ? where USER_CODE = ?",
                new Object[]{userType, innerDesc, userCode});
    }

    @Override
    public void changeUserStatus(String userCode, String userStatus) {
        if(! StringUtils.equalsAny(userStatus, ConstValueRepo.DATA_VALID_STATUS_TRUE,
                ConstValueRepo.DATA_VALID_STATUS_FALSE)){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "请传入正确的用户状态！");
        }
        DatabaseOptUtils.doExecuteSql(userInfoDao,
                "update F_USER_INFO set IS_VALID = ? where USER_CODE=?",
                new Object[]{userStatus, userCode});
    }

    @Override
    public List<UserInfo> queryUsers(Map<String, Object> filter, PageDesc pageDesc) {
        return userInfoDao.listUsersByProperties(filter, pageDesc);
    }


    @Override
    public UserInfo getUserById(String userCode){
        return userInfoDao.getObjectById(userCode);
    }
}
