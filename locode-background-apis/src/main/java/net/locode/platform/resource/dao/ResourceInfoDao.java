package net.locode.platform.resource.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.utils.QueryAndParams;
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
        filterField.put("databaseCode", CodeBook.EQUAL_HQL_ID);
        filterField.put("appId", "database_code in (select database_id from m_application_resources " +
            "where app_id=:appId)");
        filterField.put("databaseType", CodeBook.LIKE_HQL_ID);
        filterField.put("hostPort", CodeBook.LIKE_HQL_ID);
        filterField.put("databaseUrl", CodeBook.LIKE_HQL_ID);
        filterField.put("username", CodeBook.LIKE_HQL_ID);
        filterField.put("password", CodeBook.LIKE_HQL_ID);
        filterField.put("dataDesc", CodeBook.LIKE_HQL_ID);
        filterField.put("createTime", CodeBook.LIKE_HQL_ID);
        filterField.put("created", CodeBook.LIKE_HQL_ID);
        filterField.put("sourceType", CodeBook.EQUAL_HQL_ID);
        filterField.put("topUnit",CodeBook.EQUAL_HQL_ID);
        filterField.put("databaseCodes","Database_Code in (:databaseCodes)");
        return filterField;
    }

    public List<ResourceInfo> listResources() {
        return this.listObjects();
    }

    public List<ResourceInfo> listResourcesByAppId(String appId) {
        return super.listObjectsByProperties(
            CollectionsOpt.createHashMap("appId", appId));
    }

    public ResourceInfo getResourceInfoById(String databaseCode) {
        return this.getObjectById(databaseCode);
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
     * @param params 过滤参数
     * @return 统计租户下数据个数
     */
    public int countDataBase(Map<String,Object> params){
        String sql = "  SELECT COUNT(1) COUNT FROM f_resource_info WHERE 1 = 1" +
                " [ :topUnit | AND TOP_UNIT = :topUnit ]  [ :resourceType |  AND resource_type  = :resourceType ]  ";
        QueryAndParams queryAndParams = QueryAndParams.createFromQueryAndNamedParams(QueryUtils.translateQuery(sql, params));
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(
                this, queryAndParams.getQuery(),queryAndParams.getParams()));
    }

    public JSONArray listRelativeOppInfo(String databaseId) {
        String sqlSen = "select a.app_ID, a.APP_NAME "+
            "from m_application_resources b join F_APPLICATION_INFO a on (b.app_id = a.app_id) "+
            "where b.resource_id = ?";
        return DatabaseOptUtils.listObjectsBySqlAsJson(this, sqlSen, new Object[]{databaseId});
    }

}
