package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.orm.JpaMetadata;
import net.locode.platform.application.po.ModuleInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("moduleInfoDao")
public class ModuleInfoDao extends BaseDaoImpl<ModuleInfo, String> {

    public ModuleInfo getModuleById(String moduleId) {
        return this.getObjectById(moduleId);
    }

    public void saveModuleInfo(ModuleInfo moduleInfo) {
        super.saveNewObject(moduleInfo);
    }

    public void updateModuleInfo(ModuleInfo moduleInfo) {
        super.updateObject(new String[]{
                "preModuleId", "moduleName", "moduleType", "pageCode",
                "isInToolbar", "orderInd", "iconUri", "moduleConfig", "lastUpdator", "lastUpdateTime"
        }, moduleInfo);
    }

    public void updateModuleRequirementDesc(ModuleInfo moduleInfo) {
        super.updateObject(new String[]{
                "requirementDesc", "lastUpdator", "lastUpdateTime"
        }, moduleInfo);
    }

    public void updateModuleTableDesignJson(ModuleInfo moduleInfo) {
        super.updateObject(new String[]{
                "tableDesignJson", "lastUpdator", "lastUpdateTime"
        }, moduleInfo);
    }

    public void deleteModule(String moduleId) {
        super.deleteObjectById(moduleId);
    }

    public String getModuleRequirementDesc(String moduleId) {
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select REQUIREMENT_DESC from F_MODULE_INFO where MODULE_ID = ?",
                new Object[]{moduleId}));
    }

    public JSONObject getModuleTableDesignJson(String moduleId) {
        Object jsonObj = DatabaseOptUtils.getScalarObjectQuery(this,
                "select TABLE_DESIGN_JSON from F_MODULE_INFO where MODULE_ID = ?",
                new Object[]{moduleId});
        String jsonStr = StringBaseOpt.castObjectToString(jsonObj);
        if (StringUtils.isBlank(jsonStr)) {
            return null;
        }
        return JSON.parseObject(jsonStr);
    }

    /**
     * 在当前事务内锁定模块行并读取设计 JSON。工作区同步使用该方法实现
     * “读取最新值—合并—写入”的原子提交，不需要增加数据库版本字段。
     */
    public JSONObject getModuleTableDesignJsonForUpdate(String moduleId) {
        Object jsonObj = DatabaseOptUtils.getScalarObjectQuery(this,
                "select TABLE_DESIGN_JSON from F_MODULE_INFO where MODULE_ID = ? for update",
                new Object[]{moduleId});
        String jsonStr = StringBaseOpt.castObjectToString(jsonObj);
        if (StringUtils.isBlank(jsonStr)) {
            return new JSONObject();
        }
        return JSON.parseObject(jsonStr);
    }
    public ModuleInfo getCommonModule(String applicationId) {
        return this.getObjectByProperties(CollectionsOpt.createHashMap(
                "applicationId", applicationId, "moduleType", "C"));
    }

    /**
     * 导出应用前，设置moduleSourceId
     * @param applicationId 应用ID
     */
    public void updateSourceId(String applicationId){
        DatabaseOptUtils.doExecuteSql(this,
                "update F_MODULE_INFO set SOURCE_ID = MODULE_ID where APPLICATION_ID = ? and SOURCE_ID is null",
                new Object[]{applicationId});
    }

    public String findSimilarModule(String applicationId, String sourceId, String moduleName){
        String moduleId = StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select MODULE_ID from F_MODULE_INFO where APPLICATION_ID = ? and SOURCE_ID = ?",
                new Object[]{applicationId, sourceId}));
        if(StringUtils.isNotBlank(moduleId)){
            return moduleId;
        }
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select MODULE_ID from F_MODULE_INFO where APPLICATION_ID = ? and SOURCE_ID is null and MODULE_NAME = ?",
                new Object[]{applicationId, moduleName}));
    }

    public String findApplicationId(String moduleId){
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select APPLICATION_ID from F_MODULE_INFO where MODULE_ID = ?",
                new Object[]{moduleId}));
    }

    public List<ModuleInfo> listModulesByApp(String applicationId, boolean onlyInToolbar){
        return onlyInToolbar?
                this.listObjectsByProperties(CollectionsOpt.createHashMap(
                "applicationId", applicationId, "isInToolbar", "T"))
                : this.listObjectsByProperties(CollectionsOpt.createHashMap("applicationId", applicationId));
    }

    public List<ModuleInfo> listSubModulesByParentIds(List<String> parentIds, boolean onlyInToolbar){
        String placeholders = String.join(",", java.util.Collections.nCopies(parentIds.size(), "?"));
        String filter = " where PRE_MODULE_ID in (" + placeholders + ")" +
                (onlyInToolbar ? " and IS_IN_TOOLBAR = 'T'" : "");
        return this.listObjectsByFilter(filter, parentIds.toArray());
    }

    public List<ModuleInfo> listModulesWithDesignByApp(String applicationId){
        Pair<String, TableField[]> querySql =  GeneralJsonObjectDao.buildSelectSqlWithFields(
                JpaMetadata.fetchTableMapInfo(ModuleInfo.class),
                null, false, "APPLICATION_ID = ? ", false, null);
        return this.listObjectsBySql(querySql.getLeft(), new Object[] {applicationId});
    }

    public List<ModuleInfo> listUserOptModules(String applicationId, String userCode){
        return this.listObjectsByFilter(" where MODULE_ID in " +
                        "(select distinct m.MODULE_ID from F_MODULE_INFO m join f_opt_api_info a on (m.MODULE_ID = a.MODULE_ID) " +
                            "join f_role_power r on( a.OPT_API_ID = r.OPT_API_ID) " +
                            "left join f_user_role u on( r.ROLE_CODE = u.ROLE_CODE) " +
                            "where m.APPLICATION_ID = ? and ( r.ROLE_CODE = 'public' or u.USER_CODE = ? ) ) " +
                            "order by ORDER_IND" ,
                new Object[]{applicationId, userCode} );
    }
}
