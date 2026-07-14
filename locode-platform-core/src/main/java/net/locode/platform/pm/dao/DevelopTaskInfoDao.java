package net.locode.platform.pm.dao;

import com.alibaba.fastjson2.JSONArray;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.utils.QueryAndNamedParams;
import com.centit.support.database.utils.QueryUtils;
import net.locode.platform.pm.po.DevelopTaskInfo;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Repository("developTaskInfoDao")
public class DevelopTaskInfoDao extends BaseDaoImpl<DevelopTaskInfo, String> {

    private static final String ISSUE_LIST_SQL = """
        select t.TASK_ID as taskId, t.ISSUE_NO as issueNo, t.TASK_TITLE as taskTitle,
               t.TASK_CONTENT as taskContent, t.TASK_OFFICER as taskOfficer,
               t.TASK_REPORTER as taskReporter, t.ASSIGN_TIME as assignTime,
               t.DEADLINE_TIME as deadlineTime, t.TOP_UNIT as topUnit,
               t.USER_CODE as userCode, t.APPLICATION_ID as applicationId,
               t.MODULE_ID as moduleId, t.OPT_METHOD as optMethod,
               t.TASK_STATE as taskState, t.TASK_CLASS as taskClass,
               t.TASK_PRIORITY as taskPriority, t.ISSUE_LABELS as issueLabels,
               t.CREATE_TIME as createTime, t.LAST_UPDATE_TIME as lastUpdateTime,
               t.LAST_UPDATOR as lastUpdator, t.CLOSE_TIME as closeTime,
               t.CLOSED_BY as closedBy,
               (select count(1) from f_develop_task_log l
                 where l.TASK_ID = t.TASK_ID and l.LOG_TYPE = 'M') as commentCount
          from f_develop_task_info t
         where t.TOP_UNIT = :topUnit and t.APPLICATION_ID = :applicationId
           [ :taskState | and t.TASK_STATE = :taskState ]
           [ :taskClass | and t.TASK_CLASS = :taskClass ]
           [ :taskPriority | and t.TASK_PRIORITY = :taskPriority ]
           [ :taskOfficer | and t.TASK_OFFICER = :taskOfficer ]
           [ :taskReporter | and t.TASK_REPORTER = :taskReporter ]
           [ :issueNo | and t.ISSUE_NO = :issueNo ]
           [ :label | and FIND_IN_SET(:label, t.ISSUE_LABELS) > 0 ]
           [ :keyword | and (t.TASK_TITLE like concat('%', :keyword, '%')
                             or t.TASK_CONTENT like concat('%', :keyword, '%')) ]
         order by t.LAST_UPDATE_TIME desc, t.CREATE_TIME desc, t.TASK_ID desc
        """;

    public void saveIssue(DevelopTaskInfo issue) {
        super.saveNewObject(issue);
    }

    public DevelopTaskInfo getIssue(String taskId) {
        return super.getObjectById(taskId);
    }

    public List<DevelopTaskInfo> listIssues(Map<String, Object> filter, PageDesc pageDesc) {
        QueryAndNamedParams query = QueryUtils.translateQuery(ISSUE_LIST_SQL, filter);
        JSONArray rows = DatabaseOptUtils.listObjectsByNamedSqlAsJson(this,
            query.getQuery(), query.getParams(), pageDesc);
        return rows == null ? new ArrayList<>() : rows.toJavaList(DevelopTaskInfo.class);
    }

    public void updateIssue(DevelopTaskInfo issue) {
        super.updateObject(new String[]{"taskTitle", "taskContent", "taskClass", "taskPriority",
                "deadlineTime", "moduleId", "optMethod", "lastUpdateTime", "lastUpdator", "userCode"},
            issue);
    }

    public void updateIssueState(DevelopTaskInfo issue) {
        super.updateObject(new String[]{"taskState", "closeTime", "closedBy", "lastUpdateTime",
                "lastUpdator", "userCode"}, issue);
    }

    public void updateIssueAssignee(DevelopTaskInfo issue) {
        super.updateObject(new String[]{"taskOfficer", "assignTime", "lastUpdateTime",
                "lastUpdator", "userCode"}, issue);
    }

    public void updateIssueLabels(DevelopTaskInfo issue) {
        super.updateObject(new String[]{"issueLabels", "lastUpdateTime", "lastUpdator", "userCode"}, issue);
    }

    /**
     * 评论也是 Issue 活动，需同步主表的最近活动信息，供列表排序和索引查询使用。
     */
    public void updateIssueActivity(DevelopTaskInfo issue) {
        super.updateObject(new String[]{"lastUpdateTime", "lastUpdator", "userCode"}, issue);
    }

    public long countIssues(String topUnit, String applicationId, String taskState) {
        return NumberBaseOpt.castObjectToLong(DatabaseOptUtils.getScalarObjectQuery(this,
            "select count(1) from f_develop_task_info where TOP_UNIT = ? and APPLICATION_ID = ? and TASK_STATE = ?",
            new Object[]{topUnit, applicationId, taskState}), 0L);
    }

    public List<String> listIssueLabelStrings(String topUnit, String applicationId) {
        List<Object[]> rows = DatabaseOptUtils.listObjectsBySql(this,
            "select ISSUE_LABELS from f_develop_task_info where TOP_UNIT = ? and APPLICATION_ID = ? " +
                "and ISSUE_LABELS is not null and ISSUE_LABELS <> ''",
            new Object[]{topUnit, applicationId});
        List<String> labels = new ArrayList<>();
        if (rows != null) {
            for (Object[] row : rows) {
                if (row != null && row.length > 0 && row[0] != null) {
                    labels.add(String.valueOf(row[0]));
                }
            }
        }
        return labels;
    }
}
