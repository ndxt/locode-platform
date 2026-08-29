package net.locode.platform.workflow.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.compiler.Lexer;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.metadata.SimpleTableField;
import com.centit.support.database.orm.JpaMetadata;
import com.centit.support.database.orm.TableMapInfo;
import com.centit.support.database.utils.*;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.workflow.dto.ApproveRule;
import net.locode.platform.workflow.dto.UserTask;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.po.NodeInstance;
import net.locode.platform.workflow.service.utils.PageBindingSupport;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.commons.lang3.tuple.ImmutablePair;
import org.apache.commons.lang3.tuple.Pair;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Set;

/**
 * 流程任务数据操作类
 * @author codefan@sina.com
 * @version $Rev$ <br>
 * $Id$
 */
@Repository
public class UserTaskListDao extends BaseDaoImpl<NodeInstance, String> {

    // 已办投影聚合列（A1-4）：该流程已提交节点实例的业务标签/描述聚合（逗号分隔，null/空串忽略），
    // 供已办列表展示审批结果（agree/reject 等徽标）与意见；nullif 过滤空串。
    private final static String flowInstStateSqlMySql = "select aa.FLOW_INST_ID, group_concat(DISTINCT bb.Node_Name) as node_name, " +
        "group_concat(DISTINCT nullif(cc.NODE_OPT_TAG,'')) as node_opt_tag, " +
        "group_concat(DISTINCT nullif(cc.NODE_OPT_DESC,'')) as node_opt_desc " +
        "from f_flow_node_instance cc join f_flow_instance aa on (aa.FLOW_INST_ID = cc.FLOW_INST_ID) " +
        " join f_flow_node_info bb on (cc.NODE_ID = bb.NODE_ID)" +
        " group by aa.FLOW_INST_ID ";

    private final static String flowInstStateSqlPG = "select aa.FLOW_INST_ID, string_agg(DISTINCT bb.Node_Name, ',') as node_name, " +
        "string_agg(DISTINCT nullif(cc.NODE_OPT_TAG,''), ',') as node_opt_tag, " +
        "string_agg(DISTINCT nullif(cc.NODE_OPT_DESC,''), ',') as node_opt_desc " +
        "from f_flow_node_instance cc join f_flow_instance aa on (aa.FLOW_INST_ID = cc.FLOW_INST_ID) " +
        " join f_flow_node_info bb on (cc.NODE_ID = bb.NODE_ID)" +
        " group by aa.FLOW_INST_ID ";

    private final static String flowInstStateSqlOracle12c = "select aa.FLOW_INST_ID, " +
        "listagg(to_char(bb.Node_Name),',') within group (order by cc.last_update_time) as node_name, " +
        "listagg(to_char(nullif(cc.NODE_OPT_TAG,'')),',') within group (order by cc.last_update_time) as node_opt_tag, " +
        "listagg(to_char(nullif(cc.NODE_OPT_DESC,'')),',') within group (order by cc.last_update_time) as node_opt_desc " +
        "from f_flow_node_instance cc join f_flow_instance aa on (aa.FLOW_INST_ID = cc.FLOW_INST_ID) " +
        " join f_flow_node_info bb on (cc.NODE_ID = bb.NODE_ID)" +
        " group by aa.FLOW_INST_ID";

    private final static String flowInstStateSqlChinese = "select aa.FLOW_INST_ID, wm_concat(DISTINCT bb.Node_Name) as node_name, " +
        "wm_concat(DISTINCT nullif(cc.NODE_OPT_TAG,'')) as node_opt_tag, " +
        "wm_concat(DISTINCT nullif(cc.NODE_OPT_DESC,'')) as node_opt_desc " +
        "from f_flow_node_instance cc join f_flow_instance aa on (aa.FLOW_INST_ID = cc.FLOW_INST_ID) " +
        " join f_flow_node_info bb on (cc.NODE_ID = bb.NODE_ID)" +
        " group by aa.FLOW_INST_ID ";

