package net.locode.platform.pm.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.database.utils.ParamsDrivenSQL;
import com.centit.support.database.utils.QueryAndNamedParams;
import net.locode.platform.pm.po.DevelopTaskInfo;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository("developTaskInfoDao")
public class DevelopTaskInfoDao extends BaseDaoImpl<DevelopTaskInfo, String> {

    /**
     * Issue 查询只能引用 f_develop_task_info 原始字段。是否为 Issue 由 I 类型日志判定，
     * 编号、标签和审计时间在服务层从元数据日志补齐。
     */
    private static final String ISSUE_CANDIDATE_SQL = """
        select t.TASK_ID, t.TASK_TITLE,
               t.TASK_CONTENT, t.TASK_OFFICER,
               t.TASK_REPORTER, t.ASSIGN_TIME,
               t.WORKLOAD, t.DEADLINE_TIME,
               t.TOP_UNIT, t.USER_CODE,
               t.APPLICATION_ID, t.MODULE_ID,
               t.OPT_METHOD, t.TASK_STATE,
               t.ESTIMATE_WORKLOAD, t.TASK_CLASS,
               t.TASK_PRIORITY,
               (select count(1) from f_develop_task_log l
                 where l.TASK_ID = t.TASK_ID and l.LOG_TYPE = 'M') as COMMENT_COUNT
          from f_develop_task_info t
         where t.TOP_UNIT = :topUnit and t.APPLICATION_ID = :applicationId
           and exists (select 1 from f_develop_task_log m
                        where m.TASK_ID = t.TASK_ID and m.LOG_TYPE = 'I')
           [ :taskState | and t.TASK_STATE = :taskState ]
           [ :taskClass | and t.TASK_CLASS = :taskClass ]
           [ :taskPriority | and t.TASK_PRIORITY = :taskPriority ]
           [ :taskOfficer | and t.TASK_OFFICER = :taskOfficer ]
           [ :unassigned | and (t.TASK_OFFICER is null or t.TASK_OFFICER = '') ]
           [ :taskReporter | and t.TASK_REPORTER = :taskReporter ]
           [ :keyword | and (t.TASK_TITLE like concat('%', :keyword, '%')
                             or t.TASK_CONTENT like concat('%', :keyword, '%')) ]
         order by t.TASK_ID desc
        """;

    private static final String ISSUE_EXISTS_SQL = """
        exists (select 1 from f_develop_task_log m
                 where m.TASK_ID = t.TASK_ID and m.LOG_TYPE = 'I')
        """;

    public void saveIssue(DevelopTaskInfo issue) {
        super.saveNewObject(issue);
    }

    public DevelopTaskInfo getTask(String taskId) {
        return super.getObjectById(taskId);
    }

    public DevelopTaskInfo getOwnFeedbackForUpdate(String taskId, String topUnit,
                                                   String applicationId, String userCode) {
        List<DevelopTaskInfo> issues = listObjectsBySql(
            "select * from f_develop_task_info where TASK_ID = ? and TOP_UNIT = ?" +
                " and APPLICATION_ID = ? and TASK_REPORTER = ? for update",
            new Object[]{taskId, topUnit, applicationId, userCode});
        return issues == null || issues.isEmpty() ? null : issues.get(0);
    }

    /**
     * 删除条件在同一条写语句中检查，避免检查后被分配或关闭的反馈仍然被删除。
     */
    public int deleteOwnUnassignedFeedback(String taskId, String topUnit, String applicationId, String userCode) {
        return DatabaseOptUtils.doExecuteSql(this,
            "delete from f_develop_task_info where TASK_ID = ? and TOP_UNIT = ?" +
                " and APPLICATION_ID = ? and TASK_REPORTER = ? and TASK_STATE = ?" +
                " and (TASK_OFFICER is null or TASK_OFFICER = '')",
            new Object[]{taskId, topUnit, applicationId, userCode, DevelopTaskInfo.ISSUE_STATE_OPEN});
    }

    /**
     * 持有反馈行写锁后才更新元数据，避免检查后分配、关闭或删除导致越权修改。
     */
    public int updateOwnUnassignedFeedback(DevelopTaskInfo issue, String userCode) {
        return DatabaseOptUtils.doExecuteSql(this,
            "update f_develop_task_info set TASK_TITLE = ?, TASK_CONTENT = ?, TASK_PRIORITY = ?," +
                " DEADLINE_TIME = ?, USER_CODE = ? where TASK_ID = ? and TOP_UNIT = ?" +
                " and APPLICATION_ID = ? and TASK_REPORTER = ? and TASK_STATE = ?" +
                " and (TASK_OFFICER is null or TASK_OFFICER = '')",
            new Object[]{issue.getTaskTitle(), issue.getTaskContent(), issue.getTaskPriority(),
                issue.getDeadlineTime(), userCode, issue.getTaskId(), issue.getTopUnit(),
                issue.getApplicationId(), userCode, DevelopTaskInfo.ISSUE_STATE_OPEN});
    }

