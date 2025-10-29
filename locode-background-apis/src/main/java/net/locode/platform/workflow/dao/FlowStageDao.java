package net.locode.platform.workflow.dao;

import com.alibaba.fastjson.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import net.locode.platform.workflow.po.FlowStage;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Repository
public class FlowStageDao extends BaseDaoImpl<FlowStage, JSONObject> {
    //public static final Logger logger = LoggerFactory.getLogger(WfStageInstanceDao.class);

    @Transactional
    public List<FlowStage> listStageInstByFlowInstId(String flowInstId) {
        return this.listObjectsByFilter("where flow_Inst_Id=?",new Object[]{flowInstId});
    }
    @Transactional
    public FlowStage getFlowStageById(String flowInstId, String stageId) {
        return this.getObjectById(CollectionsOpt.createHashMap("flowInstId",flowInstId,
                "stageId", stageId));
    }

    @Transactional
    public FlowStage getStageInstanceByCode(String flowInstId, String stageCode) {
        List<FlowStage> stageInstances = listObjectsByFilter(
                "where flow_Inst_Id=? and stage_code=?", new Object[]{flowInstId, stageCode});
        if (null != stageInstances && !stageInstances.isEmpty()) {
            return stageInstances.get(0);
        }
        return null;
    }

    @Transactional
    public List<FlowStage> listExpireStageInstance() {
        return this.listObjectsByFilter(" join F_FLOW_INSTANCE b on (a.FLOW_INST_ID=b.FLOW_INST_ID)" +
                " where b.inst_State='N' and a.deadline_time < ? and (a.TIMER_STATUS='T' or a.TIMER_STATUS='W') ",
            new Object[]{DatetimeOpt.currentUtilDate()}, "a");
    }

    @Transactional
    public List<FlowStage> listWarningStageInstance() {
        return this.listObjectsByFilter(" join WF_FLOW_INSTANCE b on (a.FLOW_INST_ID=b.FLOW_INST_ID)" +
                " where b.inst_State='N' and a.warning_time < ? and a.TIMER_STATUS='T'",
            new Object[]{DatetimeOpt.currentUtilDate()}, "a");
    }

    @Transactional
    public void updtStageTimerStatus(String flowInstId, String stageId, String state) {
        String sql = "update WF_STAGE_INSTANCE set TIMER_STATUS = ? where FLOW_INST_ID = ? and STAGE_ID = ?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{ state, flowInstId, stageId});
    }
}
