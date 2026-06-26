package net.locode.platform.system.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import net.locode.platform.system.po.TenantInfo;
import org.springframework.stereotype.Repository;

@Repository
public class TenantInfoDao extends BaseDaoImpl<TenantInfo, String> {

    /**
     * 获取用户所在租户
     * @param userCode 用户名
     * @return List
     */
    public JSONArray listUserTenants(String userCode){
        return DatabaseOptUtils.listObjectsBySqlAsJson(this,
                " SELECT DISTINCT " +
                "A.TOP_UNIT, A.tenant_name, A.tenant_route, A.OWN_USER, A.tenant_desc, A.LOGO_FILE_ID, A.creator " +
                "FROM F_TENANT_INFO A JOIN F_USER_UNIT B ON A.TOP_UNIT = B.TOP_UNIT" +
                " WHERE B.USER_CODE = ?" , new Object[]{userCode});
    }

    public boolean isExistTopUnit(String topUnit){
        return NumberBaseOpt.castObjectToInteger(
                DatabaseOptUtils.getScalarObjectQuery(this,
                        "select count(*) as unitSum from F_TENANT_INFO " +
                                "where TOP_UNIT = ?", new Object[]{topUnit}),0) > 0;
    }

    public int countUserCreateTenant(String userCode){
        return NumberBaseOpt.castObjectToInteger(
                DatabaseOptUtils.getScalarObjectQuery(this,
                        "select count(*) as tenantSum from F_TENANT_INFO " +
                                "where creator = ? or own_user = ? ", new Object[]{userCode, userCode}),0);
    }

    public void updateTenantFileSpace(String topUnit, long spaceSize){
        DatabaseOptUtils.doExecuteSql(this,
                "update F_TENANT_INFO set " +
                        "FILE_SPACE_SIZE = ?, " +
                        "FILE_SPACE_STAT_TIME = ? " +
                        "where TOP_UNIT = ? ",
                new Object[]{spaceSize, DatetimeOpt.currentUtilDate(), topUnit});
    }
}
