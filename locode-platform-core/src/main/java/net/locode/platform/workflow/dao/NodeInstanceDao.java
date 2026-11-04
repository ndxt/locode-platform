package net.locode.platform.workflow.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.utils.ParamsDrivenSQL;
import com.centit.support.database.utils.QueryAndNamedParams;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInstance;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.stream.Stream;

@Repository("nodeInstanceDao")
public class NodeInstanceDao extends BaseDaoImpl<NodeInstance, String> {

    private static final Map<String, String> NODE_SORT_FIELDS = Map.ofEntries(
        Map.entry("nodeInstId", "b.NODE_INST_ID"),
        Map.entry("flowInstId", "b.FLOW_INST_ID"),
        Map.entry("flowCode", "a.FLOW_CODE"),
        Map.entry("flowOptName", "a.FLOW_OPT_NAME"),
        Map.entry("nodeCode", "c.NODE_CODE"),
        Map.entry("nodeName", "c.NODE_NAME"),
        Map.entry("createTime", "b.CREATE_TIME"),
        Map.entry("lastUpdateTime", "b.LAST_UPDATE_TIME"),
        Map.entry("nodeState", "b.NODE_STATE"),
        Map.entry("unitCode", "b.UNIT_CODE"),
        Map.entry("userCode", "b.USER_CODE"),
        Map.entry("applicationId", "a.APPLICATION_ID")
    );

