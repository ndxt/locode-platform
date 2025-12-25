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
