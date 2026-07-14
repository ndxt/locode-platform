package net.locode.platform.system.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.system.po.ApiClient;
import org.springframework.stereotype.Repository;

@Repository("apiClientDao")
public class ApiClientDao extends BaseDaoImpl<ApiClient, String> {
}
