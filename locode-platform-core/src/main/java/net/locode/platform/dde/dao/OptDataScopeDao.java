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

}
