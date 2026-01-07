package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.dde.po.OptApiInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

import java.util.*;

@Repository
public class OptApiInfoDao extends BaseDaoImpl<OptApiInfo, String> {

    public Date getApiPublishTime(String optApiId) {
        Object obj = DatabaseOptUtils.getScalarObjectQuery(this,
                "select a.publish_time " +
                        "from F_OPT_API_INFO a " +
                        "where a.OPT_API_ID = ? ", new Object[]{optApiId});
        return DatetimeOpt.castObjectToDate(obj);
    }

    public Map<String, String> mapOptApiName(List<String> apiIds) {
        if(apiIds == null || apiIds.isEmpty()) return Collections.emptyMap();
        JSONArray jsonArray = DatabaseOptUtils.listObjectsByNamedSqlAsJson(this,
                "select a.OPT_API_ID, a.OPT_NAME " +
                        "from F_OPT_API_INFO a " +
                        "where a.OPT_API_ID in (:ids) ", CollectionsOpt.createHashMap("ids", apiIds));
        if(jsonArray==null) return Collections.emptyMap();
        Map<String, String> map = new HashMap<>(jsonArray.size());
        for (Object obj : jsonArray){
            JSONObject jsonObject = (JSONObject) obj;
            map.put(jsonObject.getString("optApiId"), jsonObject.getString("optName"));
        }
        return map;
    }

    public JSONArray listApiWithRoute(String applicationId){
        return DatabaseOptUtils.listObjectsBySqlAsJson(this,
                "select a.optApiId, a.route_url, a.task_type " +
                        "from F_OPT_API_INFO a " +
                        "where a.APPLICATION_ID = ? and a.route_url is not null", new Object[]{applicationId});
    }

    public List<OptApiInfo> listApisByApplicationId(String applicationId) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap("applicationId", applicationId));
    }

    public List<OptApiInfo> listApisByModuleId(String moduleId) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap("moduleId", moduleId));
    }

    public void updateSourceId(String applicationId) {
        DatabaseOptUtils.doExecuteSql(this,
                "update F_OPT_API_INFO set SOURCE_ID = OPT_API_ID where APPLICATION_ID = ? and SOURCE_ID is null",
                new Object[]{applicationId});
    }

    public void updateSourceIdByModule(String moduleId) {
        DatabaseOptUtils.doExecuteSql(this,
                "update F_OPT_API_INFO set SOURCE_ID = OPT_API_ID where MODULE_ID = ? and SOURCE_ID is null",
                new Object[]{moduleId});
    }

    public String findSimilarApi(String applicationId, String sourceId, String optName) {
        String apiId = StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select OPT_API_ID from F_OPT_API_INFO where APPLICATION_ID = ? and SOURCE_ID = ?",
                new Object[]{applicationId, sourceId}));
        if(StringUtils.isNotBlank(apiId)){
            return apiId;
        }
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select OPT_API_ID from F_OPT_API_INFO where APPLICATION_ID = ? and SOURCE_ID is null and OPT_NAME = ?",
                new Object[]{applicationId, optName}));
    }

    public String findApplicationId(String optApiId) {
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select APPLICATION_ID from F_OPT_API_INFO where OPT_API_ID = ?",
                new Object[]{optApiId}));
    }
}
