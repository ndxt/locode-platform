package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.utils.QueryUtils;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

import java.util.HashMap;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Repository("applicationInfoDao")
public class ApplicationInfoDao extends BaseDaoImpl<ApplicationInfo, String> {

    /** 同一平台库事务内锁定项目，Git配置与运行配置分别更新各自修订号。 */
    public ApplicationInfo getApplicationForUpdate(String applicationId) {
        List<ApplicationInfo> rows = listObjectsBySql(
                "select * from F_APPLICATION_INFO where APPLICATION_ID = ? for update",
                new Object[]{applicationId});
        return rows == null || rows.isEmpty() ? null : rows.get(0);
    }

    /** 统一写门禁在同平台事务内唯一更新研发计数；普通内容写只增revision，版本写另增generation。 */
    public int advanceContentCounters(String applicationId, String expectedProjectIdentity, Long expectedRevision,
                                      Long expectedGeneration, boolean advanceGeneration, String userCode) {
        if (expectedProjectIdentity == null || expectedRevision == null || expectedRevision < 0 || expectedRevision == Long.MAX_VALUE
                || expectedGeneration == null || expectedGeneration < 0 || advanceGeneration && expectedGeneration == Long.MAX_VALUE) return 0;
        return DatabaseOptUtils.doExecuteSql(this,
                "update F_APPLICATION_INFO set PROJECT_REVISION = PROJECT_REVISION + 1, "
                        + (advanceGeneration ? "GENERATION = GENERATION + 1, " : "")
                        + "LAST_UPDATOR = ?, LAST_UPDATE_TIME = ? where APPLICATION_ID = ? and PROJECT_IDENTITY = ? "
                        + "and PROJECT_REVISION = ? and GENERATION = ? and APP_STATUS = 'T'",
                new Object[]{userCode, DatetimeOpt.currentUtilDate(), applicationId, expectedProjectIdentity, expectedRevision, expectedGeneration});
    }

    /** 仅供专用Git配置Manager调用；不更新项目身份、运行配置或项目revision。 */
    public int updateGitConfiguration(String applicationId, Long expectedRevision,
                                      JSONObject gitConfig, String userCode) {
        if (expectedRevision == null || expectedRevision < 0 || expectedRevision == Long.MAX_VALUE) return 0;
        return DatabaseOptUtils.doExecuteSql(this,
                "update F_APPLICATION_INFO set git_config = ?, GIT_CONFIG_REVISION = GIT_CONFIG_REVISION + 1, "
                        + "LAST_UPDATOR = ?, LAST_UPDATE_TIME = ? where APPLICATION_ID = ? and GIT_CONFIG_REVISION = ?",
                new Object[]{jsonText(gitConfig), userCode, DatetimeOpt.currentUtilDate(), applicationId, expectedRevision});
    }

    /** 普通项目更新字段白名单；CAS在SQL中再次检查，不使用整个客户端PO更新。 */
    public int updateApplicationInfoFields(ApplicationInfo application, List<String> fields,
                                           Long expectedProjectRevision) {
        if (expectedProjectRevision == null || expectedProjectRevision < 0
                || expectedProjectRevision == Long.MAX_VALUE) return 0;
        List<String> assignments = new ArrayList<>();
        List<Object> parameters = new ArrayList<>();
        for (String field : fields) {
            switch (field) {
                case "appName" -> { assignments.add("APP_NAME = ?"); parameters.add(application.getAppName()); }
                case "logoFileId" -> { assignments.add("LOGO_FILE_ID = ?"); parameters.add(application.getLogoFileId()); }
                case "applicationDesc" -> { assignments.add("APPLICATION_DESC = ?"); parameters.add(application.getApplicationDesc()); }
                case "appSetUp" -> { assignments.add("APP_SET_UP = ?"); parameters.add(jsonText(application.getAppSetUp())); }
                default -> throw new IllegalArgumentException("Unsupported application update field");
            }
        }
        if (assignments.isEmpty()) return 0;
        assignments.add("LAST_UPDATOR = ?"); parameters.add(application.getLastUpdator());
        assignments.add("LAST_UPDATE_TIME = ?"); parameters.add(application.getLastUpdateTime());
        parameters.add(application.getApplicationId()); parameters.add(expectedProjectRevision);
        return DatabaseOptUtils.doExecuteSql(this, "update F_APPLICATION_INFO set " + String.join(", ", assignments)
                        + " where APPLICATION_ID = ? and PROJECT_REVISION = ? and APP_STATUS = 'T'", parameters.toArray());
    }

    /** 一次性显式迁移专用CAS，禁止用于普通项目保存。 */
    public int applyConfigurationMigration(ApplicationInfo application, Long expectedGitRevision,
                                            Long expectedProjectRevision, Long expectedGeneration) {
        return DatabaseOptUtils.doExecuteSql(this,
                "update F_APPLICATION_INFO set PROJECT_IDENTITY = ?, git_config = ?, APP_SET_UP = ?, "
                        + "GIT_CONFIG_REVISION = ?, PROJECT_REVISION = ?, GENERATION = ?, LAST_UPDATOR = ?, LAST_UPDATE_TIME = ? "
                        + "where APPLICATION_ID = ? and GIT_CONFIG_REVISION = ? and PROJECT_REVISION = ? and GENERATION = ?",
                new Object[]{application.getProjectIdentity(), jsonText(application.getGitConfig()), jsonText(application.getAppSetUp()),
                        application.getGitConfigRevision(), application.getProjectRevision(), application.getGeneration(),
                        application.getLastUpdator(), application.getLastUpdateTime(), application.getApplicationId(),
                        expectedGitRevision, expectedProjectRevision, expectedGeneration});
    }

    private static String jsonText(JSONObject value) {
        return value == null ? null : value.toJSONString();
    }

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
                "select count(*) as dataSum from F_OPT_API_INFO where APPLICATION_ID = ? and IS_DELETED = 'F'", new Object[]{applicationId}), 0);
        int pageCount = NumberBaseOpt.castObjectToInteger( DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(*) as dataSum from f_page_define where APPLICATION_ID = ? and IS_DELETED = 'F'", new Object[]{applicationId}), 0);
        int flowCount = NumberBaseOpt.castObjectToInteger( DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(distinct flow_code) as dataSum from f_flow_define where APPLICATION_ID = ? and IS_DELETED = 'F'", new Object[]{applicationId}), 0);
        int moduleCount = NumberBaseOpt.castObjectToInteger( DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(*) as dataSum from F_MODULE_INFO where APPLICATION_ID = ?", new Object[]{applicationId}), 0);
        map.put("apiCount", apiCount);
        map.put("pageCount", pageCount);
        map.put("flowCount", flowCount);
        map.put("moduleCount", moduleCount);
        return map;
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
                + filterSql + " ORDER BY a.APP_NAME ASC, a.APPLICATION_ID ASC ";
        return DatabaseOptUtils.listObjectsBySqlAsJson(this, sql, params.toArray(), pageDesc);
    }

}