    private final static String userCompleteTaskBaseSqlPart1= "select t.FLOW_INST_ID, t.FLOW_CODE, t.FLOW_VERSION, t.FLOW_OPT_NAME, " +
        "t.FLOW_OPT_TAG, t.UNIT_CODE, t.USER_CODE, " +
        "t.CREATE_TIME, t.deadline_time as node_Expire_Time, " +
        "n.NODE_NAME, n.node_opt_tag, n.node_opt_desc, t.LAST_UPDATE_TIME, t.INST_STATE, " +
        "t.last_updator, t.USER_CODE as CREATOR_CODE, t.APPLICATION_ID, t.MODULE_ID as MODEL_ID, f.MODULE_ID " +
        " from f_flow_instance t join F_FLOW_DEFINE f on f.FLOW_CODE=t.FLOW_CODE and f.FLOW_VERSION=t.FLOW_VERSION" +
        " left join ";//  ("+flowInstStateSql+") n " +

    private final static String userCompleteTaskBaseSqlPart2 = "n on n.FLOW_INST_ID=t.FLOW_INST_ID " +
        " where t.flow_inst_id in  (select w.flow_inst_id from f_flow_node_instance w join f_flow_node_info n " +
        " on n.node_id=w.node_id where w.NODE_STATE in ('C', 'F', 'P') [ :userCode| and w.last_updator=:userCode] " +
        " [ :nodeCode| and n.node_code = :nodeCode] [ :nodeCodes | and n.node_code in (:nodeCodes)]  )" +
        " [ :(like)flowOptName| and t.flow_Opt_Name like :flowOptName] " +
        " [ :(like)flowName| and f.flow_Name like :flowName] " +
        " [ :topUnit| and t.TOP_UNIT = :topUnit]" +
        " [ :excludeArchived| and (t.ARCHIVED = '0' or t.ARCHIVED is null)]" +
        " [ :applicationId| and t.APPLICATION_ID = :applicationId] " +
        " [ :modelId| and t.MODULE_ID = :modelId] " +
        " [ :moduleId| and f.MODULE_ID = :moduleId] " +
        " [ :appIds| and t.APPLICATION_ID in (:appIds)] " +
        " [ :(like)nodeName| and n.node_Name like :nodeName] " +
        " order by t.last_update_time desc ";

    private final static String allAboutNodeTask = "select a.FLOW_INST_ID, a.FLOW_CODE, a.FLOW_VERSION, a.FLOW_OPT_NAME," +
        "a.FLOW_OPT_TAG, b.NODE_INST_ID, b.UNIT_CODE, b.USER_CODE, b.ROLE_TYPE," +
        "b.ROLE_CODE, b.TASK_ASSIGNED, '引擎分配' as AUTH_DESC, c.NODE_CODE, c.NODE_NAME, c.NODE_TYPE," +
        "c.OPT_TYPE as NODE_OPT_TYPE, c.OPT_PARAM, b.CREATE_TIME, b.deadline_time as node_Expire_Time, " +
        "c.OPT_CODE as OPT_API_ID, c.EXPIRE_OPT, c.STAGE_CODE, b.GRANTOR, b.last_updator," +
        "b.LAST_UPDATE_TIME, b.NODE_STATE as INST_STATE, c.MODULE_ID, a.MODULE_ID as MODEL_ID, a.APPLICATION_ID, a.USER_CODE as CREATOR_CODE, " +
        "b.warning_time as node_warning_Time, a.warning_time as flow_warning_Time, " +
        "a.deadline_time as flow_Expire_Time, c.Time_Limit as promise_Time,a.create_time as flow_create_time,b.prev_node_inst_id,b.run_token " +
        "from f_flow_node_instance b join f_flow_instance a on (a.FLOW_INST_ID = b.FLOW_INST_ID) " +
        "join f_flow_node_info c on (b.NODE_ID = c.NODE_ID) " +
        "where b.NODE_INST_ID = ?";

    // ===== 4 个非方言任务查询（static / grantor / dynamic / unit）共享的 SQL 片段 =====
    // 投影 37 列，仅 3 列按方法不同：USER_CODE 来源、AUTH_DESC 文案、GRANTOR 来源。
    private static String taskSelectColumns(String userCodeExpr, String authDescExpr, String grantorExpr) {
        return "select a.FLOW_INST_ID, a.FLOW_CODE, a.FLOW_VERSION, a.FLOW_OPT_NAME, " +
            "a.FLOW_OPT_TAG, b.NODE_INST_ID, b.UNIT_CODE, " + userCodeExpr + ", b.ROLE_TYPE, " +
            "b.ROLE_CODE, " + authDescExpr + ", c.NODE_CODE, c.NODE_NAME, c.NODE_TYPE, b.NODE_ID, " +
            "c.OPT_TYPE as NODE_OPT_TYPE, c.OPT_PARAM, b.CREATE_TIME, b.deadline_time as node_Expire_Time, " +
            "c.OPT_CODE as OPT_API_ID, c.EXPIRE_OPT, c.STAGE_CODE, " + grantorExpr + ", b.last_updator, " +
            "b.LAST_UPDATE_TIME, b.NODE_STATE as INST_STATE, c.MODULE_ID, a.MODULE_ID as MODEL_ID, a.APPLICATION_ID, " +
            "a.USER_CODE as CREATOR_CODE, b.warning_time as node_warning_Time, a.warning_time as flow_warning_Time, " +
            "a.deadline_time as flow_Expire_Time, c.Time_Limit as promise_Time, a.create_time as flow_create_time, " +
            "b.prev_node_inst_id, b.run_token, a.pre_inst_id ";
    }

