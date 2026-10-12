package net.locode.platform.system.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.LoginInfo;
import org.springframework.stereotype.Repository;

@Repository("loginInfoDao")
public class LoginInfoDao extends BaseDaoImpl<LoginInfo, JSONObject> {

    public void saveLoginInfo(LoginInfo loginInfo) {
        loginInfo.setLoginTime(DatetimeOpt.currentUtilDate());
        super.mergeObject(loginInfo);
    }

    public void updateLoginInfo(LoginInfo loginInfo) {
        loginInfo.setLoginTime(DatetimeOpt.currentUtilDate());
        super.updateObject(loginInfo);
    }

    public LoginInfo fetchLoginInfo(String userCode, String accessToken) {
        return super.getObjectByProperties(CollectionsOpt.createHashMap(
                "userCode", userCode, "accessToken", accessToken, "autoLogin", ConstValueRepo.DATA_VALID_STATUS_TRUE));
    }

    public void closeAutoLogin(String userCode, String loginSource) {
        DatabaseOptUtils.doExecuteSql(this,
                "update F_LOGIN_INFO set AUTO_LOGIN= 'F' where USER_CODE = ? and  LOGIN_SOURCE = ?",
                new Object[]{userCode, loginSource});
    }

    /** 只撤销当前凭据，避免同来源的新登录记录被误关闭。 */
    public void closeAutoLogin(String userCode, String loginSource, String accessToken) {
        DatabaseOptUtils.doExecuteSql(this,
                "update F_LOGIN_INFO set AUTO_LOGIN='F' where USER_CODE=? and LOGIN_SOURCE=? and ACCESS_TOKEN=?",
                new Object[]{userCode, loginSource, accessToken});
    }
}
