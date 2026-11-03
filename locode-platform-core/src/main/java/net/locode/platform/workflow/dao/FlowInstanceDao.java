package net.locode.platform.workflow.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.core.dao.CodeBook;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.utils.ParamsDrivenSQL;
import com.centit.support.database.utils.QueryAndNamedParams;
import net.locode.platform.workflow.po.FlowInstance;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository("flowInstanceDao")
public class FlowInstanceDao extends BaseDaoImpl<FlowInstance, String> {

    // 注意：topUnit 必须写成条件段 [ :topUnit| ...] —— ParamsDrivenSQL 只收集条件段参数，
    // 无条件段的命名参数不会被绑定（SQL 中残留 :topUnit 导致查询恒为空），全库 DAO 均按此惯例
    private static final String FLOW_STATS_FILTER_SQL =
        " from f_flow_instance a where 1=1" +
        "[ :excludeArchived| and (a.ARCHIVED = '0' or a.ARCHIVED is null)]" +
        "[ :topUnit| and a.TOP_UNIT = :topUnit]" +
        "[ :flowInstId| and a.FLOW_INST_ID = :flowInstId]" +
        "[ :flowCode| and a.FLOW_CODE = :flowCode]" +
        "[ :flowOptId| and a.FLOW_OPT_ID = :flowOptId]" +
        "[ :(like)flowOptName| and a.FLOW_OPT_NAME like :flowOptName]" +
        "[ :(like)flowOptTag| and a.FLOW_OPT_TAG like :flowOptTag]" +
        "[ :instState| and a.INST_STATE = :instState]" +
        "[ :applicationId| and a.APPLICATION_ID = :applicationId]" +
        "[ :moduleId| and a.MODULE_ID = :moduleId]" +
        "[ :unitCode| and a.UNIT_CODE = :unitCode]" +
        "[ :userCode| and a.USER_CODE = :userCode]" +
        "[ :isSubInst| and a.IS_SUB_INST = :isSubInst]" +
        "[ :timerStatus| and a.TIMER_STATUS = :timerStatus]" +
        "[ :(DATETIME)beginTime| and a.CREATE_TIME >= :beginTime]" +
        "[ :(DATETIME)endTime| and a.CREATE_TIME <= :endTime]";

    public Map<String, String> getFilterField() {
        // 统一使用数据库列名（与其他 DAO 一致）；key 为对外参数名，保持不变。
        // CodeBook.LIKE_HQL_ID / SELF_ORDER_BY 是框架标记，由框架按 key 生成条件/排序。
        Map<String, String> filterField = new HashMap<>();
        filterField.put("flowInstIds", "FLOW_INST_ID in (:flowInstIds)");
        // R-D2 归档口径：service 默认放 excludeArchived 键（值为 TRUE），条件非空即过滤
        filterField.put("excludeArchived", "(ARCHIVED = '0' or ARCHIVED is null)");
        filterField.put("(date)createTimeBeg", "CREATE_TIME >= :createTimeBeg");
        filterField.put("(date)createTimeEnd", "CREATE_TIME <= :createTimeEnd");
        filterField.put("(date)lastUpdateTime", "LAST_UPDATE_TIME = :lastUpdateTime");
        filterField.put("flowOptName", CodeBook.LIKE_HQL_ID);
        filterField.put("flowOptTag", CodeBook.LIKE_HQL_ID);
        filterField.put("(long)nodeId",
                "FLOW_INST_ID in (select b.FLOW_INST_ID from f_flow_node_instance b"
                        + " where b.NODE_STATE = 'N' and b.NODE_ID = :nodeId)");
        filterField.put("optApiId", "FLOW_INST_ID in "
                + "(select a.FLOW_INST_ID from f_flow_node_instance a"
                + " join f_flow_node_info b on (a.NODE_ID = b.NODE_ID)"
                + " where a.NODE_STATE = 'N' and b.OPT_CODE = :optApiId)");

        filterField.put(CodeBook.SELF_ORDER_BY, "CREATE_TIME desc, FLOW_INST_ID desc");
        return filterField;
    }