    /** 4 方法共用的 from/join：节点实例 b → 流程实例 a → 节点定义 c。 */
    private final static String TASK_FROM_JOIN =
        "from f_flow_node_instance b join f_flow_instance a on (a.FLOW_INST_ID = b.FLOW_INST_ID) " +
            "join f_flow_node_info c on (b.NODE_ID = c.NODE_ID) ";

    /** static/grantor/dynamic 共用、unit 没有的前置可选过滤块（实例/业务标签/阶段/业务名/应用集/节点实例）。 */
    private final static String TASK_INSTANCE_FILTERS =
        "[ :flowInstId| and b.FLOW_INST_ID = :flowInstId]" +
            "[ :(splitforin)flowInstIds_in| and b.FLOW_INST_ID in ( :flowInstIds_in )]" +
            "[ :flowOptTag| and a.FLOW_OPT_TAG = :flowOptTag]" +
            "[ :(splitforin)stageArr_in | and c.STAGE_CODE in (:stageArr_in) ]" +
            "[ :(like)flowOptName| and a.FLOW_OPT_NAME like :flowOptName]" +
            "[ :(splitforin)appIds_in| and a.APPLICATION_ID  in (:appIds_in)]" +
            "[ :nodeInstId| and b.NODE_INST_ID = :nodeInstId]";

    /** 4 方法共用的尾部可选过滤块（时间/租户/应用/模块/操作/流程/阶段/节点名/节点代码族）。 */
    private final static String COMMON_TASK_FILTERS =
        "[ :(DATETIME)beginTime| and b.CREATE_TIME >= :beginTime]" +
            "[ :(DATETIME)endTime| and b.CREATE_TIME <= :endTime]" +
            "[ :topUnit| and a.TOP_UNIT = :topUnit]" +
            "[ :applicationId| and a.APPLICATION_ID = :applicationId]" +
            "[ :moduleId| and c.MODULE_ID = :moduleId]" +
            "[ :(splitforin)modelId| and a.MODULE_ID in (:modelId)] " +
            "[ :optCode| and c.OPT_CODE = :optCode]" +
            "[ :flowCode| and a.FLOW_CODE = :flowCode]" +
            "[ :stageCode| and c.STAGE_CODE = :stageCode]" +
            "[ :nodeName| and c.NODE_NAME = :nodeName]" +
            "[ :(splitforin)nodeName_in| and c.NODE_NAME in (:nodeName_in)]" +
            "[ :nodeCode| and c.NODE_CODE = :nodeCode]" +
            "[ :(startWith)nodeCodeStart | and c.NODE_CODE like :nodeCodeStart]" +
            "[ :(splitforin)nodeCode_in| and c.NODE_CODE in (:nodeCode_in)]" +
            "[ :notNodeCode| and c.NODE_CODE <> :notNodeCode]" +
            "[ :(splitforin)notNodeCode_in| and c.NODE_CODE not in (:notNodeCode_in)]";

    /** USER_CODE 取执行人、AUTH_DESC='引擎分配'、GRANTOR 取 b.GRANTOR 的投影（static/dynamic/unit 共用）。 */
    private final static String TASK_SELECT_ASSIGNED =
        taskSelectColumns("b.USER_CODE", "'引擎分配' as AUTH_DESC", "b.GRANTOR");

    /** b.UNIT_CODE 为空或等于 :unitCode 的机构过滤（static/grantor/dynamic 共用；unit 另用 splitforin 版）。 */
    private final static String UNIT_CODE_NULL_OR_EQUALS_FILTER =
        "[ :unitCode| and (b.UNIT_CODE is null or b.UNIT_CODE = :unitCode)]";

