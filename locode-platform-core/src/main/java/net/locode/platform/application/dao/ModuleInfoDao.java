package net.locode.platform.application.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.application.po.ModuleInfo;
import org.apache.commons.lang3.StringUtils;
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

    public void deleteModule(String moduleId) {
        super.deleteObjectById(moduleId);
    }

    public boolean hasBusinessDependencies(String moduleId) {
        for (String table : List.of("F_OPT_API_DRAFT", "F_OPT_API_INFO", "F_FLOW_DEFINE",
                "F_FLOW_VARIABLE_DEFINE", "F_FLOW_ROLE_DEFINE", "F_FLOW_ORGANIZE_DEFINE",
                "F_FLOW_STAGE_DEFINE", "F_FLOW_INSTANCE", "F_ROLE_RELEGATE", "F_OPT_DATA_SCOPE")) {
            Object count = DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(*) from " + table + " where MODULE_ID = ?", new Object[]{moduleId});
            if (com.centit.support.algorithm.NumberBaseOpt.castObjectToLong(count, 0L) > 0) {
                return true;
            }
        }
        List<ModuleInfo> children = this.listObjectsByProperties(java.util.Map.of("preModuleId", moduleId));
        return children != null && !children.isEmpty();
    }
    public ModuleInfo getCommonModule(String applicationId) {
        ModuleInfo module = this.getObjectById(ModuleInfo.commonModuleId(applicationId));
        return module != null && applicationId.equals(module.getApplicationId())
                && "C".equals(module.getModuleType()) ? module : null;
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

    public List<ModuleInfo> listUserOptModules(String applicationId, List<String> roleCodes){
        if (roleCodes == null || roleCodes.isEmpty()) {
            return java.util.Collections.emptyList();
        }
        String placeholders = String.join(",", java.util.Collections.nCopies(roleCodes.size(), "?"));
        java.util.ArrayList<Object> params = new java.util.ArrayList<>();
        params.add(applicationId);
        params.addAll(roleCodes);
        List<ModuleInfo> result = this.listObjectsByFilter(" where APPLICATION_ID = ? and MODULE_ID in " +
            "(select OPT_API_ID from F_ROLE_POWER where POWER_TYPE = 'M' and ROLE_CODE in (" +
            placeholders + ")) order by ORDER_IND", params.toArray());
        return result == null ? java.util.Collections.emptyList() : result;
    }
}
