package net.locode.platform.system.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.system.po.UserAppSetUp;
import org.springframework.stereotype.Repository;

@Repository
public class UserAppSetUpDao extends BaseDaoImpl<UserAppSetUp, JSONObject> {
    public JSONObject getUserAppSetUpById(String userCode, String applicationId){
        UserAppSetUp userAppSetUp = this.getObjectById(CollectionsOpt.createHashMap(
                "userCode", userCode, "applicationId", applicationId));
        if(userAppSetUp ==null) return null;
        return userAppSetUp.getUserSetUp();
    }

    public void saveUserAppSetUp(String userCode, String applicationId, JSONObject userSetUp){
        UserAppSetUp userAppSetUp = new UserAppSetUp();
        userAppSetUp.setUserCode(userCode);
        userAppSetUp.setApplicationId(applicationId);
        userAppSetUp.setUserSetUp(userSetUp);
        userAppSetUp.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        this.mergeObject(userAppSetUp);
    }
}
