package net.locode.platform.workflow.dao;

import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.workflow.po.FlowWarning;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.ArrayList;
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

}
