package net.locode.platform.pm.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.pm.po.DevelopTaskLog;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("developTaskLogDao")
public class DevelopTaskLogDao extends BaseDaoImpl<DevelopTaskLog, String> {

    public void deleteIssueLogs(String taskId, String topUnit, String applicationId) {
        DatabaseOptUtils.doExecuteSql(this,
            "delete from f_develop_task_log where TASK_ID = ? and TOP_UNIT = ? and APPLICATION_ID = ?",
            new Object[]{taskId, topUnit, applicationId});
    }

    public void saveIssueComment(DevelopTaskLog comment) {
        super.saveNewObject(comment);
    }

    public List<DevelopTaskLog> listIssueComments(String taskId, PageDesc pageDesc) {
        return super.listObjectsByProperties(CollectionsOpt.createHashMap(
            "taskId", taskId, "logType", DevelopTaskLog.LOG_TYPE_ISSUE_COMMENT,
            "orderBy", "logTime asc"), pageDesc);
    }

    public int countIssueComments(String taskId) {
        return NumberBaseOpt.castObjectToInteger(DatabaseOptUtils.getScalarObjectQuery(this,
            "select count(1) from f_develop_task_log where TASK_ID = ? and LOG_TYPE = ?",
            new Object[]{taskId, DevelopTaskLog.LOG_TYPE_ISSUE_COMMENT}), 0);
    }

    public void saveIssueMetadata(DevelopTaskLog metadata) {
        super.saveNewObject(metadata);
    }

    public void updateIssueMetadata(DevelopTaskLog metadata) {
        super.updateObject(new String[]{"logContent", "logTime", "userCode"}, metadata);
    }

    public List<DevelopTaskLog> listIssueMetadata(String taskId) {
        return super.listObjectsByProperties(CollectionsOpt.createHashMap(
            "taskId", taskId, "logType", DevelopTaskLog.LOG_TYPE_ISSUE_METADATA,
            "orderBy", "logTime desc,logId desc"));
    }

    public List<DevelopTaskLog> listIssueMetadata(String topUnit, String applicationId) {
        return super.listObjectsByProperties(CollectionsOpt.createHashMap(
            "topUnit", topUnit, "applicationId", applicationId,
            "logType", DevelopTaskLog.LOG_TYPE_ISSUE_METADATA,
            "orderBy", "taskId,logTime desc,logId desc"));
    }
}
