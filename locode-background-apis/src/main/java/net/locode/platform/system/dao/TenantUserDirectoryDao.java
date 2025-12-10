package net.locode.platform.system.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.BooleanBaseOpt;
import net.locode.platform.system.po.TenantUserDirectory;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

@Repository("tenantUserDirectoryDao")
public class TenantUserDirectoryDao extends BaseDaoImpl<TenantUserDirectory, String> {
    public List<TenantUserDirectory> listTenantUserDirectory(String topUnit){
        return this.listObjectsByProperties(Map.of("topUnit", topUnit));
    }

    public List<TenantUserDirectory> listLoginUserDirectory(){
        return this.listObjectsByProperties(Map.of("canLogin", BooleanBaseOpt.ONE_CHAR_TRUE));
    }
}