    @Transactional
    public List<FlowInstance> listExpireFlowInstance() {
        return this.listObjectsByFilter(" where deadline_time < ? and inst_State='N'" +
                        " and (TIMER_STATUS='T' or TIMER_STATUS='W') ",
                new Object[]{DatetimeOpt.currentUtilDate()});
    }

    @Transactional
    public List<FlowInstance> listWarningFLowInstance() {
        return this.listObjectsByFilter(" where warning_time < ? and inst_State='N' and TIMER_STATUS='T'",
                new Object[]{DatetimeOpt.currentUtilDate()});
    }

    @Transactional
    public void updtFlowTimerStatus(String flowInstId, String state) {
        String sql = "update f_flow_instance set TIMER_STATUS = ? where FLOW_INST_ID = ?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{ state, flowInstId});
    }

    /**
     * 查询某人操作定时任务的流程
     * @param userCode
     * @param timerStatus
     * @return
     */
    @Transactional
    public List<FlowInstance> listFlowInstByTimerStatus(String userCode, String timerStatus, PageDesc pageDesc){
        return super.listObjectsByFilterAsJson(
                " where last_updator = ? and TIMER_STATUS =? order by last_Update_Time ",
                new Object[]{userCode,timerStatus},pageDesc).toJavaList(FlowInstance.class);
    }

    /**
     * 检查节点是否有其他没有提交的子流程
     * @param nodeInstId 父流程 ID
     * @param curSubFlowId 子流程ID
     * @return 数量
     */
    @Transactional
    public long calcOtherSubflowSum(String nodeInstId,String curSubFlowId){
        String baseSql = "select count(1) as otherFlows from f_flow_instance  "
                + "where INST_STATE='N' and IS_SUB_INST='Y' "
                + " and PRE_NODE_INST_ID = ? and FLOW_INST_ID <> ?";//大小于
        Object obj = DatabaseOptUtils.getScalarObjectQuery(this, baseSql, new Object[]{nodeInstId, curSubFlowId});
        return NumberBaseOpt.castObjectToLong(obj, 0L);
    }

    @Transactional
    public void updateFlowInstModuleInfo(String flowInstId, String flowOptName,String flowOptTag){
        String sql="update f_flow_instance set FLOW_OPT_NAME=?, FLOW_OPT_TAG=? where FLOW_INST_ID=?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{flowOptName,flowOptTag,flowInstId});
    }

    @Transactional
    public void updateFlowInstOptName(String flowInstId, String flowOptName){
        String sql="update f_flow_instance set FLOW_OPT_NAME=? where FLOW_INST_ID=?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{flowOptName,flowInstId});
    }

    @Transactional
    public void updateFlowInstModuleInfoAndUser(String flowInstId, String flowOptName,String flowOptTag,String userCode,String unitCode){
        String sql="update f_flow_instance set FLOW_OPT_NAME=?, FLOW_OPT_TAG=?, user_code=?, unit_code=? where FLOW_INST_ID=?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{flowOptName,flowOptTag,userCode,unitCode,flowInstId});
    }

    public List<FlowInstance> listAllFlowInstByOptTag(String flowOptTag) {
        return this.listObjectsByFilter("where FLOW_OPT_TAG=? ",
                new Object[]{flowOptTag});
    }

    /**
     * 批量标记终态实例为已归档（R-D2）。
     *
     * @param flowInstIds 本批实例 ID（选批守卫由服务层保证）
     * @return 实际标记行数
     */
    @Transactional
    public int markArchived(List<String> flowInstIds) {
        if (flowInstIds == null || flowInstIds.isEmpty()) {
            return 0;
        }
        StringBuilder placeholders = new StringBuilder();
        List<Object> params = new ArrayList<>();
        for (String id : flowInstIds) {
            if (placeholders.length() > 0) {
                placeholders.append(",");
            }
            placeholders.append("?");
            params.add(id);
        }
        return DatabaseOptUtils.doExecuteSql(this,
                "update f_flow_instance set ARCHIVED = '1' where FLOW_INST_ID in (" + placeholders + ")",
                params.toArray());
    }

