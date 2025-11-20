package net.locode.platform.system.dao;

import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.database.orm.OrmDaoUtils;
import net.locode.platform.system.po.RoleInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository("roleInfoDao")
public class RoleInfoDao extends BaseDaoImpl<RoleInfo, String>{

    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("roleCode", CodeBook.LIKE_HQL_ID);
        filterField.put("publicUnitRole", "(ROLE_TYPE='P' or (ROLE_TYPE='D' and UNIT_CODE = :publicUnitRole))");
        filterField.put("NP_ALL", "(ROLE_TYPE='F' or ROLE_TYPE='G' or ROLE_TYPE='P')");
        filterField.put("NP_GLOBAL", "(ROLE_TYPE='G' or ROLE_TYPE='P')");
        filterField.put("NP_OWNER", "(ROLE_TYPE='D' or ROLE_TYPE='S')");

        filterField.put("roleName", CodeBook.LIKE_HQL_ID);
        filterField.put("ROLEDESC", CodeBook.LIKE_HQL_ID);
        filterField.put("isValid", CodeBook.EQUAL_HQL_ID);
        filterField.put("roleType", CodeBook.EQUAL_HQL_ID);
        filterField.put("unitCode", CodeBook.EQUAL_HQL_ID);
        filterField.put("ownerCode", "UNIT_CODE = :ownerCode");

        filterField.put("roleNameEq", "ROLE_NAME = :roleNameEq");
        filterField.put("(date)createDateBeg", "CREATE_TIME>= :createDateBeg");
        filterField.put("(nextday)createDateEnd", "CREATE_TIME< :createDateEnd");

        filterField.put("unitRole", "(ROLE_TYPE='D' and UNIT_CODE = :unitRole)");
        filterField.put("subSystemRole", "(ROLE_TYPE='S' and APPLICATION_ID = :subSystemRole)");
        filterField.put("topUnit", "(ROLE_TYPE='G' or UNIT_CODE = :topUnit)"); //(ROLE_TYPE='D' ， ROLE_TYPE='P' or
        filterField.put("osRole", "(ROLE_TYPE <> 'S' or APPLICATION_ID = :osRole)"); // 这个一定要和 topUnit 联合使用
        return filterField;
    }


    @Transactional
    public List<RoleInfo> listAllRoleByTenant(String topUnit, String roleType) {
        if(StringUtils.equalsAny(roleType,"D","S","F","G","P")) {
            return super.listObjectsByFilter(
                    " where ROLE_TYPE = ? and TOP_UNIT = ?",
                    new Object[]{roleType, topUnit});
        }else{
            return super.listObjectsByFilter(
                    " where TOP_UNIT = ?",
                    new Object[]{topUnit});
        }
    }
    public List<RoleInfo> listAllRoleByApplication(String applicationId) {
        return super.listObjectsByFilter(
                " where ROLE_TYPE = 'S' and APPLICATION_ID = ?",
                new Object[]{applicationId});
    }

}
