package net.locode.platform.system.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.system.po.LoginInfo;
import org.springframework.stereotype.Repository;

@Repository("loginInfoDao")
public class LoginInfoDao extends BaseDaoImpl<LoginInfo, JSONObject> {

}