    // (b.task_assigned = 'S' or b.task_assigned = 'P' or b.task_assigned = 'T')
    private final static String userStaticTaskBaseSql = TASK_SELECT_ASSIGNED + TASK_FROM_JOIN +
        "where b.node_state = 'N' and a.inst_state = 'N' and b.task_assigned = 'S' " +
        TASK_INSTANCE_FILTERS +
        "[ :userCode| and b.USER_CODE = :userCode]" +
        "[ :creatorCode| and a.USER_CODE = :creatorCode]" +
        UNIT_CODE_NULL_OR_EQUALS_FILTER +
        COMMON_TASK_FILTERS;

    /** 委托关系 join：按业务模块委托 或 按角色/机构委托，且校验委托时效（:today 由调用方注入）。 */
    private final static String GRANTOR_ROLE_RELEGATE_JOIN =
        "join f_role_relegate g on ( g.GRANTOR = b.user_code and g.TOP_UNIT = a.TOP_UNIT and " +
            " ( (g.MODULE_ID is not null and g.MODULE_ID = a.MODULE_ID) or " + // 按业务委托 或者 按角色委托
              " ((g.unit_code is null or b.unit_code = g.unit_code) and (g.ROLE_CODE is null or g.ROLE_CODE = b.ROLE_CODE)) " +
            ") and g.RELEGATE_STATUS = 'T' and g.RELEGATE_TIME < :today and ( g.EXPIRE_TIME is null or g.EXPIRE_TIME> :today ) ) "; // 检验委托时间

    private final static String userGrantorTaskBaseSql =
        taskSelectColumns("g.GRANTEE as USER_CODE", "'权限委托' as AUTH_DESC", "g.GRANTOR") + TASK_FROM_JOIN +
        GRANTOR_ROLE_RELEGATE_JOIN +
        "where b.node_state = 'N' and a.inst_state = 'N' " +
        TASK_INSTANCE_FILTERS +
        "[ :userCode| and g.GRANTEE = :userCode]" +
        "[ :grantor| and g.GRANTOR = :grantor]" +
        "[ :creatorCode| and a.USER_CODE = :creatorCode]" +
        UNIT_CODE_NULL_OR_EQUALS_FILTER +
        COMMON_TASK_FILTERS;

    // part1：投影 + from/join + where 头（task_assigned='D'）；buildDynamicTaskSql 在其后追加动态用户机构/角色匹配，再接 part2
    private final static String userDynamicTaskSqlPart1 = TASK_SELECT_ASSIGNED + TASK_FROM_JOIN +
        "where b.node_state = 'N' and a.inst_state = 'N' and b.task_assigned = 'D' ";
    // " and c.role_type='GW' 目前只有这个

    // part2：实例/业务过滤 + 机构过滤 + 共用尾部过滤（动态用户机构/角色由 buildDynamicTaskSql 在 part1 后注入）
    private final static String userDynamicTaskSqlPart2 = TASK_INSTANCE_FILTERS +
        UNIT_CODE_NULL_OR_EQUALS_FILTER +
        COMMON_TASK_FILTERS;

    // unit：无 task_assigned 限制，按机构集合（splitforin）过滤；机构过滤语义与 static/grantor/dynamic 不同，单独保留
    private final static String unitTaskBaseSql = TASK_SELECT_ASSIGNED + TASK_FROM_JOIN +
        "where b.node_state = 'N' and a.inst_state = 'N' " +
        "[ :(splitforin)unitCode| and b.unit_code in ( :unitCode )]" +
        COMMON_TASK_FILTERS;

