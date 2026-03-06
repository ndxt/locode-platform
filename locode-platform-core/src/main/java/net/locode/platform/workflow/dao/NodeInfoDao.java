package net.locode.platform.workflow.dao;

import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.workflow.po.NodeInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
@Repository
public class NodeInfoDao extends BaseDaoImpl<NodeInfo, String>
    {
    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("nodeName" , CodeBook.LIKE_HQL_ID);
        filterField.put("nodeDesc" , CodeBook.LIKE_HQL_ID);
        return filterField;
    }

    @Transactional
    public Set<String> getUnitExp(String flowCode, Integer version) {
        Map<String, Object> paramMap = new HashMap<>();
        paramMap.put("flowCode", flowCode);
        paramMap.put("version", version);

        List<NodeInfo> nodeList = this.listObjectsByFilter("where unit_Exp is not null and FLOW_CODE = :flowCode and FLOW_VERSION = :version",paramMap);

        Set<String> unitExpSet = new HashSet<String>();

        for (NodeInfo node : nodeList) {
            if (StringUtils.isNotBlank(node.getUnitExp())) {
                unitExpSet.add(node.getUnitExp());
            }
        }

        return unitExpSet;
    }

    @Transactional
    public List<NodeInfo> listNodeByNodecode(String flowCode, Integer version, String nodeCode) {
        return this.listObjectsByFilter("where FLOW_CODE=? " +
                "and flow_version=? and node_Code=?",new Object[]{flowCode,  version,  nodeCode});
    }

    @Transactional
    public NodeInfo getNodeByNodeInstId(String nodeInstId) {
        List<NodeInfo> nodes = this.listObjectsBySql(
            "select a.* from F_FLOW_NODE_INSTANCE b join F_FLOW_NODE_INFO a on b.NODE_ID = a.NODE_ID " +
            "where b.NODE_INST_ID = ?", new Object[]{nodeInstId});
        return (nodes == null || nodes.isEmpty()) ? null : nodes.get(0);
    }
}
