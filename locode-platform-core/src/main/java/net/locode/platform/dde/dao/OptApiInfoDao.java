package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.orm.JpaMetadata;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.dao.JsonTextJdbcWriter;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.stereotype.Repository;
import org.springframework.jdbc.core.ConnectionCallback;

import java.util.*;

@Repository
public class OptApiInfoDao extends BaseDaoImpl<OptApiInfo, String> {

    private static final List<String> JSON_FIELDS = List.of("dataOptDescJson", "extProps", "schemaProps");

    @Override
    public void saveNewObject(OptApiInfo api) {
        jdbcTemplate.execute((ConnectionCallback<Void>) connection -> {
            JsonTextJdbcWriter.insert(connection, api, JSON_FIELDS);
            return null;
        });
    }

    @Override
    public int updateObject(OptApiInfo api) {
        return updateObject((Collection<String>) null, api);
    }

    @Override
    public int updateObject(Collection<String> fields, OptApiInfo api) {
        Integer changed = jdbcTemplate.execute((ConnectionCallback<Integer>) connection ->
                JsonTextJdbcWriter.update(connection, fields, api, JSON_FIELDS));
        return changed == null ? 0 : changed;
    }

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
                "select a.OPT_API_ID, a.route_url, a.task_type " +
                        "from F_OPT_API_INFO a " +
                        "where a.APPLICATION_ID = ? and is_deleted = 'F' " +
                        "and a.route_url is not null", new Object[]{applicationId});
    }

    public List<OptApiInfo> listApiWithDefByApplicationId(String applicationId) {
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(OptApiInfo.class),
                null, false, "APPLICATION_ID = ? and is_deleted = 'F' ", false, null);
        return this.listObjectsBySql(querySql.getLeft(), new Object[] {applicationId});
    }

    public List<OptApiInfo> listApiWithDefByModuleId(String moduleId) {
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(OptApiInfo.class),
                null, false, "MODULE_ID = ? and is_deleted = 'F' ", false, null);
        return this.listObjectsBySql(querySql.getLeft(), new Object[] {moduleId});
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

    public void moveToRecycleBin(String optApiId){
        DatabaseOptUtils.doExecuteSql(this,
                "update F_OPT_API_INFO set IS_DELETED = 'T', publish_time = ?  where OPT_API_ID = ?",
                new Object[]{DatetimeOpt.currentUtilDate(), optApiId});
    }

    public void recoverFromRecycleBin(String optApiId){
        DatabaseOptUtils.doExecuteSql(this,
                "update F_OPT_API_INFO set IS_DELETED = 'F', publish_time = ?  where OPT_API_ID = ?",
                new Object[]{DatetimeOpt.currentUtilDate(), optApiId});
    }

    public void updateApiDocument(String optApiId, JSONObject extProps, String fakeData) {
        DatabaseOptUtils.doExecuteSql(this,
                "update F_OPT_API_INFO set EXT_PROPS = ?, fake_data = ? where OPT_API_ID = ?",
                new Object[]{extProps == null ? null : JSON.toJSONString(extProps, JSONWriter.Feature.WriteMapNullValue), fakeData, optApiId});
    }

    public JSONObject getApiDocument(String optApiId) {
        JSONObject optInfo = DatabaseOptUtils.getObjectBySqlAsJson(this,
                "select EXT_PROPS, fake_data " +
                        "from F_OPT_API_INFO where OPT_API_ID = ?",
                new Object[]{optApiId});
        JSONObject jsonObject = new JSONObject();
        if (optInfo != null) {
            String extProps = optInfo.getString("extProps");
            if(StringUtils.isNotBlank(extProps)) {
                JSONObject extPropsObj = JSONObject.parseObject(extProps);
                if (extPropsObj != null) {
                    jsonObject.put("params", extPropsObj.get("params"));
                }
            }
            String fakeData = optInfo.getString("fakeData");
            if(StringUtils.isNotBlank(fakeData) && (fakeData.startsWith("{") || fakeData.startsWith("["))){
                jsonObject.put("fakeData", JSON.parse(fakeData));
            }else{
                jsonObject.put("fakeData", fakeData);
            }
        }
        return jsonObject;
    }
}
