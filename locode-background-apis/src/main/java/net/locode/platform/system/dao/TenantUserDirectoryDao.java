package net.locode.platform.system.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.BooleanBaseOpt;
import net.locode.platform.system.po.TenantUserDirectory;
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

    public List<TenantUserDirectory> listLoginUserDirectory(){
        return this.listObjectsByProperties(Map.of("canLogin", BooleanBaseOpt.ONE_CHAR_TRUE));
    }
}