    /**
     * 选取可归档的终态实例（R-D2 选批）：终态（C/F）、保留期外（LAST_UPDATE_TIME 早于 before）、
     * 在档（ARCHIVED='0'），且无未终态子流程（父实例归档须子实例已终态，否则跳过本批）。
     *
     * @param before 最后更新时间早于该时刻
     * @param maxRows 单批上限
     * @return 实例 ID 列表
     */
    public List<String> listArchivableInstanceIds(java.util.Date before, int maxRows) {
        // 注意：not exists + limit 组合经 DatabaseOptUtils 的分页包装会失真，直接走 JdbcTemplate
        String sql = "select a.FLOW_INST_ID from f_flow_instance a" +
                " where a.INST_STATE in ('C','F') and (a.ARCHIVED = '0' or a.ARCHIVED is null)" +
                " and a.LAST_UPDATE_TIME < ?" +
                " and not exists (select 1 from f_flow_instance s" +
                " where s.PRE_INST_ID = a.FLOW_INST_ID and s.INST_STATE in ('N','P'))" +
                " order by a.LAST_UPDATE_TIME limit " + Math.max(1, maxRows);
        List<java.util.Map<String, Object>> rows = getJdbcTemplate().queryForList(sql, before);
        List<String> ids = new ArrayList<>();
        for (java.util.Map<String, Object> row : rows) {
            Object id = row.get("FLOW_INST_ID");
            if (id != null && !String.valueOf(id).isEmpty()) {
                ids.add(String.valueOf(id));
            }
        }
        return ids;
    }

    /**
     * 条件更新流程实例状态（R-B 并发收口）：仅当当前状态在 expectStates 中才置为目标状态，
     * 返回实际更新行数——用于 endFlowInstance 防并行分支同时判定流程终结导致双写结束节点。
     */
    @Transactional
    public int updateInstStateIfIn(String flowInstId, java.util.Set<String> expectStates,
                                   String targetState, String updator) {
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
        java.util.List<Object> params = new java.util.ArrayList<>();
        params.add(targetState);
        params.add(updator);
        params.add(flowInstId);
        params.addAll(expectStates);
        return DatabaseOptUtils.doExecuteSql(this,
                "update f_flow_instance set INST_STATE = ?, last_updator = ? " +
                        "where FLOW_INST_ID = ? and INST_STATE in (" + placeholders + ")",
                params.toArray());
    }

    public void updtFlowInstInfo(FlowInstance wfFlowInst) {
        String sql="update f_flow_instance set INST_STATE=?, " +
                "LAST_UPDATE_TIME=?, last_updator=? where FLOW_INST_ID=?";
        DatabaseOptUtils.doExecuteSql(this, sql, new Object[]{wfFlowInst.getInstState(),
                wfFlowInst.getLastUpdateTime(),wfFlowInst.getLastUpdator(),wfFlowInst.getFlowInstId()});
    }

    /**
     * 流程行排他锁（审批组并发收敛串行化，先到先得口径）：SELECT ... FOR UPDATE
     * 当前读，在流程行上排队——后到者获锁时先到者的组内提交已落库可见，
     * 判定基于最新状态而非请求进入时的内存快照。定义含 approve 的流程在任意节点
     * 提交前先取此锁，再写节点；不含审批规则的流程保持原来的并发行为。
     */
    @Transactional
    public String lockFlowInstanceForUpdate(String flowInstId) {
        Object state = DatabaseOptUtils.getScalarObjectQuery(this,
                "select INST_STATE from f_flow_instance where FLOW_INST_ID = ? for update",
                new Object[]{flowInstId});
        return state == null ? null : state.toString();
    }

