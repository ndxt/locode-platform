package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.dde.po.RolePower;
import org.springframework.stereotype.Repository;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Repository
public class RolePowerDao  extends BaseDaoImpl<RolePower, JSONObject> {

    public Set<String> listRolePowerScopeByApiId(List<String> roleCodes, String apiId){
        String sqlSen = "select OPT_SCOPE_CODES from F_ROLE_POWER where OPT_API_ID = :apiId " +
                " and ROLE_CODE in (:roleCodes) and OPT_SCOPE_CODES is not null";
        List<Object[]> objs = DatabaseOptUtils.listObjectsByNamedSql(this, sqlSen,
                CollectionsOpt.createHashMap("apiId", apiId, "roleCodes", roleCodes));
        if(objs==null) return null;
        Set<String> scopeCodes = new HashSet<>();
        for(Object[] obj : objs){
            if(obj != null && obj.length > 0){
                String scopeCode = StringBaseOpt.castObjectToString(obj[0]);
                if(scopeCode == null || scopeCode.isEmpty()) continue;
                String[] scopes = scopeCode.split(",");
                for(String scope : scopes){
                    if(scope != null && !scope.isEmpty())
                        scopeCodes.add(scope);
                }
            }
        }
        return scopeCodes;
    }

    public Set<String> listApiIdsByRoleCodesAndAppId(List<String> roleCodes, String applicationId){
        if(roleCodes == null || roleCodes.isEmpty()) return new HashSet<>();
        String sqlSen = "select distinct rp.OPT_API_ID from F_ROLE_POWER rp " +
                "inner join F_OPT_API_INFO api on rp.OPT_API_ID = api.OPT_API_ID " +
                "where rp.ROLE_CODE in (:roleCodes) and api.APPLICATION_ID = :applicationId";
        List<Object[]> objs = DatabaseOptUtils.listObjectsByNamedSql(this, sqlSen,
                CollectionsOpt.createHashMap("roleCodes", roleCodes, "applicationId", applicationId));
        if(objs == null) return new HashSet<>();
        Set<String> apiIds = new HashSet<>();
        for(Object[] obj : objs){
            if(obj != null && obj.length > 0){
                String apiId = StringBaseOpt.castObjectToString(obj[0]);
                if(apiId != null && !apiId.isEmpty()) {
                    apiIds.add(apiId);
                }
            }
        }
        return apiIds;
    }

    public void deleteRolePowersByRole(String roleCode){
        this.deleteObjectsByProperties(Map.of("roleCode", roleCode));
    }

    public void deleteRolePowersByApp(String applicationId){
        DatabaseOptUtils.doExecuteSql(this,
                "delete from F_ROLE_POWER where OPT_API_ID in " +
                        "(select OPT_API_ID from f_opt_api_info where APPLICATION_ID = ?)",
                new Object[]{applicationId} );
    }

    public List<String> listRoleCodesByApiId(String apiId){
        String sqlSen = "select ROLE_CODE from F_ROLE_POWER where OPT_API_ID = ?";
        List<Object[]> objs = DatabaseOptUtils.listObjectsBySql(this, sqlSen,
                new Object[]{apiId});
        if(objs==null) return null;
        return CollectionsOpt.mapCollectionToList(objs, obj -> StringBaseOpt.castObjectToString(obj[0]));
    }
}
