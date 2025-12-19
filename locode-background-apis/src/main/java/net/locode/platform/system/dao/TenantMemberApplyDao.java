package net.locode.platform.system.dao;

import com.alibaba.fastjson.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.system.po.TenantMemberApply;
import org.springframework.stereotype.Repository;

@Repository("tenantMemberApplyDao")
public class TenantMemberApplyDao extends BaseDaoImpl<TenantMemberApply, JSONObject> {
}
