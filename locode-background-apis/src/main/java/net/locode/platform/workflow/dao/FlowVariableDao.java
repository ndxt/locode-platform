package net.locode.platform.workflow.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.workflow.po.FlowVariable;
import org.springframework.stereotype.Repository;

@Repository("flowVariableDao")
public class FlowVariableDao extends BaseDaoImpl<FlowVariable, JSONObject> {

}
