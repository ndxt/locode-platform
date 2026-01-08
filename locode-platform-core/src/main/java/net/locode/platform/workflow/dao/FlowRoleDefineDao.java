package net.locode.platform.workflow.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.workflow.po.FlowRoleDefine;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;


@Repository
public class FlowRoleDefineDao extends BaseDaoImpl<FlowRoleDefine, JSONObject> {

    @Transactional
    public Map<String, String> getRoleMapByFlowId(String flowCode, Integer version) {
        Map<String,String> roleMap = new LinkedHashMap<>();
        String sql = "select role.role_code, role.role_name from f_flow_role_define role " +
            "left join F_FLOW_DEFINE define " +
            "on role.MODULE_ID=define.MODULE_ID " +
            "where  define.FLOW_CODE = ?  and define.FLOW_VERSION = ?" +
            "order by role.ROLE_ORDER";
       JSONArray dataList = DatabaseOptUtils.listObjectsBySqlAsJson(this,
                      sql, new Object[]{flowCode, version});
        if (dataList == null) {
            return roleMap;
        }
        for(Object role : dataList){
            if (role instanceof JSONObject jo){
                roleMap.put(jo.getString("roleCode"), jo.getString("roleName"));
            }
        }
        return roleMap;
    }

    @Transactional
    public Map<String,String> getRoleMapByModuleId(String moduleId) {
        Map<String,String> roleMap = new LinkedHashMap<>();
        String sql = "select role.role_code, role.role_name from f_flow_role_define role " +
                "where role.MODULE_ID = ?" +
                "order by role.ROLE_ORDER";
        JSONArray dataList = DatabaseOptUtils.listObjectsBySqlAsJson(this,
                sql, new Object[]{moduleId});
        if (dataList == null) {
            return roleMap;
        }
        for(Object role : dataList){
            if (role instanceof JSONObject jo){
                roleMap.put(jo.getString("roleCode"), jo.getString("roleName"));
            }
        }
        return roleMap;
    }

    @Transactional
    public FlowRoleDefine getFlowRoleByFlowId(String flowCode, Integer version, String roleCode) {
        String sqlFilter = " left join F_FLOW_DEFINE define " +
                "on role.MODULE_ID=define.MODULE_ID " +
                "where define.FLOW_CODE = ? and define.FLOW_VERSION = ? and role.ROLE_CODE = ?" ;
        List<FlowRoleDefine> roleList =this.listObjectsByFilter(sqlFilter,
                new Object[]{flowCode, version, roleCode}, "role");
        if(roleList == null || roleList.isEmpty()) return null;
        return roleList.get(0);
    }

    @Override
    public int updateObject(FlowRoleDefine o) {
        return super.updateObjectWithNullField(o);
    }

    @Transactional
    public FlowRoleDefine getFlowRoleById(String moduleId, String roleCode) {
        if(StringUtils.isBlank(moduleId) || StringUtils.isBlank(roleCode)) return null;
        return this.getObjectById(
            CollectionsOpt.createHashMap("moduleId", moduleId, "roleCode", roleCode)
        );
    }

    public List<FlowRoleDefine> listFlowRoleByModule(String moduleId) {
        return listObjectsByProperties(Map.of("moduleId", moduleId));
    }
}
