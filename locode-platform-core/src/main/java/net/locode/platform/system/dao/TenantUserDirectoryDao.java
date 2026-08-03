package net.locode.platform.system.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import net.locode.platform.system.po.TenantUserDirectory;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

@Repository("tenantUserDirectoryDao")
public class TenantUserDirectoryDao extends BaseDaoImpl<TenantUserDirectory, String> {
    /**
     * 查询某个租户下的用户目录， 理论上最多只有一个，但不做限制
     * @param topUnit 租户机构代码
     * @return 用户目录列表
     */
    public List<TenantUserDirectory> listTenantUserDirectory(String topUnit){
        return this.listObjectsByProperties(Map.of("topUnit", topUnit));
    }

    public JSONArray listLoginUserDirectory(String directoryType){
        String sql = "select directory_id, directory_name, top_unit, directory_type, can_login " +
                " from f_tenant_user_directory where can_login = 'T' ";
        if(StringUtils.isNotBlank(directoryType) && !"all".equalsIgnoreCase(directoryType)) {
            return DatabaseOptUtils.listObjectsBySqlAsJson(this, sql+" and directory_type =?",
                    new Object[]{directoryType});
        }
        return DatabaseOptUtils.listObjectsBySqlAsJson(this, sql);
    }
}
