package net.locode.platform.workflow.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.workflow.po.FlowInstance;
import org.springframework.stereotype.Repository;

@Repository("flowInstanceDao")
public class FlowInstanceDao extends BaseDaoImpl<FlowInstance, String> {

}