    public List<DevelopTaskInfo> listIssueCandidates(Map<String, Object> filter) {
        QueryAndNamedParams query = ParamsDrivenSQL.translateQuery(ISSUE_CANDIDATE_SQL, filter);
        // 参数驱动 SQL 只收集动态片段中的参数；固定的租户和应用条件必须单独绑定。
        Map<String, Object> parameters = new HashMap<>(query.getParams());
        parameters.put("topUnit", filter.get("topUnit"));
        parameters.put("applicationId", filter.get("applicationId"));
        JSONArray rows = DatabaseOptUtils.listObjectsByNamedSqlAsJson(this,
            query.getQuery(), parameters, null);
        return rows == null ? new ArrayList<>() : rows.toJavaList(DevelopTaskInfo.class);
    }

    public void updateIssue(DevelopTaskInfo issue) {
        super.updateObject(new String[]{"taskTitle", "taskContent", "taskClass", "taskPriority",
                "deadlineTime", "moduleId", "optMethod", "userCode"}, issue);
    }

    public void updateIssueState(DevelopTaskInfo issue) {
        super.updateObject(new String[]{"taskState", "userCode"}, issue);
    }

    public void updateIssueAssignee(DevelopTaskInfo issue) {
        super.updateObject(new String[]{"taskOfficer", "assignTime", "userCode"}, issue);
    }

    public void updateIssueActivity(DevelopTaskInfo issue) {
        super.updateObject(new String[]{"userCode"}, issue);
    }

    public long countIssues(String topUnit, String applicationId, String taskState) {
        return NumberBaseOpt.castObjectToLong(DatabaseOptUtils.getScalarObjectQuery(this,
            "select count(1) from f_develop_task_info t where t.TOP_UNIT = ?" +
                " and t.APPLICATION_ID = ? and t.TASK_STATE = ? and " + ISSUE_EXISTS_SQL,
            new Object[]{topUnit, applicationId, taskState}), 0L);
    }

    public long countUnassignedIssues(String topUnit, String applicationId, String taskState) {
        String stateSql = taskState == null ? "" : " and t.TASK_STATE = ?";
        List<Object> params = new ArrayList<>();
        params.add(topUnit);
        params.add(applicationId);
        if (taskState != null) {
            params.add(taskState);
        }
        return NumberBaseOpt.castObjectToLong(DatabaseOptUtils.getScalarObjectQuery(this,
            "select count(1) from f_develop_task_info t where t.TOP_UNIT = ? and t.APPLICATION_ID = ?" +
                " and (t.TASK_OFFICER is null or t.TASK_OFFICER = '')" + stateSql +
                " and " + ISSUE_EXISTS_SQL,
            params.toArray()), 0L);
    }

    public long countAssignedIssues(String topUnit, String applicationId, String taskState, String userCode) {
        String stateSql = taskState == null ? "" : " and t.TASK_STATE = ?";
        List<Object> params = new ArrayList<>();
        params.add(topUnit);
        params.add(applicationId);
        params.add(userCode);
        if (taskState != null) {
            params.add(taskState);
        }
        return NumberBaseOpt.castObjectToLong(DatabaseOptUtils.getScalarObjectQuery(this,
            "select count(1) from f_develop_task_info t where t.TOP_UNIT = ? and t.APPLICATION_ID = ?" +
                " and t.TASK_OFFICER = ?" + stateSql + " and " + ISSUE_EXISTS_SQL,
            params.toArray()), 0L);
    }

    public JSONArray groupIssueStats(String topUnit, String applicationId, String taskState,
                                     String fieldName) {
        String safeField = switch (fieldName) {
            case "taskClass" -> "t.TASK_CLASS";
            case "taskPriority" -> "t.TASK_PRIORITY";
            case "taskOfficer" -> "t.TASK_OFFICER";
            default -> throw new IllegalArgumentException("不支持的 Issue 统计字段");
        };
        String stateSql = taskState == null ? "" : " and t.TASK_STATE = ?";
        List<Object> params = new ArrayList<>();
        params.add(topUnit);
        params.add(applicationId);
        if (taskState != null) {
            params.add(taskState);
        }
        return DatabaseOptUtils.listObjectsBySqlAsJson(this,
            "select " + safeField + " as statKey, count(1) as statValue" +
                " from f_develop_task_info t where t.TOP_UNIT = ? and t.APPLICATION_ID = ?" + stateSql +
                " and " + ISSUE_EXISTS_SQL + " group by " + safeField + " order by statValue desc",
            params.toArray());
    }
}
