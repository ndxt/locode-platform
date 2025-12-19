package net.locode.platform.pm.dao;

import com.alibaba.fastjson.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.pm.po.HelpDoc;
import org.springframework.stereotype.Repository;

@Repository("helpDocDao")
public class HelpDocDao extends BaseDaoImpl<HelpDoc, JSONObject> {

}
