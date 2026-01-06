package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.NumberBaseOpt;
import net.locode.platform.application.po.ApplicationResources;
import org.springframework.stereotype.Repository;

@Repository("applicationResourcesDao")
public class ApplicationResourcesDao extends BaseDaoImpl<ApplicationResources, JSONObject> {

    public boolean isResourceExist(String appId, String resourceId){
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(*) as resourceSum from f_application_resources " +
                        " where APPLICATION_ID = ? and  resource_id = ?" ,
                new Object[]{appId, resourceId}), 0) > 0;
    }

    public void mergeApplicationResource(ApplicationResources ar){
        if(isResourceExist(ar.getApplicationId(), ar.getResourceId())) return;
        this.saveNewObject(ar);
    }

}
