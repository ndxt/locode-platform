package net.locode.platform.application.dao;

import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.application.po.ApplicationInfo;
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
        filterField.put("applicationId", CodeBook.LIKE_HQL_ID);
        filterField.put("appName", CodeBook.LIKE_HQL_ID);
        filterField.put("appType", CodeBook.LIKE_HQL_ID);
        filterField.put("topUnit", CodeBook.LIKE_HQL_ID);
        filterField.put("hasInterface", CodeBook.LIKE_HQL_ID);
        filterField.put("interfaceUrl", CodeBook.LIKE_HQL_ID);
        filterField.put("created", CodeBook.LIKE_HQL_ID);
        filterField.put("lastUpdateTime", CodeBook.LIKE_HQL_ID);
        filterField.put("createTime", CodeBook.LIKE_HQL_ID);
        return filterField;
    }

    @Transactional
    public List<ApplicationInfo> listApplicationInfoByUnit(String topUnit){
        return super.listObjectsByFilter(
            " where IS_DELETE = 'F' AND TOP_UNIT = ?",
            new Object[]{topUnit});
    }

    @Transactional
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
}
