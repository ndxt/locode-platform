package net.locode.platform.workflow.service.impl;

import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.dao.NodeInstanceDao;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.service.FlowVersionMigrationService;
import net.locode.platform.workflow.service.utils.FlowOptUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class FlowVersionMigrationServiceImpl implements FlowVersionMigrationService {

    @Autowired private FlowInfoDao flowInfoDao;
    @Autowired private NodeInstanceDao nodeInstanceDao;

    private void checkUpgradeFlowVersion(String flowCode, int newVersion, int oldVersion) {
        String sql = "select count(0) as notMapNodes from f_flow_node_instance a left join f_flow_node_info n on (a.NODE_ID=n.NODE_ID) "
            + "where a.FLOW_INST_ID in (select f.FLOW_INST_ID from f_flow_instance f where f.INST_STATE in ('N','P') "
            + "and f.FLOW_CODE = ? and f.FLOW_VERSION = ?) and a.NODE_STATE in ('N','P','W') "
            + "and not exists (select b.* from f_flow_node_info b where b.FLOW_CODE= ? and b.FLOW_VERSION =? and b.NODE_CODE = n.NODE_CODE)";
        long count = NumberBaseOpt.castObjectToLong(DatabaseOptUtils.getScalarObjectQuery(nodeInstanceDao, sql,
            new Object[]{flowCode, oldVersion, flowCode, newVersion}), 0L);
        if (count > 0) throw new ObjectException(ObjectException.DATA_NOT_INTEGRATED,
            I18nSupport.getMessage("workflow.654.flow_migrate_failed"));
    }

    private void migrateNodes(String flowCode, int newVersion, int oldVersion) {
        String nodeSql = "update f_flow_node_instance a set a.NODE_ID = (select max(b.NODE_ID) from f_flow_node_info b "
            + "where b.FLOW_CODE= ? and b.FLOW_VERSION = ? and b.NODE_CODE = (select c.NODE_CODE from f_flow_node_info c where c.NODE_ID = a.NODE_ID)) "
            + "where FLOW_INST_ID in (select f.FLOW_INST_ID from f_flow_instance f where f.INST_STATE in ('N','P') and f.FLOW_CODE = ? and f.FLOW_VERSION = ?) "
            + "and exists (select bb.NODE_ID from f_flow_node_info bb where bb.FLOW_CODE= ? and bb.FLOW_VERSION =? "
            + "and bb.NODE_CODE = (select c.NODE_CODE from f_flow_node_info c where c.NODE_ID = a.NODE_ID))";
        DatabaseOptUtils.doExecuteSql(nodeInstanceDao, nodeSql,
            new Object[]{flowCode, newVersion, flowCode, oldVersion, flowCode, newVersion});
        String flowSql = "update f_flow_instance f set f.FLOW_VERSION = ? where f.INST_STATE in ('N','P') and f.FLOW_CODE= ? and f.FLOW_VERSION = ?";
        DatabaseOptUtils.doExecuteSql(nodeInstanceDao, flowSql, new Object[]{newVersion, flowCode, oldVersion});
    }

    @Override
    public void upgradeFlowVersion(String flowCode, int newVersion, int oldVersion, String topUnit, UserInfo managerUser) {
        if (newVersion <= 0) newVersion = flowInfoDao.getLastVersion(flowCode);
        if (oldVersion > 0) {
            checkUpgradeFlowVersion(flowCode, newVersion, oldVersion);
            migrateNodes(flowCode, newVersion, oldVersion);
        } else {
            for (int version = newVersion - 1; version > 0; version--) checkUpgradeFlowVersion(flowCode, newVersion, version);
            for (int version = newVersion - 1; version > 0; version--) migrateNodes(flowCode, newVersion, version);
        }
        FlowInfo flowInfo = flowInfoDao.getFlowDefineWithReferencesById(flowCode, newVersion);
        OperationLog log = FlowOptUtils.createActionLog(topUnit, managerUser.getUserCode(), flowCode,
            "流程" + flowCode + "版本迁移，从版本" + oldVersion + "迁移到" + newVersion)
            .application(flowInfo.getApplicationId()).module("workflow").method("updateFlowVersion");
        OperationLogCenter.log(log);
    }
}
