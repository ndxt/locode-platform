package net.locode.platform.system.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import net.locode.platform.system.po.TenantMemberApply;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

@Repository("tenantMemberApplyDao")
public class TenantMemberApplyDao extends BaseDaoImpl<TenantMemberApply, JSONObject> {
    public JSONArray listUserApplyJoinTenant(String userCode, String applyType, String applyStaus) {
        String sqlSen = "select a.user_code, a.top_unit, a.apply_type, a.apply_time, a.apply_state, a.apply_remark," +
                " a.approve_remark, a.unit_code, a.user_station, a.user_rank, a.POST_RANK ," +
                " b.tenant_name, c.UNIT_NAME" +
                " from f_tenant_member_apply a join f_tenant_info b on a.top_unit = b.top_unit " +
                " left join F_UNIT_INFO c on a.unit_code = c.unit_code " +
                " where a.user_code = ? and a.apply_type =? ";

        if (StringUtils.equalsAny(applyStaus, "A", "R", "C", "D")) {
            return DatabaseOptUtils.listObjectsBySqlAsJson(this,
                    sqlSen + "and a.apply_state =?",
                    new Object[]{userCode, applyType, applyStaus});
        }
        return DatabaseOptUtils.listObjectsBySqlAsJson(this, sqlSen ,
                new Object[]{userCode, applyType});
    }
}