    /**
     * 按照指定维度统计流程实例数量。
     *
     * @param filterMap 查询过滤条件，必须包含 topUnit
     * @param groupBy 分组字段
     * @return 流程实例统计结果
     */
    @Transactional
    public JSONArray statFlowInstances(Map<String, Object> filterMap, List<String> groupBy) {
        DBType dbType = DatabaseOptUtils.doGetDBType(this);
        List<String> selectFields = new ArrayList<>();
        List<String> groupFields = new ArrayList<>();
        if (groupBy != null) {
            for (String field : groupBy) {
                String expression = resolveStatsGroupExpression(field, dbType);
                selectFields.add(expression + " as " + resolveStatsGroupAlias(field));
                groupFields.add(expression);
            }
        }

        StringBuilder sql = new StringBuilder("select ");
        if (!selectFields.isEmpty()) {
            sql.append(String.join(", ", selectFields)).append(", ");
        }
        sql.append("count(1) as total").append(FLOW_STATS_FILTER_SQL);
        if (!groupFields.isEmpty()) {
            String groupSql = String.join(", ", groupFields);
            sql.append(" group by ").append(groupSql).append(" order by ").append(groupSql);
        }

        QueryAndNamedParams qap = ParamsDrivenSQL.translateQuery(sql.toString(), filterMap);
        return DatabaseOptUtils.listObjectsByNamedSqlAsJson(this, qap.getQuery(), qap.getParams());
    }

    private String resolveStatsGroupExpression(String field, DBType dbType) {
        return switch (field) {
            case "flowCode" -> "a.FLOW_CODE";
            case "flowOptTag" -> "a.FLOW_OPT_TAG";
            case "applicationId" -> "a.APPLICATION_ID";
            case "moduleId" -> "a.MODULE_ID";
            case "unitCode" -> "a.UNIT_CODE";
            case "state" -> "a.INST_STATE";
            case "createYear", "createMonth", "createDay" ->
                buildDateGroupExpression("a.CREATE_TIME", field, dbType);
            default -> throw new IllegalArgumentException("Unsupported flow stats group field: " + field);
        };
    }

    static String buildDateGroupExpression(String dateField, String groupField, DBType dbType) {
        String oraclePattern = switch (groupField) {
            case "createYear" -> "YYYY";
            case "createMonth" -> "YYYY-MM";
            case "createDay" -> "YYYY-MM-DD";
            default -> throw new IllegalArgumentException("Unsupported date group field: " + groupField);
        };
        String javaPattern = oraclePattern.replace('Y', 'y').replace('D', 'd');
        String mysqlPattern = oraclePattern
            .replace("YYYY", "%Y")
            .replace("MM", "%m")
            .replace("DD", "%d");
        return switch (dbType) {
            case MySql -> "date_format(" + dateField + ", '" + mysqlPattern + "')";
            case SqlServer, Access -> "format(" + dateField + ", '" + javaPattern + "')";
            case DB2 -> "varchar_format(" + dateField + ", '" + oraclePattern + "')";
            case H2 -> "formatdatetime(" + dateField + ", '" + javaPattern + "')";
            case Sqlite -> "strftime('" + mysqlPattern + "', " + dateField + ")";
            case ClickHouse -> "formatDateTime(" + dateField + ", '" + mysqlPattern + "')";
            default -> "to_char(" + dateField + ", '" + oraclePattern + "')";
        };
    }

    static String resolveStatsGroupAlias(String field) {
        return switch (field) {
            case "flowCode" -> "FLOW_CODE";
            case "flowOptTag" -> "FLOW_OPT_TAG";
            case "applicationId" -> "APPLICATION_ID";
            case "moduleId" -> "MODULE_ID";
            case "unitCode" -> "UNIT_CODE";
            case "state" -> "STATE";
            case "nodeCode" -> "NODE_CODE";
            case "nodeName" -> "NODE_NAME";
            case "createYear" -> "CREATE_YEAR";
            case "createMonth" -> "CREATE_MONTH";
            case "createDay" -> "CREATE_DAY";
            default -> throw new IllegalArgumentException("Unsupported stats group field: " + field);
        };
    }
}