    // 注意：topUnit 必须写成条件段 [ :topUnit| ...] —— ParamsDrivenSQL 只收集条件段参数，
    // 无条件段的命名参数不会被绑定（SQL 中残留 :topUnit 导致查询恒为空），全库 DAO 均按此惯例
    private static final String NODE_INSTANCE_FILTER_SQL =
        " where 1=1" +
        "[ :excludeArchived| and (a.ARCHIVED = '0' or a.ARCHIVED is null)]" +
        "[ :topUnit| and a.TOP_UNIT = :topUnit]" +
        "[ :flowInstId| and b.FLOW_INST_ID = :flowInstId]" +
        "[ :flowCode| and a.FLOW_CODE = :flowCode]" +
        "[ :flowOptId| and a.FLOW_OPT_ID = :flowOptId]" +
        "[ :(like)flowOptName| and a.FLOW_OPT_NAME like :flowOptName]" +
        "[ :(like)flowOptTag| and a.FLOW_OPT_TAG like :flowOptTag]" +
        "[ :flowState| and a.INST_STATE = :flowState]" +
        "[ :applicationId| and a.APPLICATION_ID = :applicationId]" +
        "[ :moduleId| and a.MODULE_ID = :moduleId]" +
        "[ :nodeInstId| and b.NODE_INST_ID = :nodeInstId]" +
        "[ :nodeId| and b.NODE_ID = :nodeId]" +
        "[ :nodeState| and b.NODE_STATE = :nodeState]" +
        "[ :nodeOptTag| and b.NODE_OPT_TAG = :nodeOptTag]" +
        "[ :stageCode| and b.STAGE_CODE = :stageCode]" +
        "[ :unitCode| and b.UNIT_CODE = :unitCode]" +
        "[ :userCode| and b.USER_CODE = :userCode]" +
        "[ :roleType| and b.ROLE_TYPE = :roleType]" +
        "[ :roleCode| and b.ROLE_CODE = :roleCode]" +
        "[ :taskAssigned| and b.TASK_ASSIGNED = :taskAssigned]" +
        "[ :timerStatus| and b.TIMER_STATUS = :timerStatus]" +
        "[ :stageArr| and c.STAGE_CODE in (:stageArr)]" +
        "[ :nodeModuleId| and c.MODULE_ID = :nodeModuleId]" +
        "[ :optApiId| and c.OPT_CODE = :optApiId]" +
        "[ :nodeCode| and c.NODE_CODE = :nodeCode]" +
        "[ :(like)nodeName| and c.NODE_NAME like :nodeName]" +
        "[ :nodeNames| and c.NODE_NAME in (:nodeNames)]" +
        "[ :(startWith)nodeCodeStart| and c.NODE_CODE like :nodeCodeStart]" +
        "[ :nodeCodes| and c.NODE_CODE in (:nodeCodes)]" +
        "[ :notNodeCode| and c.NODE_CODE <> :notNodeCode]" +
        "[ :notNodeCodes| and c.NODE_CODE not in (:notNodeCodes)]" +
        "[ :(DATETIME)beginTime| and b.CREATE_TIME >= :beginTime]" +
        "[ :(DATETIME)endTime| and b.CREATE_TIME <= :endTime]";


    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("(date)createTime", "createTime >= :createTime");
        filterField.put("(date)lastUpdateTime", "lastUpdateTime >= :createTime");
        filterField.put("applicationId", "flow_inst_id in (select a.flow_inst_id from f_flow_instance a " +
                " where a.APPLICATION_ID = :applicationId)" );
        filterField.put("topUnit", "flow_inst_id in (select a.flow_inst_id from f_flow_instance a " +
                " where a.top_unit = :topUnit)" );
        filterField.put("moduleId", "flow_inst_id in (select a.flow_inst_id from f_flow_instance a " +
                " where a.module_id = :moduleId)" );
        filterField.put("flowCode", "flow_inst_id in (select a.flow_inst_id from f_flow_instance a " +
                " where a.flow_code = :flowCode)" );
        filterField.put(CodeBook.SELF_ORDER_BY, "nodeInstId desc");
        return filterField;
    }

    @Transactional
    public void updateNodeTimerStatus(String nodeInstId, String state) {
        String sql = "update f_flow_node_instance set TIMER_STATUS = ? where node_Inst_Id = ?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{ state, nodeInstId});
    }

    @Transactional
    public void updateNodeInstParam(String nodeInstId, String nodeParam) {
        String sql = "update f_flow_node_instance set NODE_PARAM = ? where node_Inst_Id = ?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{ nodeParam, nodeInstId});
    }

    /**
     * 根据节点实例编号，更新当前节点运行状态，
     *
     * @param nodeInstId 节点实例编号
     * @param state      状态代码
     */
    @Transactional
    public void updateNodeInstState(String nodeInstId, String state) {
        String sql = "update f_flow_node_instance set node_State = ? where node_Inst_Id = ?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{ state, nodeInstId});
    }

    @Transactional
    public List<NodeInstance> listNodeInstByState(String flowInstId, String nodeState) {
        return this.listObjectsByFilter("where node_State= ? and flow_Inst_Id= ?",
                new Object[]{nodeState, flowInstId});
    }

    @Transactional
    public List<NodeInstance> listNodeInstByFlowInst(String flowInstId) {
        return this.listObjectsByFilter("where flow_Inst_Id= ?",
                new Object[]{flowInstId});
    }

    /**
     * 按实例查节点实例并关联节点定义字段（单条 join SQL，一次查询完成，避免循环查 node_info）：
     * 投影 b.*（NodeInstance 全列）+ 节点定义的 NODE_NAME 与 PageBinding 出参所需字段
     * （DEF_OPT_CODE/DEF_OPT_PARAM/DEF_APPLICATION_ID/DEF_MODULE_ID/DEF_FLOW_CODE，加 DEF_ 前缀
     * 避免与节点实例列名冲突）。
     *
     * @param flowInstId 流程实例 ID
     * @param updateTimeAfter 非空时只返回 LAST_UPDATE_TIME >= 该时刻的节点（最近变动查询）；空查全部
     * @return 每行 = 节点实例 JSON（NodeInstance 列）+ NODE_NAME + 定义字段平铺
     */
    public com.alibaba.fastjson2.JSONArray listNodeInstWithNodeInfo(String flowInstId, java.util.Date updateTimeAfter) {
        String sql = "select b.*, a.FLOW_OPT_ID, c.NODE_NAME as NODE_NAME, c.OPT_CODE as DEF_OPT_CODE," +
                " c.OPT_PARAM as DEF_OPT_PARAM, c.APPLICATION_ID as DEF_APPLICATION_ID," +
                " c.MODULE_ID as DEF_MODULE_ID, c.FLOW_CODE as DEF_FLOW_CODE" +
                " from f_flow_node_instance b join f_flow_node_info c on b.NODE_ID = c.NODE_ID" +
                " join f_flow_instance a on a.FLOW_INST_ID = b.FLOW_INST_ID" +
                " where b.FLOW_INST_ID = ?";
        java.util.List<Object> params = new java.util.ArrayList<>();
        params.add(flowInstId);
        if (updateTimeAfter != null) {
            sql += " and b.LAST_UPDATE_TIME >= ?";
            params.add(updateTimeAfter);
        }
        sql += " order by b.CREATE_TIME";
        com.alibaba.fastjson2.JSONArray rows = DatabaseOptUtils.listObjectsBySqlAsJson(this, sql, params.toArray());
        return rows == null ? new com.alibaba.fastjson2.JSONArray() : rows;
    }

    //expireOptSign == 0未处理  1 已通知  ,2..6 已通知2..5次（暂时不启动重复通知） 6:不处理    7：已挂起  8 已终止 9 已完成
    @Transactional
    public List<NodeInstance> listExpireNodeInstance() {
        return this.listObjectsByFilter(" join f_flow_instance b on (a.FLOW_INST_ID=b.FLOW_INST_ID)" +
                        " where b.inst_State='N' and a.deadline_time < ? and a.node_State='N'" +
                        " and (a.TIMER_STATUS='T' or a.TIMER_STATUS='W') ",
                new Object[]{DatetimeOpt.currentUtilDate()}, "a");
    }

    @Transactional
    public List<NodeInstance> listNeedSubmitSyncNodeInstance() {
        return this.listObjectsByFilter(" join f_flow_instance b on (a.FLOW_INST_ID=b.FLOW_INST_ID)" +
                        " where b.inst_State='N' and a.deadline_time < ? and a.node_State='T' and a.TIMER_STATUS='S'",
                new Object[]{DatetimeOpt.currentUtilDate()}, "a");
    }

    @Transactional
    public List<NodeInstance> listWarningNodeInstance() {
        return this.listObjectsByFilter(" join f_flow_instance b on (a.FLOW_INST_ID=b.FLOW_INST_ID)" +
                        " where b.inst_State='N' and a.warning_time < ? and a.node_State='N' and a.TIMER_STATUS='T'",
                new Object[]{DatetimeOpt.currentUtilDate()}, "a");
    }

    /**
     * 查询某人操作计时的节点
     *
     * @param userCode 用户代码
     * @return List<NodeInstance>
     */
    @Transactional
    public List<NodeInstance> listNodeInstByTimerStatus(String userCode, String timerStatus, PageDesc pageDesc) {
        return this.listObjectsByFilterAsJson(" where last_updator = ? and TIMER_STATUS = ? " +
                        "order by last_Update_Time ",
                new Object[]{userCode, timerStatus}, pageDesc).toJavaList(NodeInstance.class);
    }


    @Transactional
    public List<NodeInstance> listActiveTimerNodeByFlow(String flowInstId) {
        return this.listObjectsByFilter(" where node_state in ('N','W','S') and flow_Inst_Id = ? " +
                        "and TIMER_STATUS in ('T','W') ",
                new Object[]{flowInstId});
    }

    @Transactional
    public List<NodeInstance> listActiveTimerNodeByFlowStage(String flowInstId, String flowStageCode) {
        return this.listObjectsByFilter(" where flow_Inst_Id = ? and STAGE_CODE = ? and node_state in ('N','W','S')",
                new Object[]{flowInstId, flowStageCode});
    }

    @Transactional
    public int countActiveTimerNodeByFlowStage(String flowInstId, String flowStageCode) {
        Object obj = DatabaseOptUtils.getScalarObjectQuery(this,
                "select count(*) as activeNodes from f_flow_node_instance where flow_Inst_Id = ? and STAGE_CODE = ? " +
                        "and node_state in ('N','W','S')",
                new Object[]{flowInstId, flowStageCode});
        return NumberBaseOpt.castObjectToInteger(obj,0);
    }

    /**
     * 获取流程实例的节点信息（流程中所有的业务节点 和 节点实例）
     * @return JSONArray
     */
    @Transactional
    public JSONArray viewFlowNodes(String flowInstId, String  flowCode, long version) {
        String sql = "select n.NODE_ID, n.NODE_CODE, n.NODE_NAME, n.NODE_DESC, t.NODE_OPT_TAG, t.NODE_OPT_DESC, " +
                " t.NODE_INST_ID, t.NODE_STATE, t.CREATE_TIME, t.LAST_UPDATE_TIME, t.last_updator " +
                " from F_FLOW_NODE_INFO n " +
                " left join (select * from f_flow_node_instance where FLOW_INST_ID = ? ) t " +
                " on n.NODE_ID = t.NODE_ID  " +
                " where n.NODE_TYPE = 'C' and n.FLOW_CODE = ? and n.FLOW_VERSION = ?" +
                " order by  t.last_update_time asc ,NODE_STATE desc";

        return DatabaseOptUtils.listObjectsBySqlAsJson(this, sql,
                new Object[] {flowInstId, flowCode, version});
    }


    @Transactional
    public JSONArray viewFlowNodeState(String flowInstId, String  flowCode, long version, Map<String, Object> searchColumn) {
        String sql = "select n.NODE_ID, n.NODE_CODE, n.NODE_NAME, n.NODE_DESC, " +
                " t.NODE_SUMS, t.NODE_STATE, t.CREATE_TIME, t.LAST_UPDATE_TIME, t.last_updator " +
                " from F_FLOW_NODE_INFO n " +
                " left join (" +
                        " select NODE_ID, count(*) as NODE_SUMS, min(CREATE_TIME) as CREATE_TIME," +
                        " max(last_updator) as last_updator, max(LAST_UPDATE_TIME) as LAST_UPDATE_TIME, max(NODE_STATE) as NODE_STATE " +
                        " from f_flow_node_instance where FLOW_INST_ID = :flowInstId " +
                        " group by NODE_ID) t " +
                " on n.NODE_ID = t.NODE_ID  " +
                " where n.NODE_TYPE = 'C' and n.FLOW_CODE = :flowCode and n.FLOW_VERSION = :version " +
                "[ :(startWith)nodeCodeStart | and c.NODE_CODE like :nodeCodeStart]" +
                "[ :stageArr | and n.STAGE_CODE in (:stageArr) ]" +
                "[ :moduleId| and n.MODULE_ID = :moduleId]" +
                "[ :optApiId| and n.OPT_CODE = :optApiId]" +
                "[ :stageCode| and n.STAGE_CODE = :stageCode]" +
                " order by n.NODE_CODE";
        QueryAndNamedParams qap = ParamsDrivenSQL.translateQuery(sql, searchColumn);
        qap.getParams().put("flowInstId", flowInstId);
        qap.getParams().put("flowCode", flowCode);
        qap.getParams().put("version", version);

        return DatabaseOptUtils.listObjectsByNamedSqlAsJson(this, qap.getQuery(), qap.getParams());
    }

    @Transactional
    public JSONArray viewFlowNodes(String  flowCode, long version, Map<String, Object> searchColumn) {
        String sql = "select n.NODE_ID, n.NODE_CODE, n.NODE_NAME, n.NODE_DESC "+
                " from F_FLOW_NODE_INFO n "+
                " where n.NODE_TYPE = 'C' and n.FLOW_CODE = :flowCode and n.FLOW_VERSION = :version" +
                "[ :(startWith)nodeCodeStart | and c.NODE_CODE like :nodeCodeStart]" +
                "[ :stageArr | and n.STAGE_CODE in (:stageArr) ]" +
                "[ :moduleId| and n.MODULE_ID = :moduleId]" +
                "[ :optApiId| and n.OPT_CODE = :optApiId]" +
                "[ :stageCode| and n.STAGE_CODE = :stageCode]" +
                " order by n.NODE_CODE";
        QueryAndNamedParams qap = ParamsDrivenSQL.translateQuery(sql, searchColumn);
        qap.getParams().put("flowCode", flowCode);
        qap.getParams().put("version", version);
        return DatabaseOptUtils.listObjectsByNamedSqlAsJson(this, qap.getQuery(), qap.getParams());
    }

    /**
     * 按流程实例批量联动节点状态：将指定源状态集合内的节点统一改为目标状态。
     *
     * <p>源状态集合由 {@code WorkflowStateTransitionPolicy.nodeCascadeSources} 派生，
     * 不再硬编码 {@code NODE_STATE='N'}，使 {@code updateFlowState} 与受控入口
     * （stop/suspend/activate）的节点联动规则一致。</p>
     *
     * @param wfFlowInst    流程实例（提供 flowInstId、目标 instState、更新时间与操作人）
     * @param sourceStates  需要联动的节点源状态集合（如终止时为 N/P/S）
     * @return 实际更新的节点行数
     */
    @Transactional
    public int updateNodeStateById(FlowInstance wfFlowInst, Set<String> sourceStates) {
        if (sourceStates == null || sourceStates.isEmpty()) {
            return 0;
        }
        StringBuilder placeholders = new StringBuilder();
        Object[] params = new Object[3 + sourceStates.size() + 1];
        params[0] = wfFlowInst.getInstState();
        params[1] = wfFlowInst.getLastUpdateTime();
        params[2] = wfFlowInst.getLastUpdator();
        int idx = 3;
        for (String state : sourceStates) {
            if (placeholders.length() > 0) {
                placeholders.append(",");
            }
            placeholders.append("?");
            params[idx++] = state;
        }
        params[idx] = wfFlowInst.getFlowInstId();
        String sql = "update f_flow_node_instance set NODE_STATE=?, LAST_UPDATE_TIME=?,last_updator=? " +
                "where NODE_STATE in (" + placeholders + ") and FLOW_INST_ID=?";
        return DatabaseOptUtils.doExecuteSql(this, sql, params);
    }

   /* public void saveModuleIdeaForAutoSubmit(Map<String,Object> paraMap){
        String sql="insert into opt_idea_info (PROC_ID, NODE_INST_ID, FLOW_INST_ID, UNIT_CODE, UNIT_NAME, USER_CODE,USER_NAME,TRANS_DATE,IDEA_CODE,TRANS_IDEA,FLOW_PHASE,NODE_CODE) values (?, ?, ?, ?, ?, ?,?, ?, ?, ?, ?, ?)";
        DatabaseOptUtils.doExecuteSql(this, sql,new Object[]{paraMap.get("procId"),paraMap.get("nodeInstId"),paraMap.get("flowInstId"),paraMap.get("unitCode"),paraMap.get("unitName"),paraMap.get("userCode"),paraMap.get("userName"),
            paraMap.get("transDate"),paraMap.get("ideaCode"),paraMap.get("transIdea"),paraMap.get("flowPhase"),paraMap.get("nodeCode"),});
    }*/

    private static final String QUERY_NODE_INSTANCE =
        "select b.FLOW_INST_ID, a.FLOW_CODE, a.FLOW_VERSION, a.FLOW_OPT_NAME, a.FLOW_OPT_ID, " +
            "a.FLOW_OPT_TAG, a.APPLICATION_ID, a.MODULE_ID, a.INST_STATE as FLOW_STATE, " +
            "a.UNIT_CODE as FLOW_UNIT_CODE, a.USER_CODE as CREATOR_CODE, " +
            "b.NODE_INST_ID, b.UNIT_CODE, b.USER_CODE, b.ROLE_TYPE, b.ROLE_CODE, b.TASK_ASSIGNED, " +
            "c.NODE_CODE, c.NODE_NAME, c.NODE_TYPE, b.NODE_STATE, b.NODE_ID, " +
            "c.OPT_TYPE as NODE_OPT_TYPE, c.OPT_PARAM, b.CREATE_TIME, b.deadline_time, " +
            "c.OPT_CODE as OPT_API_ID, c.EXPIRE_OPT, b.STAGE_CODE, b.GRANTOR, b.last_updator, " +
            "b.LAST_UPDATE_TIME, b.TIMER_STATUS, c.MODULE_ID as NODE_MODULE_ID, " +
            "b.PREV_NODE_INST_ID, b.pause_time, b.warning_time, c.Time_Limit as promise_Time, " +
            "b.RUN_TOKEN, b.NODE_PARAM, b.NODE_OPT_TAG, b.NODE_OPT_DESC " +
            "from f_flow_node_instance b " +
            "join f_flow_instance a on (b.FLOW_INST_ID = a.FLOW_INST_ID) " +
            "join F_FLOW_NODE_INFO c on (b.NODE_ID = c.NODE_ID)" + NODE_INSTANCE_FILTER_SQL;

    @Transactional
    public JSONArray listNodeInstances(Map<String, Object> searchColumn, PageDesc pageDesc) {
        String sql = QUERY_NODE_INSTANCE + " order by " + buildNodeSortSql(searchColumn);
        return DatabaseOptUtils.listObjectsByParamsDriverSqlAsJson(this, sql, searchColumn, pageDesc);
    }

    /**
     * 按照指定维度统计流程节点实例数量。
     *
     * @param filterMap 查询过滤条件，必须包含 topUnit
     * @param groupBy 分组字段
     * @return 流程节点统计结果
     */
    @Transactional
    public JSONArray statNodeInstances(Map<String, Object> filterMap, List<String> groupBy) {
        DBType dbType = DatabaseOptUtils.doGetDBType(this);
        List<String> selectFields = new ArrayList<>();
        List<String> groupFields = new ArrayList<>();
        if (groupBy != null) {
            for (String field : groupBy) {
                String expression = resolveStatsGroupExpression(field, dbType);
                selectFields.add(expression + " as " + FlowInstanceDao.resolveStatsGroupAlias(field));
                groupFields.add(expression);
            }
        }

        StringBuilder sql = new StringBuilder("select ");
        if (!selectFields.isEmpty()) {
            sql.append(String.join(", ", selectFields)).append(", ");
        }
        sql.append("count(1) as total from f_flow_node_instance b ")
            .append("join f_flow_instance a on (b.FLOW_INST_ID = a.FLOW_INST_ID) ")
            .append("join F_FLOW_NODE_INFO c on (b.NODE_ID = c.NODE_ID)")
            .append(NODE_INSTANCE_FILTER_SQL);
        if (!groupFields.isEmpty()) {
            String groupSql = String.join(", ", groupFields);
            sql.append(" group by ").append(groupSql).append(" order by ").append(groupSql);
        }

        QueryAndNamedParams qap = ParamsDrivenSQL.translateQuery(sql.toString(), filterMap);
        return DatabaseOptUtils.listObjectsByNamedSqlAsJson(this, qap.getQuery(), qap.getParams());
    }

    private String buildNodeSortSql(Map<String, Object> filterMap) {
        String sortField = StringBaseOpt.objectToString(
            filterMap.get(GeneralJsonObjectDao.TABLE_SORT_FIELD));
        if (sortField == null) {
            sortField = "createTime";
        }
        String sortExpression = NODE_SORT_FIELDS.getOrDefault(sortField, "b.CREATE_TIME");
        String sortOrder = StringBaseOpt.objectToString(
            filterMap.get(GeneralJsonObjectDao.TABLE_SORT_ORDER));
        return sortExpression + ("asc".equalsIgnoreCase(sortOrder) ? " asc" : " desc");
    }

    private String resolveStatsGroupExpression(String field, DBType dbType) {
        return switch (field) {
            case "flowCode" -> "a.FLOW_CODE";
            case "flowOptTag" -> "a.FLOW_OPT_TAG";
            case "applicationId" -> "a.APPLICATION_ID";
            case "moduleId" -> "a.MODULE_ID";
            case "unitCode" -> "b.UNIT_CODE";
            case "state" -> "b.NODE_STATE";
            case "nodeCode" -> "c.NODE_CODE";
            case "nodeName" -> "c.NODE_NAME";
            case "createYear", "createMonth", "createDay" ->
                FlowInstanceDao.buildDateGroupExpression("b.CREATE_TIME", field, dbType);
            default -> throw new IllegalArgumentException("Unsupported node stats group field: " + field);
        };
    }

    /**
     * 条件关闭节点（R-B 并发收口）：仅当节点当前状态在 expectStates 中才置为目标状态并返回 1，
     * 否则返回 0（不更新）——用于 closeNodeInstanceInside 的 W 态分支防重
     * （两个汇聚并发关闭同一 W 节点时，仅一个事务命中并触发子流程结束副作用）。
     */
    @Transactional
    public int closeNodeInstIfStateIn(NodeInstance nodeInst, Set<String> expectStates,
                                      String targetState, Date updateTime, String updator) {
        if (expectStates == null || expectStates.isEmpty()) {
            return 0;
        }
        StringBuilder placeholders = new StringBuilder();
        for (String state : expectStates) {
            if (placeholders.length() > 0) {
                placeholders.append(",");
            }
            placeholders.append("?");
        }
        return DatabaseOptUtils.doExecuteSql(this,
                "UPDATE f_flow_node_instance SET NODE_STATE = ?, LAST_UPDATE_TIME = ?, last_updator = ? " +
                        "WHERE NODE_INST_ID = ? AND NODE_STATE IN (" + placeholders + ")",
                Stream.concat(
                        Stream.of(targetState, updateTime, updator, nodeInst.getNodeInstId()),
                        expectStates.stream()).toArray());
    }

    @Transactional
    public int updateNodeInstWithStateCheck(NodeInstance nodeInst) {
        return DatabaseOptUtils.doExecuteSql(this,
                "UPDATE f_flow_node_instance SET NODE_STATE = ?, RUN_TOKEN = ?, "
                        + "UNIT_CODE = ?, USER_CODE = ?, LAST_UPDATOR = ?, LAST_UPDATE_TIME = ?, "
                        + "NODE_OPT_TAG = ?, NODE_OPT_DESC = ?, TASK_ASSIGNED = ?, "
                        + "STAGE_CODE = ?, ROLE_TYPE = ?, ROLE_CODE = ?, NODE_PARAM = ?, "
                        + "TRANS_PATH = ?, TIMER_STATUS = ?, WARNING_TIME = ?, DEADLINE_TIME = ?, PAUSE_TIME = ? "
                        + "WHERE NODE_INST_ID = ? AND NODE_STATE IN ('N','W','T')",
                new Object[]{
                        nodeInst.getNodeState(), nodeInst.getRunToken(),
                        nodeInst.getUnitCode(), nodeInst.getUserCode(),
                        nodeInst.getLastUpdator(), nodeInst.getLastUpdateTime(),
                        nodeInst.getNodeOptTag(), nodeInst.getNodeOptDesc(),
                        nodeInst.getTaskAssigned(),
                        nodeInst.getStageCode(), nodeInst.getRoleType(), nodeInst.getRoleCode(),
                        nodeInst.getNodeParam(),
                        nodeInst.getTransPath(), nodeInst.getTimerStatus(),
                        nodeInst.getWarningTime(), nodeInst.getDeadlineTime(), nodeInst.getPauseTime(),
                        nodeInst.getNodeInstId()
                });
    }

    /**
     * 单节点状态当前读：FOR UPDATE 读取节点最新已落库状态，用于并发冲突
     * （状态条件更新 0 行）报错时呈现库里真实状态——普通读可能命中事务快照，
     * 而提交链路内存中的实例已被置为完成态，同样不能反映真实状态。
     *
     * @param nodeInstId 节点实例 ID
     * @return 最新节点状态；节点行不存在（如已被并发删除）返回 null
     */
    @Transactional
    public String getNodeStateForUpdate(String nodeInstId) {
        Object state = DatabaseOptUtils.getScalarObjectQuery(this,
                "select NODE_STATE from f_flow_node_instance where NODE_INST_ID = ? for update",
                new Object[]{nodeInstId});
        return state == null ? null : state.toString();
    }

    /**
     * 含审批流程获流程锁后当前读全部节点。普通并行节点也影响原生汇聚，不能只刷新审批组。
     * 调用方统一先取流程锁再写节点，获锁后者据此补齐等待期间创建/完成的节点。
     */
    @Transactional
    public List<NodeInstance> listFlowNodeInstsForUpdate(String flowInstId) {
        JSONArray rows = DatabaseOptUtils.listObjectsBySqlAsJson(this,
                "SELECT * FROM f_flow_node_instance WHERE FLOW_INST_ID = ? FOR UPDATE",
                new Object[]{flowInstId});
        List<NodeInstance> list = new ArrayList<>(rows == null ? 0 : rows.size());
        if (rows != null) {
            for (int i = 0; i < rows.size(); i++) {
                list.add(rows.getObject(i, NodeInstance.class));
            }
        }
        return list;
    }

    /** 按主键当前读，用于流程锁获锁后重新校验本次待办状态和办理人。 */
    @Transactional
    public NodeInstance getNodeInstanceForUpdate(String nodeInstId) {
        JSONArray rows = DatabaseOptUtils.listObjectsBySqlAsJson(this,
                "SELECT * FROM f_flow_node_instance WHERE NODE_INST_ID = ? FOR UPDATE",
                new Object[]{nodeInstId});
        return rows == null || rows.isEmpty() ? null : rows.getObject(0, NodeInstance.class);
    }

}
