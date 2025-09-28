package net.locode.platform.system.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.orm.OrmDaoUtils;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.utils.QueryAndNamedParams;
import com.centit.support.database.utils.QueryUtils;
import net.locode.platform.system.po.TenantInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

@Repository
public class TenantInfoDao extends BaseDaoImpl<TenantInfo,String> {

    /**
     * 查询租户信息和租户所有者对应的用户名
     * @param filterMap 过滤条件
     * @param pageDesc 分页
     * @return JSONArray
     */
    public JSONArray listTenantInfoWithOwnUserName(Map<String,Object> filterMap,PageDesc pageDesc){
        String sql = " SELECT A.TOP_UNIT, A.UNIT_NAME, A.OWN_USER, B.USER_NAME " +
            " FROM F_TENANT_INFO A JOIN  F_USER_INFO B ON A.OWN_USER = B.USER_CODE " +
            " WHERE   A.IS_AVAILABLE = 'T' [ :(like)unitName | AND A.UNIT_NAME like :unitName ] " +
            "[ :otherTenant | AND A.top_unit not in ( SELECT DISTINCT b_1.TOP_UNIT FROM F_USER_UNIT a_1 join F_UNIT_INFO b_1  on a_1.TOP_UNIT = b_1.TOP_UNIT WHERE a_1.USER_CODE = :userCode  ) ] order by A.UNIT_NAME ";
        QueryAndNamedParams qap = QueryUtils.translateQuery(sql, filterMap);
        if (StringUtils.isNotBlank(StringBaseOpt.objectToString(filterMap.get("otherTenant")))){
            qap.addParam("userCode",StringBaseOpt.objectToString(filterMap.get("userCode")));
        }
        return DatabaseOptUtils.listObjectsByNamedSqlAsJson(this, qap.getQuery(), qap.getParams(), pageDesc);
    }


    /**
     * 获取用户所在租户
     * @param filterMap 过滤
     * @return List
     */
    public List<TenantInfo> listUserTenant(Map<String,Object> filterMap){
        String sql = " SELECT " +
            "DISTINCT " +
            "A.TOP_UNIT, A.UNIT_NAME,A.SOURCE_URL,A.OWN_USER,a.pic_id,a.logo_file_id " +
            "FROM F_TENANT_INFO A  JOIN F_USER_UNIT B ON A.TOP_UNIT = B.TOP_UNIT WHERE A.IS_AVAILABLE = 'T'   AND B.USER_CODE = :userCode " ;
        return getJdbcTemplate().execute((ConnectionCallback<List<TenantInfo>>) conn ->OrmDaoUtils.queryObjectsByNamedParamsSql(conn, sql ,
            filterMap, TenantInfo.class));
    }

    /**
     * 校验用户是否为租户所有者
     * @param topUnit 租户
     * @param userCode 用户代码
     * @return boolean
     */
    public boolean userIsOwner(String topUnit,String userCode) {
        String sql = " SELECT COUNT(1) FROM F_TENANT_INFO WHERE TOP_UNIT = ? AND OWN_USER = ? ";
        return NumberBaseOpt.castObjectToInteger(
            DatabaseOptUtils.getScalarObjectQuery(this, sql,new Object[]{topUnit, userCode}))> 0;
    }
}
