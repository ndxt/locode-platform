package net.locode.platform.system.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.system.po.RoleInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("roleInfoDao")
public class RoleInfoDao extends BaseDaoImpl<RoleInfo, String>{

    public List<RoleInfo> listAllRoleByTenant(String topUnit, String roleType) {
        if("F".equals(roleType)){
            return super.listObjectsByFilter( " where TOP_UNIT = 'system' and ROLE_TYPE = 'F'", new Object[]{});
        }
        if("A".equals(roleType)){
            return super.listObjectsByFilter(
                    " where TOP_UNIT = ?",
                    new Object[]{topUnit});
        }
        if(StringUtils.equalsAny(roleType,"D","S","G","I")) {
            return super.listObjectsByFilter(
                    " where ROLE_TYPE = ? and TOP_UNIT = ?",
                    new Object[]{roleType, topUnit});
        }
        return super.listObjectsByFilter(
                " where TOP_UNIT = ? or (TOP_UNIT = 'system' and ROLE_TYPE = 'F')",
                new Object[]{topUnit});

    }

    public List<RoleInfo> listAllRoleByApplication(String applicationId) {
        return super.listObjectsByFilter(
                " where ROLE_TYPE = 'S' and APPLICATION_ID = ?",
                new Object[]{applicationId});
    }

}
