package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.orm.JpaMetadata;
import net.locode.platform.dde.po.OptApiDraft;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public class OptApiDraftDao extends BaseDaoImpl<OptApiDraft, String> {

    public String getApiIdByUrl(String appId, String taskType, String routeUrl) {
        String packetId = StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select a.OPT_API_ID " +
                        "from F_OPT_API_DRAFT a  " +
                        "where a.APPLICATION_ID = ? and a.task_type = ? and a.route_url = ?",
                new Object[]{appId, taskType, routeUrl}));
        if(StringUtils.isNotBlank(packetId)) return  packetId;
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select a.OPT_API_ID " +
                        "from F_OPT_API_INFO a   " +
                        "where a.APPLICATION_ID = ? and a.task_type = ? and a.route_url = ?",
                new Object[]{appId, taskType, routeUrl}));
    }

    public List<OptApiDraft> listApiWithDefByApplicationId(String applicationId) {
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(OptApiDraft.class),
                null, false, "APPLICATION_ID = ? and is_deleted = 'F' ", false, null);
        return this.listObjectsBySql(querySql.getLeft(), new Object[] {applicationId});
    }

    public List<OptApiDraft> listApiWithDefByModuleId(String moduleId) {
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(OptApiDraft.class),
                null, false, "MODULE_ID = ? and is_deleted = 'F' ", false, null);
        return this.listObjectsBySql(querySql.getLeft(), new Object[] {moduleId});
    }

    public List<OptApiDraft> listApisByModuleId(String moduleId) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap(
                "moduleId", moduleId, "deleted", false));
    }


    public void updateSourceId(String applicationId) {
        DatabaseOptUtils.doExecuteSql(this,
                "update F_OPT_API_DRAFT set SOURCE_ID = OPT_API_ID where APPLICATION_ID = ? and SOURCE_ID is null",
                new Object[]{applicationId});
    }

    public void updateSourceIdByModule(String moduleId) {
        DatabaseOptUtils.doExecuteSql(this,
                "update F_OPT_API_DRAFT set SOURCE_ID = OPT_API_ID where MODULE_ID = ? and SOURCE_ID is null",
                new Object[]{moduleId});
    }

    public String findSimilarApi(String applicationId, String moduleId, String sourceId, String optName) {
        String apiId = StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select OPT_API_ID from F_OPT_API_DRAFT where APPLICATION_ID = ? and SOURCE_ID = ?",
                new Object[]{applicationId, sourceId}));
        if(StringUtils.isNotBlank(apiId)){
            return apiId;
        }
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select OPT_API_ID from F_OPT_API_DRAFT where APPLICATION_ID = ? " +
                        " and  MODULE_ID = ? and SOURCE_ID is null and OPT_NAME = ?",
                new Object[]{applicationId, moduleId, optName}));
    }

    public String findApplicationId(String optApiId) {
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select APPLICATION_ID from F_OPT_API_DRAFT where OPT_API_ID = ?",
                new Object[]{optApiId}));
    }

    public void moveToRecycleBin(String optApiId){
        DatabaseOptUtils.doExecuteSql(this,
                "update F_OPT_API_DRAFT set IS_DELETED = 'T', publish_time = ?  where OPT_API_ID = ?",
                new Object[]{DatetimeOpt.currentUtilDate(), optApiId});
    }

    public void recoverFromRecycleBin(String optApiId){
        DatabaseOptUtils.doExecuteSql(this,
                "update F_OPT_API_DRAFT set IS_DELETED = 'F', publish_time = ?  where OPT_API_ID = ?",
                new Object[]{DatetimeOpt.currentUtilDate(), optApiId});
    }

    public void updateApiDocument(String optApiId, JSONObject requestParams, String fakeData) {
        String extProps = StringBaseOpt.objectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select EXT_PROPS from F_OPT_API_DRAFT where OPT_API_ID = ?",
                new Object[]{optApiId}));
        JSONObject extPropsObj = JSONObject.parseObject(extProps);
        if(extPropsObj == null){
            extPropsObj = new JSONObject();
        }
        extPropsObj.put("params", requestParams);
        DatabaseOptUtils.doExecuteSql(this,
                "update F_OPT_API_DRAFT set EXT_PROPS = ?, fake_data = ? where OPT_API_ID = ?",
                new Object[]{extPropsObj.toJSONString(), fakeData, optApiId});
    }
}
