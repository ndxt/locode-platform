package net.locode.platform.system.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.RoleInfo;
import org.apache.commons.lang3.Strings;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("roleInfoDao")
public class RoleInfoDao extends BaseDaoImpl<RoleInfo, String>{

    /**
     * 锁定角色授权聚合根，串行化同一角色的批量权限同步。
     */
    public RoleInfo getRoleByCodeForUpdate(String roleCode) {
        List<RoleInfo> roles = listObjectsBySql(
            "select * from F_ROLE_INFO where ROLE_CODE = ? for update",
            new Object[]{roleCode});
        return roles == null || roles.isEmpty() ? null : roles.get(0);
    }

    public List<RoleInfo> listAllRoleByTenant(String topUnit, String roleType) {
        if("F".equals(roleType)){
            return super.listObjectsByFilter( " where TOP_UNIT = 'system' and ROLE_TYPE = 'F'", new Object[]{});
        }
        if("A".equals(roleType)){
            return super.listObjectsByFilter(
                    " where TOP_UNIT = ?",
                    new Object[]{topUnit});
        }
        if(Strings.CS.equalsAny(roleType,"D","S","G","I")) {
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

    public List<RoleInfo> listMemberAssignableApplicationRoles(String applicationId, String topUnit) {
        return super.listObjectsByFilter(
                " where ROLE_TYPE = 'S' and APPLICATION_ID = ? and TOP_UNIT = ?"
                        + " and ROLE_CODE not in (?, ?, ?, ?) order by ROLE_CODE",
                new Object[]{applicationId, topUnit, ConstValueRepo.ROLE_CODE_PUBLIC,
                        ConstValueRepo.ROLE_CODE_ANONYMOUS, ConstValueRepo.ROLE_CODE_LOGGED_IN,
                        ConstValueRepo.ROLE_CODE_FORBIDDEN});
    }

    public List<RoleInfo> listAssignableRolesByApplication(String applicationId, String topUnit) {
        return super.listObjectsByFilter(
                " where ((ROLE_TYPE = 'S' and APPLICATION_ID = ? and TOP_UNIT = ?)"
                        + " or (ROLE_TYPE = 'D' and TOP_UNIT = ?))"
                        + " and ROLE_CODE not in (?, ?)"
                        + " or (ROLE_TYPE = 'F' and TOP_UNIT = ? and ROLE_CODE in (?, ?)"
                        + " and (APPLICATION_ID is null or APPLICATION_ID = '')) order by ROLE_CODE",
                new Object[]{applicationId, topUnit, topUnit, ConstValueRepo.ROLE_CODE_PUBLIC, ConstValueRepo.ROLE_CODE_ANONYMOUS,
                        ConstValueRepo.SYSTEM_TENANT_TOP_UNIT,
                        ConstValueRepo.ROLE_CODE_PUBLIC, ConstValueRepo.ROLE_CODE_ANONYMOUS});
    }

}
