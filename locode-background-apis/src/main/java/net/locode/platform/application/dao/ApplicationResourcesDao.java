package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.application.po.ApplicationResources;
import org.springframework.stereotype.Repository;

@Repository("applicationResourcesDao")
public class ApplicationResourcesDao extends BaseDaoImpl<ApplicationResources, JSONObject> {

}
