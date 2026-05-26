package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.utils.QueryUtils;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository("applicationInfoDao")
public class ApplicationInfoDao extends BaseDaoImpl<ApplicationInfo, String> {

    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("appName", CodeBook.LIKE_HQL_ID);
        return filterField;
    }

    public boolean isExistApplication(String appId){
        return NumberBaseOpt.castObjectToInteger(
                DatabaseOptUtils.getScalarObjectQuery(this,
            "select count(*) as appSum from F_APPLICATION_INFO " +
                    "where APPLICATION_ID = ?", new Object[]{appId}),0) > 0;
    }

    public int countApplicationByTopUnit(String topUnit) {
        if(StringUtils.isBlank(topUnit)) return 0;
        return this.countObjectByProperties(CollectionsOpt.createHashMap(
                "topUnit", topUnit, "appStatus", "T"));
    }

    public Map<String, Object> statApplicationInfo(String applicationId) {
        Map<String, Object> map = new HashMap<>(8);

        int apiCount = NumberBaseOpt.castObjectToInteger( DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(*) as dataSum from F_OPT_API_INFO where APPLICATION_ID = ?", new Object[]{applicationId}), 0);
        int pageCount = NumberBaseOpt.castObjectToInteger( DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(*) as dataSum from f_page_define where APPLICATION_ID = ?", new Object[]{applicationId}), 0);
        int flowCount = NumberBaseOpt.castObjectToInteger( DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(distinct flow_code) as dataSum from f_flow_define where APPLICATION_ID = ?", new Object[]{applicationId}), 0);
        int moduleCount = NumberBaseOpt.castObjectToInteger( DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(*) as dataSum from F_MODULE_INFO where APPLICATION_ID = ?", new Object[]{applicationId}), 0);
        map.put("apiCount", apiCount);
        map.put("pageCount", pageCount);
        map.put("flowCount", flowCount);
        map.put("moduleCount", moduleCount);
        return map;
    }

    public String getApplicationRequirementDesc(String applicationId) {
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select REQUIREMENT_DESC from F_APPLICATION_INFO where APPLICATION_ID = ?",
                new Object[]{applicationId}));
    }

    public void updateApplicationRequirementDesc(ApplicationInfo applicationInfo) {
        super.updateObject(new String[]{
                "requirementDesc", "lastUpdator", "lastUpdateTime"
        }, applicationInfo);
    }

    public JSONArray listApplications(Map<String, Object> filterParams, PageDesc pageDesc) {
        String topUnit = StringBaseOpt.castObjectToString(filterParams.get("topUnit"));
        boolean isInvolved = BooleanBaseOpt.castObjectToBoolean(filterParams.get("involved"), false);
        String appName = StringBaseOpt.castObjectToString(filterParams.get("appName"));
        List<Object> params = new java.util.ArrayList<>(4);
        String filterSql = "and a.APP_STATUS = 'T' AND a.TOP_UNIT = ? ";
        params.add(topUnit);
        if(StringUtils.isNotBlank(appName)){
            filterSql += " AND a.APP_NAME like ? ";
            appName = QueryUtils.getMatchString(appName);
            params.add(appName);
        }
        if(isInvolved){
            filterSql += " AND exists (select * from f_work_group w where w.group_id = a.APPLICATION_ID and w.user_code = ?) ";
            String userCode = StringBaseOpt.castObjectToString(filterParams.get("userCode"));
            params.add(userCode);
        }
        String sql = "select a.APPLICATION_ID, a.APP_NAME, a.TOP_UNIT, a.APP_STATUS, a.APP_TYPE," +
                " a.IM_GROUP_ID, a.LOGO_FILE_ID, a.APPLICATION_DESC, a.CREATOR, a.CREATE_TIME," +
                " a.LAST_UPDATOR, a.LAST_UPDATE_TIME, b.USER_CODE as project_Manager " +
                " from F_APPLICATION_INFO a left join f_work_group b on (a.APPLICATION_ID = b.group_id) " +
                " where b.role_code = '" + ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER + "' "
                + filterSql;
        return DatabaseOptUtils.listObjectsBySqlAsJson(this, sql, params.toArray(), pageDesc);
    }

}
