package net.locode.platform.system.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.system.po.UserBindInfo;
import org.springframework.stereotype.Repository;

@Repository("userBindInfoDao")
public class UserBindInfoDao extends BaseDaoImpl<UserBindInfo, JSONObject> {

    public UserBindInfo getBindInfoByID(String userCode, String bindId){
        return this.getObjectByProperties(CollectionsOpt.createHashMap(
                "userCode", userCode, "bindId", bindId
        ));
    }

}
