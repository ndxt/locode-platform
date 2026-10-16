package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.orm.JpaMetadata;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.framework.dao.JsonTextJdbcWriter;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;

@Repository
public class OptApiDraftDao extends BaseDaoImpl<OptApiDraft, String> {

    private static final List<String> JSON_FIELDS = List.of("dataOptDescJson", "extProps", "schemaProps");

    @Override
    public void saveNewObject(OptApiDraft draft) {
        jdbcTemplate.execute((ConnectionCallback<Void>) connection -> {
            JsonTextJdbcWriter.insert(connection, draft, JSON_FIELDS);
            return null;
        });
    }

    @Override
    public int updateObject(OptApiDraft draft) {
        return updateObject((Collection<String>) null, draft);
    }

    @Override
    public int updateObject(Collection<String> fields, OptApiDraft draft) {
        Integer changed = jdbcTemplate.execute((ConnectionCallback<Integer>) connection ->
                JsonTextJdbcWriter.update(connection, fields, draft, JSON_FIELDS));
        return changed == null ? 0 : changed;
    }

    /** 权限清单覆盖整个应用：优先草稿，包含仅有发布版本的接口。 */
    public JSONArray listPermissionInventory(String applicationId) {
        JSONArray rows = DatabaseOptUtils.listObjectsBySqlAsJson(this,
            "select d.OPT_API_ID as opt_api_id, d.OPT_NAME as opt_name, d.MODULE_ID as module_id, " +
            "d.TASK_TYPE as task_type, d.ROUTE_URL as route_url, d.OPT_DESC as opt_desc, " +
            "d.IS_DELETED as draft_deleted, p.IS_DELETED as published_deleted, p.MODULE_ID as published_module_id " +
            "from F_OPT_API_DRAFT d left join F_OPT_API_INFO p on p.OPT_API_ID=d.OPT_API_ID " +
            "and p.APPLICATION_ID=d.APPLICATION_ID where d.APPLICATION_ID=? " +
            "and (coalesce(d.IS_DELETED,'F')='F' or p.IS_DELETED='F') " +
            "union all select p.OPT_API_ID, p.OPT_NAME, p.MODULE_ID, p.TASK_TYPE, p.ROUTE_URL, " +
            "p.OPT_DESC, null, p.IS_DELETED, p.MODULE_ID from F_OPT_API_INFO p " +
            "where p.APPLICATION_ID=? and coalesce(p.IS_DELETED,'F')='F' " +
            "and not exists (select 1 from F_OPT_API_DRAFT d where d.OPT_API_ID=p.OPT_API_ID) " +
            "order by opt_api_id", new Object[]{applicationId, applicationId});
        return rows == null ? new JSONArray() : rows;
    }

    /** 文件树仅需触发类型，避免加载所有接口的流程正文。 */
    public List<OptApiDraft> listTaskTypesByApplicationId(String applicationId) {
        return listObjectsBySql(
                "select OPT_API_ID, TASK_TYPE from F_OPT_API_DRAFT where APPLICATION_ID = ? and coalesce(IS_DELETED, 'F') = 'F'",
                new Object[]{applicationId});
    }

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

    /** 导入按来源身份定位，名称和模块不参与对象匹配。 */
    public String findApiBySourceId(String applicationId, String sourceId) {
        if (StringUtils.isBlank(sourceId)) return null;
        List<OptApiDraft> matches = listObjectsBySql(
                "select * from F_OPT_API_DRAFT where APPLICATION_ID = ? and SOURCE_ID = ?",
                new Object[]{applicationId, sourceId});
        if (matches == null || matches.isEmpty()) return null;
        if (matches.size() != 1) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "目标应用存在重复的工件来源 ID：" + sourceId);
        if (Boolean.TRUE.equals(matches.get(0).isDeleted())) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "导入对象已在回收站，请先明确恢复或创建副本");
        return matches.get(0).getOptApiId();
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

    public void updateApiDocument(String optApiId, JSONObject extProps, String fakeData) {
        DatabaseOptUtils.doExecuteSql(this,
                "update F_OPT_API_DRAFT set EXT_PROPS = ?, fake_data = ? where OPT_API_ID = ?",
                new Object[]{extProps == null ? null : JSON.toJSONString(extProps, JSONWriter.Feature.WriteMapNullValue), fakeData, optApiId});
    }
}