    /**
     * 根据用户编码获取用户已办任务列表
     *
     * @param filter 过滤条件
     * @param pageDesc 分页信息
     * @return 用户待办
     */
    @Transactional
    public List<UserTask> listUserCompletedTask(Map<String, Object> filter, PageDesc pageDesc) {
        DBType dbType = DatabaseOptUtils.doGetDBType(this);
        String sql = switch (dbType){
            case Oracle ->
                userCompleteTaskBaseSqlPart1 + " (" + flowInstStateSqlOracle12c + ") "
                    + userCompleteTaskBaseSqlPart2;
            case Oscar, DM ->
                userCompleteTaskBaseSqlPart1 + " (" + flowInstStateSqlChinese + ") "
                    + userCompleteTaskBaseSqlPart2;
            case MySql ->
                userCompleteTaskBaseSqlPart1 + " (" + flowInstStateSqlMySql + ") "
                    + userCompleteTaskBaseSqlPart2;
            case PostgreSql ->
                userCompleteTaskBaseSqlPart1 + " (" + flowInstStateSqlPG + ") "
                    + userCompleteTaskBaseSqlPart2;
            default -> userCompleteTaskBaseSqlPart1 + " V_FLOW_INST_STATE " + userCompleteTaskBaseSqlPart2;
        };
        QueryAndNamedParams queryAndNamedParams = ParamsDrivenSQL.translateQuery(sql, filter);
        JSONArray dataList = DatabaseOptUtils.listObjectsByNamedSqlAsJson(this,
            queryAndNamedParams.getQuery(), queryAndNamedParams.getParams(), pageDesc);

        return enrichApproveInfo(dataList == null ? null : dataList.toJavaList(UserTask.class));
    }

    @Transactional
    public UserTask getNodeTaskInfo(String nodeInstId) {
        JSONObject data = DatabaseOptUtils.getObjectBySqlAsJson(this,
            allAboutNodeTask, new Object[]{nodeInstId});

        return data == null ? null : data.toJavaObject(UserTask.class);
    }

    private Pair<String, SimpleTableField> findField(TableMapInfo tabA, TableMapInfo tabB, TableMapInfo tabC,
                                                     String fieldName){
        SimpleTableField field = tabB.findFieldByName(fieldName);
        if(field!=null)
            return new ImmutablePair<>("b.", field);
        field = tabA.findFieldByName(fieldName);
        if(field!=null)
            return new ImmutablePair<>("a.", field);
        field = tabC.findFieldByName(fieldName);
        if(field!=null)
            return new ImmutablePair<>("c.", field);
        return null;
    }

    private String buildSortSql(Map<String, Object> filterMap, boolean hasAlias){
        String selfOrderBy = StringBaseOpt.objectToString(filterMap.get(GeneralJsonObjectDao.SELF_ORDER_BY));
        if(StringUtils.isBlank(selfOrderBy)){
            selfOrderBy= StringBaseOpt.objectToString(filterMap.get("orderBy"));
        }
        // f_node_instance b   f_flow_instance a o join f_flow_node_info c
        TableMapInfo tabA = JpaMetadata.fetchTableMapInfo(FlowInstance.class);
        TableMapInfo tabB = JpaMetadata.fetchTableMapInfo(NodeInstance.class);
        TableMapInfo tabC = JpaMetadata.fetchTableMapInfo(NodeInfo.class);

        if(StringUtils.isNotBlank(selfOrderBy)){
            StringBuilder orderSql = new StringBuilder();
            Lexer lexer = new Lexer(selfOrderBy, Lexer.LANG_TYPE_SQL);
            String aword = lexer.getAWord();
            while(StringUtils.isNotBlank(aword)){
                Pair<String, SimpleTableField> fieldPair = findField(tabA, tabB, tabC, aword);
                if(fieldPair!=null){
                    if(!orderSql.isEmpty()){
                        orderSql.append(", ");
                    }
                    if(hasAlias)
                        orderSql.append(fieldPair.getLeft());
                    orderSql.append(fieldPair.getRight().getColumnName());
                }
                aword = lexer.getAWord();
                if(Strings.CI.equalsAny(aword, "desc", "asc", "nulls", "first", "last")){
                    if(fieldPair!=null){
                        orderSql.append(" ").append(aword);
                    }
                    aword = lexer.getAWord();
                }
                if(!",".equals(aword)){
                    break;
                }
            }

            if(!orderSql.isEmpty()){
                return orderSql.toString();
            }
        }

        String sortField = StringBaseOpt.objectToString(filterMap.get(GeneralJsonObjectDao.TABLE_SORT_FIELD));
        Pair<String, SimpleTableField> fieldPair = findField(tabA, tabB, tabC, sortField);
        if(fieldPair!=null){
            String sf= hasAlias? fieldPair.getLeft() + fieldPair.getRight().getColumnName()
                : fieldPair.getRight().getColumnName();

            String orderField = StringBaseOpt.objectToString(filterMap.get(GeneralJsonObjectDao.TABLE_SORT_ORDER));
            if(Strings.CI.equalsAny(orderField, "desc", "asc", "nulls", "first", "last")){
                return sf + " " +orderField;
            }
            return sf;
        }
        return hasAlias? "b.CREATE_TIME desc" : "CREATE_TIME desc";
    }

