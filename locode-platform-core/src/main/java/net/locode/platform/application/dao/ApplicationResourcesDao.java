package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.application.po.ApplicationResources;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("applicationResourcesDao")
public class ApplicationResourcesDao extends BaseDaoImpl<ApplicationResources, JSONObject> {

    public boolean lockWritableDictionary(String applicationId, String topUnit, String catalogCode) {
        return !listObjectsBySql("select * from F_APPLICATION_RESOURCES where APPLICATION_ID = ?"
                        + " and TOP_UNIT = ? and RESOURCE_ID = ? and RESOURCE_TYPE = '2'"
                        + " and ASSOCIATION_TYPE = 'W' for update",
                new Object[]{applicationId, topUnit, catalogCode}).isEmpty();
    }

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

    public List<String> listResourceApps(String resourceId){
        return CollectionsOpt.mapCollectionToList(
                DatabaseOptUtils.listObjectsBySql(this,
                "select APPLICATION_ID from f_application_resources " +
                        " where resource_id = ?",
                new Object[]{resourceId}),
                obj -> StringBaseOpt.castObjectToString(obj[0]));
    }
}
