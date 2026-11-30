package net.locode.platform.system.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.system.po.UserRole;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository("userRoleDao")
public class UserRoleDao extends BaseDaoImpl<UserRole, JSONObject> {

    public boolean lockActiveMember(String topUnit, String userCode) {
        List<?> memberships = DatabaseOptUtils.listObjectsBySql(this,
                "select m.USER_UNIT_ID from F_USER_UNIT m join F_USER_INFO u on u.USER_CODE=m.USER_CODE"
                        + " where m.TOP_UNIT=? and m.USER_CODE=? and u.USER_STATUS='T' order by m.USER_UNIT_ID for update",
                new Object[]{topUnit, userCode});
        return memberships != null && !memberships.isEmpty();
    }

    public UserRole lockUserRole(String userCode, String roleCode) {
        List<UserRole> rows = listObjectsBySql("select * from F_USER_ROLE where USER_CODE=? and ROLE_CODE=? for update",
                new Object[]{userCode, roleCode});
        return rows == null || rows.isEmpty() ? null : rows.get(0);
    }

    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("roleName", CodeBook.LIKE_HQL_ID);
        return filterField;
    }

    @Transactional
    public JSONArray listUserRoles(String topUnit, String userCode) {
        String sql = "select a.user_code, a.role_code, b.role_type, b.application_id" +
                " from f_user_role a join f_role_info b on a.role_code=b.role_code " +
                "where a.user_code = ? and a.top_unit= ?";
        return DatabaseOptUtils.listObjectsBySqlAsJson(this, sql, new Object[]{userCode, topUnit});
    }

    /**
     * 查询用户在指定租户下、通过 ROLE_TYPE='S' 的应用角色归属的应用列表（仅有效状态应用）
     * @param topUnit 租户代码
     * @param userCode 用户代码
     * @return 应用列表 JSONArray
     */
    @Transactional
    public JSONArray listUserApplications(String topUnit, String userCode) {
        String sql = "select distinct c.APPLICATION_ID, c.APP_NAME, c.APP_TYPE, c.LOGO_FILE_ID" +
                " from f_user_role a" +
                " join f_role_info b on a.role_code = b.role_code" +
                " join f_application_info c on b.application_id = c.APPLICATION_ID" +
                " where a.user_code = ? and a.top_unit = ? and b.role_type = 'S'" +
                " and c.APP_STATUS = 'T'" +
                " order by c.APP_NAME, c.APPLICATION_ID";
        return DatabaseOptUtils.listObjectsBySqlAsJson(this, sql, new Object[]{userCode, topUnit});
    }

    @Transactional
    public List<UserRole> listRoleUsers(String roleCode) {
        return super.listObjectsByProperties(CollectionsOpt.createHashMap("roleCode",roleCode));
    }

    @Transactional
    public void deleteUserRoleByRoleCode(String roleCode) {
        super.deleteObjectsByProperties(CollectionsOpt.createHashMap("roleCode", roleCode));
    }

    @Transactional
    public void deleteUserRoleByUserCode(String topUnit, String userCode) {
        super.deleteObjectsByProperties(CollectionsOpt.createHashMap(
                "topUnit", topUnit, "userCode", userCode));
    }

    @Transactional
    public UserRole getUserRoleById(String userCode, String roleCode) {
        return super.getObjectById(
                CollectionsOpt.createHashMap("userCode",userCode, "roleCode",roleCode));
    }
    @Transactional
    public void deleteUserRoleById(String userCode, String roleCode) {
        super.deleteObjectsByProperties(
                CollectionsOpt.createHashMap("userCode",userCode, "roleCode",roleCode));
    }

}