    @Transactional
    public List<UserTask> listUserStaticTask(Map<String, Object> filter, PageDesc pageDesc) {

        QueryAndNamedParams queryAndNamedParams = ParamsDrivenSQL.translateQuery(
            userStaticTaskBaseSql + " order by " + buildSortSql(filter, true), filter);
        JSONArray dataList = DatabaseOptUtils.listObjectsByNamedSqlAsJson(this,
            queryAndNamedParams.getQuery(), queryAndNamedParams.getParams(), pageDesc);

        return enrichApproveInfo(dataList == null ? null : dataList.toJavaList(UserTask.class));
    }
    @Transactional
    public List<UserTask> listUnitTask(Map<String, Object> filter, PageDesc pageDesc) {
        QueryAndNamedParams queryAndNamedParams = ParamsDrivenSQL.translateQuery(
            unitTaskBaseSql + " order by " + buildSortSql(filter, true), filter);
        JSONArray dataList = DatabaseOptUtils.listObjectsByNamedSqlAsJson(this,
            queryAndNamedParams.getQuery(), queryAndNamedParams.getParams(), pageDesc);
        return enrichApproveInfo(dataList == null ? null : dataList.toJavaList(UserTask.class));
    }

    @Transactional
    public List<UserTask> listUserGrantorTask(Map<String, Object> filter, PageDesc pageDesc) {

        QueryAndNamedParams queryAndNamedParams = ParamsDrivenSQL.translateQuery(
            userGrantorTaskBaseSql + " order by " + buildSortSql(filter, true), filter);

        queryAndNamedParams.getParams().put("today", DatetimeOpt.currentUtilDate());
        JSONArray dataList = DatabaseOptUtils.listObjectsByNamedSqlAsJson(this,
            queryAndNamedParams.getQuery(), queryAndNamedParams.getParams(), pageDesc);

        return enrichApproveInfo(dataList == null ? null : dataList.toJavaList(UserTask.class));
    }

    // userStaticTaskBaseSql +" union all " + userGrantorTaskBaseSql;
    @Transactional
    public List<UserTask> listUserStaticAndGrantorTask(Map<String, Object> filter, PageDesc pageDesc) {
        QueryAndNamedParams staticQuery = ParamsDrivenSQL.translateQuery(userStaticTaskBaseSql , filter);
        String staticSql = staticQuery.getQuery();
        String staticCountSql = SqlStatementAnalyzer.buildGetCountSQLByReplaceFields(staticSql);//rowcounts
        QueryAndNamedParams grantorQuery = ParamsDrivenSQL.translateQuery(userGrantorTaskBaseSql , filter);
        String grantorSql = grantorQuery.getQuery();
        String grantorCountSql = SqlStatementAnalyzer.buildGetCountSQLByReplaceFields(grantorSql);//rowcounts
        //合并参数
        grantorQuery.getParams().putAll(staticQuery.getParams());
        grantorQuery.getParams().put("today", DatetimeOpt.currentUtilDate());

        JSONArray dataList = DatabaseOptUtils.listObjectsByNamedSqlAsJson(this,
            "select * from (" + staticSql +" union all " + grantorSql +") t order by " +
                buildSortSql(filter, false),  null,
            "select sum(t.rowcounts) as rowcounts from (" + staticCountSql +" union all " + grantorCountSql +") t",
            grantorQuery.getParams(), pageDesc);

        return enrichApproveInfo(dataList == null ? null : dataList.toJavaList(UserTask.class));
    }

    public static String buildDynamicTaskSql(List<UserUnit> userUnits){
        StringBuilder sqlBuilder = new StringBuilder(3072);
        int uuCount = userUnits.size();
        sqlBuilder.append(userDynamicTaskSqlPart1);
        if(uuCount == 1) {
            sqlBuilder.append(" and (b.unit_code is null or b.unit_code =:userUnitCode0) and b.role_code = :userStation0");
        } else if(uuCount > 1) {
            sqlBuilder.append(" and (");
            for (int i = 0; i < uuCount; i++) {
                if (i > 0) {
                    sqlBuilder.append(" or ");
                }
                sqlBuilder.append("( (b.unit_code is null or b.unit_code =:userUnitCode").append(i)
                    .append(") and b.role_code = :userStation").append(i).append(")");
            }
            sqlBuilder.append(" ) ");
        }
        sqlBuilder.append(userDynamicTaskSqlPart2);
        return sqlBuilder.toString();
    }

