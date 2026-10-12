package net.locode.platform.dde.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.dde.po.OptDataScope;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

@Repository
public class OptDataScopeDao extends BaseDaoImpl<OptDataScope, String> {

    public boolean isScopeInApplication(String scopeCode, String applicationId) {
        List<OptDataScope> scopes = listObjectsBySql(
                "select s.* from F_OPT_DATA_SCOPE s join F_MODULE_INFO m on m.MODULE_ID = s.MODULE_ID"
                        + " where s.OPT_SCOPE_CODE = ? and m.APPLICATION_ID = ?",
                new Object[]{scopeCode, applicationId});
        return scopes != null && !scopes.isEmpty();
    }

    public List<String> listDataScopeFilters(Collection<String> scopeCodes){
        String sqlSen = "select FILTER_CONDITION from F_OPT_DATA_SCOPE where OPT_SCOPE_CODE in (:scopeCodes)";
        List<Object[]> objs = DatabaseOptUtils.listObjectsByNamedSql(this, sqlSen,
                CollectionsOpt.createHashMap("scopeCodes", scopeCodes));
        if(objs==null) return null;
        List<String> filters = new ArrayList<>();
        for(Object[] obj : objs) {
            filters.add(StringBaseOpt.castObjectToString(obj[0]));
        }
        return filters;
    }

    /**
     * 按模块 ID 集合查询数据权限范围（应用下所有模块），供角色授权界面列出可选数据范围。
     */
    public List<OptDataScope> listDataScopesByModuleIds(Collection<String> moduleIds){
        if (moduleIds == null || moduleIds.isEmpty()) {
            return List.of();
        }
        String placeholders = String.join(",", java.util.Collections.nCopies(moduleIds.size(), "?"));
        return this.listObjectsBySql(
                "select * from F_OPT_DATA_SCOPE where MODULE_ID in (" + placeholders + ") "
                        + "order by MODULE_ID, OPT_SCOPE_CODE",
                moduleIds.toArray());
    }

}
