package net.locode.platform.workflow.dao;


import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.workflow.po.NodeInstance;
import org.springframework.stereotype.Repository;

@Repository("nodeInstanceDao")
public class NodeInstanceDao extends BaseDaoImpl<NodeInstance, String> {

}