    public static void appendDynamicQueryParams( Map<String, Object> queryMap, List<UserUnit> userUnits){
        int i=0;
        for(UserUnit uu : userUnits){
            queryMap.put("userUnitCode"+i, uu.getUnitCode());
            queryMap.put("userStation"+i, uu.getUserStation());
            i++;
        }
    }

    @Transactional
    public List<UserTask> listUserDynamicTask(List<UserUnit> userUnits, Map<String, Object> filter, PageDesc pageDesc) {
        String querySql = buildDynamicTaskSql(userUnits);
        QueryAndNamedParams queryAndNamedParams = ParamsDrivenSQL.translateQuery(
            querySql + " order by " + buildSortSql(filter, true), filter);
        Map<String, Object> queryParamMap = CollectionsOpt.unionTwoMap(queryAndNamedParams.getParams(), filter);
        appendDynamicQueryParams(queryParamMap, userUnits);
        JSONArray dataList = DatabaseOptUtils.listObjectsByNamedSqlAsJson(this,
            queryAndNamedParams.getQuery(), queryParamMap, pageDesc);

        return enrichApproveInfo(dataList == null ? null : dataList.toJavaList(UserTask.class));
    }

    @Transactional
    public List<UserTask> listUserAllTask(List<UserUnit> userUnits, Map<String, Object> filter, PageDesc pageDesc) {

        QueryAndNamedParams staticQuery = ParamsDrivenSQL.translateQuery(userStaticTaskBaseSql , filter);
        String staticSql = staticQuery.getQuery();
        String staticCountSql = SqlStatementAnalyzer.buildGetCountSQLByReplaceFields(staticSql);//rowcounts
        QueryAndNamedParams grantorQuery = ParamsDrivenSQL.translateQuery(userGrantorTaskBaseSql , filter);
        String grantorSql = grantorQuery.getQuery();
        String grantorCountSql = SqlStatementAnalyzer.buildGetCountSQLByReplaceFields(grantorSql);//rowcounts
        QueryAndNamedParams dynamicQuery = ParamsDrivenSQL.translateQuery(buildDynamicTaskSql(userUnits) , filter);
        String dynamicSql = dynamicQuery.getQuery();
        String dynamicCountSql = SqlStatementAnalyzer.buildGetCountSQLByReplaceFields(dynamicSql);//rowcounts

        Map<String, Object> queryParamMap = CollectionsOpt.unionTwoMap(grantorQuery.getParams(), filter);
        queryParamMap.putAll(dynamicQuery.getParams());
        queryParamMap.putAll(staticQuery.getParams());
        queryParamMap.put("today", DatetimeOpt.currentUtilDate());

        JSONArray dataList = DatabaseOptUtils.listObjectsByNamedSqlAsJson(this,
            "select * from (" + staticSql +" union all " + grantorSql +" union all " + dynamicSql + ") t order by "
             + buildSortSql(filter, false) , null,
            "select sum(t.rowcounts) as rowcounts from (" + staticCountSql +" union all " + grantorCountSql +" union all " + dynamicCountSql +") t",
            queryParamMap, pageDesc);

        return enrichApproveInfo(dataList == null ? null : dataList.toJavaList(UserTask.class));
    }

