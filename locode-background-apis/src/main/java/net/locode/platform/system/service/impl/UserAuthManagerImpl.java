package net.locode.platform.system.service.impl;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dicitionary.ConstValueRepo;
import net.locode.platform.system.dao.LoginInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.LoginDto;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UserAuthManager;
import net.locode.platform.utils.DataValidateUtils;
import net.locode.platform.utils.PasswordEncoderUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class UserAuthManagerImpl implements UserAuthManager {

    @Autowired
    protected UserInfoDao userInfoDao;

    @Autowired
    protected LoginInfoDao loginInfoDao;

    @Override
    public UserInfo fetchLoginUser(String userId) {
        if(userId.indexOf('@') >=0 ){//邮箱
            return userInfoDao.getObjectByProperties(
                    CollectionsOpt.createHashMap("emailNo", userId));
        }
        if(DataValidateUtils.isCellPhoneNumber(userId)){//手机
            return userInfoDao.getObjectByProperties(
                    CollectionsOpt.createHashMap("phoneNumber", userId));
        }
        return userInfoDao.getObjectByProperties(
                CollectionsOpt.createHashMap("loginName", userId));
    }

    @Override
    public UserInfo userLogin(LoginDto loginUser, String pswEncryptType){
        UserInfo userInfo = this.fetchLoginUser(loginUser.getUsername());
        if(userInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "用户不存在！");
        }
        if(ConstValueRepo.DATA_VALID_STATUS_FALSE.equals(userInfo.getUserStatus())){
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                    "该用户已被注销！");
        }

        if(!PasswordEncoderUtils.checkPassword(userInfo, loginUser.getPassword(), pswEncryptType)){
            throw new ObjectException(ResponseData.ERROR_USER_LOGIN_ERROR,
                    "用户名和密码不匹配！");
        }
        // 保存 session 数据
        return userInfo;
    }

    @Override
    public void userLogout(LoginDto loginUser){

    }

}
