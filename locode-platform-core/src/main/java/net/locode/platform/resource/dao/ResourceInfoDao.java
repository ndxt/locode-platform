package net.locode.platform.resource.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.utils.QueryUtils;
import net.locode.platform.resource.po.ResourceInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository("resourceInfoDao")
public class ResourceInfoDao extends BaseDaoImpl<ResourceInfo, String> {

    @Override
    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("databaseName", CodeBook.LIKE_HQL_ID);
        filterField.put("applicationId", "resource_id in (select resource_id from f_application_resources " +
            "where application_id=:applicationId)");
        filterField.put("databaseUrl", CodeBook.LIKE_HQL_ID);
        filterField.put("dataDesc", CodeBook.LIKE_HQL_ID);
        filterField.put("resourceIds","resource_id in (:resourceIds)");
        return filterField;
    }

    public List<ResourceInfo> listResourcesByAppId(String applicationId) {
        return this.listObjectsByProperties(
            CollectionsOpt.createHashMap("applicationId", applicationId));
    }

    public ResourceInfo getResourceInfoById(String resourceId) {
        return this.getObjectById(resourceId);
    }

    public JSONArray queryResourceAsJson(String databaseName, PageDesc pageDesc) {
        if (StringUtils.isBlank(databaseName)) {
            return super.listObjectsByPropertiesAsJson(new HashMap<>(1), pageDesc);
        }
        String matchStr = QueryUtils.getMatchString(databaseName);
        return super.listObjectsByFilterAsJson("where resource_name like ? or resource_url like ?",
            new Object[]{matchStr, matchStr}, pageDesc);
    }

    /**
     * 统计租户下数据个数
     * @param topUnit 用户租户
     * @param resourceType 资源类别
     * @return 统计租户下数据个数
     */
    public int countResourcesByUnit(String topUnit, String resourceType){
        String sql = "  SELECT COUNT(1) COUNT FROM f_resource_info WHERE  TOP_UNIT = ?";
        if(StringUtils.isBlank(resourceType)){
            return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(
                    this, sql, new Object[]{topUnit}));
        }
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(
                this, sql + " AND resource_type  =  ?", new Object[]{topUnit, resourceType}));
    }

    public JSONArray listRelativeAppInfo(String databaseId) {
        String sqlSen = "select a.APPLICATION_ID, a.APP_NAME "+
            "from f_application_resources b join F_APPLICATION_INFO a on (b.application_id = a.application_id) "+
            "where b.resource_id = ?";
        return DatabaseOptUtils.listObjectsBySqlAsJson(this, sqlSen, new Object[]{databaseId});
    }

}