    /**
     * 审批任务信息增强（增强批 E-3）：为任务列表行补充审批模式与组进度——
     * ① 行内 optParam 解析 approveMode（待办行，零 SQL 变更）；
     * ② 对本页涉及的流程实例一次批量聚合审批组计数（按 flowInstId+nodeId，
     *    F/B 关闭态不计，与 ApproveSupport 同口径；opt_param like 粗筛 +
     *    parseApproveRule 复核），待办行按节点回填、已办流程级行按流程合计回填。
     * 非审批行不产生额外查询开销（无审批环节时批量结果为空）。
     */
    private List<UserTask> enrichApproveInfo(List<UserTask> tasks) {
        if (tasks == null || tasks.isEmpty()) {
            return tasks;
        }
        Set<String> flowInstIds = new HashSet<>();
        for (UserTask task : tasks) {
            ApproveRule rule = PageBindingSupport.parseApproveRule(
                    StringUtils.isBlank(task.getOptParam())
                            ? null : JSONObject.parseObject(task.getOptParam()));
            if (rule != null) {
                task.setApproveMode(rule.getMode());
            }
            if (StringUtils.isNotBlank(task.getFlowInstId())) {
                flowInstIds.add(task.getFlowInstId());
            }
        }
        if (flowInstIds.isEmpty()) {
            return tasks;
        }
        StringBuilder placeholders = new StringBuilder();
        for (int i = 0; i < flowInstIds.size(); i++) {
            if (i > 0) {
                placeholders.append(",");
            }
            placeholders.append("?");
        }
        JSONArray rows = DatabaseOptUtils.listObjectsBySqlAsJson(this,
                "select b.FLOW_INST_ID as flowInstId, b.NODE_ID as nodeId, c.OPT_PARAM as optParam, "
                        + "count(case when b.NODE_STATE = 'C' and b.NODE_OPT_TAG in ('agree','agree2') "
                        + "then 1 end) as agreeCnt, "
                        + "count(case when b.NODE_STATE = 'C' and b.NODE_OPT_TAG = 'reject' then 1 end) "
                        + "as rejectCnt, "
                        + "count(case when b.NODE_STATE in ('N','W','T','S','P') then 1 end) as pendingCnt "
                        + "from f_flow_node_instance b join f_flow_node_info c on b.NODE_ID = c.NODE_ID "
                        + "where b.FLOW_INST_ID in (" + placeholders + ") "
                        + "and c.OPT_PARAM like '%\"approve\"%' "
                        + "group by b.FLOW_INST_ID, b.NODE_ID, c.OPT_PARAM",
                flowInstIds.toArray());
        if (rows == null || rows.isEmpty()) {
            return tasks;
        }
        // nodeCounts: flowInstId|nodeId → [agree, reject, pending]；flowCounts/flowModes: 流程级合计
        Map<String, int[]> nodeCounts = new HashMap<>();
        Map<String, int[]> flowCounts = new HashMap<>();
        Map<String, Set<String>> flowModes = new HashMap<>();
        for (int i = 0; i < rows.size(); i++) {
            JSONObject row = rows.getJSONObject(i);
            ApproveRule rule = PageBindingSupport.parseApproveRule(
                    rowString(row, "optParam") == null
                            ? null : JSONObject.parseObject(rowString(row, "optParam")));
            if (rule == null) {
                continue; // like 粗筛误中（非审批节点）
            }
            String flowInstId = rowString(row, "flowInstId");
            String nodeId = rowString(row, "nodeId");
            int agree = parseCount(row, "agreeCnt");
            int reject = parseCount(row, "rejectCnt");
            int pending = parseCount(row, "pendingCnt");
            mergeCounts(nodeCounts.computeIfAbsent(flowInstId + "|" + nodeId, k -> new int[3]),
                    agree, reject, pending);
            mergeCounts(flowCounts.computeIfAbsent(flowInstId, k -> new int[3]),
                    agree, reject, pending);
            flowModes.computeIfAbsent(flowInstId, k -> new HashSet<>()).add(rule.getMode());
        }
        for (UserTask task : tasks) {
            int[] counts = null;
            if (StringUtils.isNotBlank(task.getNodeId())) {
                counts = nodeCounts.get(task.getFlowInstId() + "|" + task.getNodeId());
            } else {
                counts = flowCounts.get(task.getFlowInstId());
                Set<String> modes = flowModes.get(task.getFlowInstId());
                if (task.getApproveMode() == null && modes != null) {
                    task.setApproveMode(String.join(",", modes));
                }
            }
            if (counts != null) {
                task.setApproveAgreeCount(counts[0]);
                task.setApproveRejectCount(counts[1]);
                task.setApprovePendingCount(counts[2]);
            }
        }
        return tasks;
    }

    private static void mergeCounts(int[] target, int agree, int reject, int pending) {
        target[0] += agree;
        target[1] += reject;
        target[2] += pending;
    }

    /** 行值读取（跨库别名大小写兼容：H2 小写 / MySQL 原样 / Oracle 大写） */
    private static String rowString(JSONObject row, String key) {
        String value = row.getString(key);
        if (value == null) {
            value = row.getString(key.toUpperCase());
        }
        if (value == null) {
            value = row.getString(key.toLowerCase());
        }
        return value;
    }

    private static int parseCount(JSONObject row, String key) {
        String value = rowString(row, key);
        return value == null ? 0 : Integer.parseInt(value);
    }

}
