package net.locode.platform.workflow.dao;

import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.po.FlowWarning;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository
public class FlowWarningDao extends BaseDaoImpl<FlowWarning, String> {

    //public static final Logger logger = LoggerFactory.getLogger(WfRuntimeWarningDao.class);

    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("warningMsg", CodeBook.LIKE_HQL_ID);
        filterField.put("sendUsers", CodeBook.LIKE_HQL_ID);
        return filterField;
    }

    @Transactional
    public List<FlowWarning> listFlowWarningByInst(String flowInstId, PageDesc pageDesc) {
        return this.listObjectsByFilterAsJson("where flow_Inst_Id = ?",
            new Object[]{flowInstId}, pageDesc).toJavaList(FlowWarning.class);
    }

    @Transactional
    public List<FlowWarning> listFlowWarning(String flowInstId, String nodeInstId, PageDesc pageDesc) {
        return this.listObjectsByFilterAsJson("where flow_Inst_Id = ? and node_Inst_Id = ?",
            new Object[]{flowInstId, nodeInstId}, pageDesc).toJavaList(FlowWarning.class);
    }

    @Transactional
    public List<FlowWarning> listFlowWarning(String flowInstId, String nodeInstId,String warningType,String objType, PageDesc pageDesc) {
        return this.listObjectsByFilterAsJson("where flow_Inst_Id = ? and node_Inst_Id = ? and OBJ_TYPE = ? and warning_type = ?",
            new Object[]{flowInstId, nodeInstId, objType, warningType}, pageDesc).toJavaList(FlowWarning.class);
    }

    @Transactional
    public List<FlowWarning> listFlowWarning(String flowInstId, String warningType,String objType, PageDesc pageDesc) {
        return this.listObjectsByFilterAsJson("where flow_Inst_Id = ? and (node_Inst_Id = '0' or node_Inst_Id IS NULL)" +
                " and OBJ_TYPE = ? and warning_type = ?",
            new Object[]{flowInstId, objType, warningType}, pageDesc).toJavaList(FlowWarning.class);
    }

    @Transactional
    public List<FlowWarning> listFlowWarningByNodeInst(String nodeInstId, PageDesc pageDesc) {
        return this.listObjectsByFilterAsJson("where node_Inst_Id = ?",
            new Object[]{nodeInstId}, pageDesc).toJavaList(FlowWarning.class);
    }


    public List<FlowWarning> listFlowWarningByWarningCode(String warningCode, PageDesc pageDesc) {
        return this.listObjectsByFilterAsJson("where WARNING_ID = ?",
            new Object[]{warningCode}, pageDesc).toJavaList(FlowWarning.class);
    }

    /**
     * 统计超时动作重试记录数（R-C 零 DDL 方案：重试计数以 f_flow_runtime_warning
     * 的 warningType='R' 追加记录为准，节点级用 nodeInstId 过滤，流程/阶段级传 null）。
     */
    public int countRetryWarnings(String flowInstId, String nodeInstId) {
        Map<String, Object> filter = new java.util.HashMap<>();
        filter.put("flowInstId", flowInstId);
        if (nodeInstId != null) {
            filter.put("nodeInstId", nodeInstId);
        }
        filter.put("warningType", FlowWarning.WARNING_TYPE_RETRY);
        List<FlowWarning> rows = listObjectsByProperties(filter, PageDesc.createNotPaging());
        return rows == null ? 0 : rows.size();
    }

    /**
     * 死信清单（R-C）：超时动作重试超限的 warningType='D' 记录（按租户）。
     */
    public List<FlowWarning> listDeadLetterWarnings(String topUnit, PageDesc pageDesc) {
        return new ArrayList<>(listObjectsByProperties(
            com.centit.support.algorithm.CollectionsOpt.createHashMap("topUnit", topUnit, "warningType", FlowWarning.WARNING_TYPE_DEAD_LETTER),
            pageDesc));
    }

    public List<FlowWarning> listNeedNotifyWarning() {
        return this.listObjectsByFilter("where SEND_STATE = '0'", new Object[]{});
    }

    /**
     * 当日（含此刻）指定节点/类型的预警记录数（A5-2 催办按日限次数据源：
     * FlowWarning 同步落库，无操作日志异步批量写的时序窗口。催办与超时预警
     * 同为 "W"，按日限次对两者合计计数）。
     */
    public int countTodayWarnings(String nodeInstId, String warningType) {
        java.util.Calendar todayStart = java.util.Calendar.getInstance();
        todayStart.set(java.util.Calendar.HOUR_OF_DAY, 0);
        todayStart.set(java.util.Calendar.MINUTE, 0);
        todayStart.set(java.util.Calendar.SECOND, 0);
        todayStart.set(java.util.Calendar.MILLISECOND, 0);
        List<FlowWarning> rows = listObjectsByProperties(
            com.centit.support.algorithm.CollectionsOpt.createHashMap(
                "nodeInstId", nodeInstId, "warningType", warningType),
            com.centit.support.database.utils.PageDesc.createNotPaging());
        if (rows == null) {
            return 0;
        }
        int count = 0;
        for (FlowWarning row : rows) {
            if (row.getWarningTime() != null && !row.getWarningTime().before(todayStart.getTime())) {
                count += 1;
            }
        }
        return count;
    }

}
