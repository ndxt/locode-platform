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
}
