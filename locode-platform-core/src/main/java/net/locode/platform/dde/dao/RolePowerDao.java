package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.dde.po.RolePower;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Repository
public class RolePowerDao  extends BaseDaoImpl<RolePower, JSONObject> {

    /**
     * 查询角色在指定应用下的全部 API 权限。草稿 API 优先，已发布但不在草稿中的 API 也保留。
     */
    public List<RolePower> listRolePowersByRoleAndApplication(String roleCode,
                                                              String applicationId) {
        String sqlSen = "select rp.ROLE_CODE, rp.OPT_API_ID, rp.LAST_UPDATOR, "
            + "rp.OPT_SCOPE_CODES, rp.LAST_UPDATE_TIME from F_ROLE_POWER rp "
            + "where rp.ROLE_CODE = ? and (exists (select 1 from F_OPT_API_DRAFT d "
            + "where d.OPT_API_ID = rp.OPT_API_ID and d.APPLICATION_ID = ?) "
            + "or exists (select 1 from F_OPT_API_INFO i where i.OPT_API_ID = rp.OPT_API_ID "
            + "and i.APPLICATION_ID = ?)) order by rp.OPT_API_ID";
        return listObjectsBySql(sqlSen, new Object[]{roleCode, applicationId, applicationId});
    }

    /**
     * 返回确实属于指定应用且不是内部菜单权限接口的 API ID；用于阻断跨应用/跨职责写入。
     */
    public Set<String> filterApiIdsByApplication(Collection<String> apiIds,
                                                  String applicationId) {
        if (apiIds == null || apiIds.isEmpty()) {
            return Set.of();
        }
        String sqlSen = "select distinct OPT_API_ID from ("
            + "select OPT_API_ID from F_OPT_API_DRAFT where APPLICATION_ID = :applicationId "
            + "and OPT_API_ID in (:apiIds) and (ROUTE_URL is null "
            + "or ROUTE_URL not like '/__menu_permission/%') union select OPT_API_ID "
            + "from F_OPT_API_INFO where APPLICATION_ID = :applicationId "
            + "and OPT_API_ID in (:apiIds) and (ROUTE_URL is null "
            + "or ROUTE_URL not like '/__menu_permission/%')) app_api";
        List<Object[]> rows = DatabaseOptUtils.listObjectsByNamedSql(this, sqlSen,
            CollectionsOpt.createHashMap("applicationId", applicationId,
                "apiIds", new ArrayList<>(apiIds)));
        if (rows == null || rows.isEmpty()) {
            return Set.of();
        }
        Set<String> result = new LinkedHashSet<>();
        for (Object[] row : rows) {
            if (row != null && row.length > 0) {
                String apiId = StringBaseOpt.castObjectToString(row[0]);
                if (apiId != null && !apiId.isEmpty()) {
                    result.add(apiId);
                }
            }
        }
        return result;
    }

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
                    String trimmed = scope == null ? null : scope.trim();
                    if(trimmed != null && !trimmed.isEmpty())
                        scopeCodes.add(trimmed);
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

    /**
     * 该 API 是否有任一角色配置了数据范围（OPT_SCOPE_CODES 非空）。
     * 用于 GET 结果缓存禁用判定：配置了数据范围的 API 结果因角色而异，不允许走结果缓存。
     */
    public boolean apiHasDataScopeConfigured(String apiId){
        return NumberBaseOpt.castObjectToLong(DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(*) from F_ROLE_POWER where OPT_API_ID = :apiId " +
                        "and OPT_SCOPE_CODES is not null and OPT_SCOPE_CODES <> ''",
                CollectionsOpt.createHashMap("apiId", apiId)), 0L) > 0;
    }

    public List<String> listRoleCodesByApiId(String apiId){
        String sqlSen = "select ROLE_CODE from F_ROLE_POWER where OPT_API_ID = ?";
        List<Object[]> objs = DatabaseOptUtils.listObjectsBySql(this, sqlSen,
                new Object[]{apiId});
        if(objs==null) return null;
        return CollectionsOpt.mapCollectionToList(objs, obj -> StringBaseOpt.castObjectToString(obj[0]));
    }
}
