package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.application.po.UserAppSetUp;
import org.springframework.stereotype.Repository;

@Repository
public class UserAppSetUpDao extends BaseDaoImpl<UserAppSetUp, JSONObject> {
    public UserAppSetUp getUserAppSetUpById(String userCode, String appId){
        return this.getObjectById(CollectionsOpt.createHashMap("userCode", userCode, "appId", appId));
    }
}
