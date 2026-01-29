package net.locode.platform.system.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.system.po.TenantMemberApply;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

@Repository("tenantMemberApplyDao")
public class TenantMemberApplyDao extends BaseDaoImpl<TenantMemberApply, JSONObject> {

    private static String buildStateInSql(String [] applyStates){
        StringBuilder stringBuilder = new StringBuilder();
        for(String applyState : applyStates){
            if(StringUtils.isNotBlank(applyState)) {
                if(!stringBuilder.isEmpty())
                    stringBuilder.append(",");
                stringBuilder.append("'").append(applyState.charAt(0)).append("'");
            }
        }
        return stringBuilder.toString();
    }

    public JSONArray listUserApplyJoinTenant(String userCode, String applyType, String [] applyStates) {
        String sqlSen = "select a.user_code, a.top_unit, a.apply_type, a.apply_time, a.apply_state, a.apply_remark," +
                " a.approve_remark, a.unit_code, a.user_station, a.user_rank, a.POST_RANK ," +
                " b.tenant_name, c.UNIT_NAME" +
                " from f_tenant_member_apply a join f_tenant_info b on a.top_unit = b.top_unit " +
                " left join F_UNIT_INFO c on a.unit_code = c.unit_code " +
                " where a.user_code = ? and a.apply_type =? ";

        if (applyStates != null ){
            if(applyStates.length == 1) {
                return DatabaseOptUtils.listObjectsBySqlAsJson(this,
                        sqlSen + "and a.apply_state = ?",
                        new Object[]{userCode, applyType, applyStates[0]});
            } else {
                return DatabaseOptUtils.listObjectsBySqlAsJson(this,
                        sqlSen + "and a.apply_state in (" + buildStateInSql(applyStates) + ") ",
                        new Object[]{userCode, applyType});
            }
        }
        return DatabaseOptUtils.listObjectsBySqlAsJson(this, sqlSen ,
                new Object[]{userCode, applyType});
    }

    public JSONArray listTenantInviteUser(String topUnit, String applyType, String[] applyStates, PageDesc pageDesc){
        String sqlSen = "select a.user_code, a.top_unit, a.apply_type, a.apply_time, a.apply_state, a.apply_remark," +
                " a.approve_remark, a.unit_code, a.user_station, a.user_rank, a.POST_RANK ," +
                " b.user_name, b.login_name, c.UNIT_NAME" +
                " from f_tenant_member_apply a join f_user_info b on a.user_code = b.user_code " +
                " left join F_UNIT_INFO c on a.unit_code = c.unit_code " +
                " where a.top_unit = ? and a.apply_type = ? ";

        if (applyStates != null ){
            if(applyStates.length == 1) {
                return DatabaseOptUtils.listObjectsBySqlAsJson(this,
                        sqlSen + " and a.apply_state = ? order by a.apply_time desc",
                        new Object[]{topUnit, applyType, applyStates[0]}, pageDesc);
            } else {
                return DatabaseOptUtils.listObjectsBySqlAsJson(this,
                        sqlSen + "and a.apply_state in (" + buildStateInSql(applyStates) + ") order by a.apply_time desc",
                        new Object[]{topUnit, applyType}, pageDesc);
            }
        }

        return DatabaseOptUtils.listObjectsBySqlAsJson(this,
                sqlSen  + " order by a.apply_time desc",
                new Object[]{topUnit, applyType}, pageDesc);
    }

}
