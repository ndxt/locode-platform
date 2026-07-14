package net.locode.platform.pm.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.pm.po.DevelopTaskLog;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("developTaskLogDao")
public class DevelopTaskLogDao extends BaseDaoImpl<DevelopTaskLog, String> {

    public void saveIssueComment(DevelopTaskLog comment) {
        super.saveNewObject(comment);
    }

    public List<DevelopTaskLog> listIssueComments(String taskId, PageDesc pageDesc) {
        return super.listObjectsByProperties(CollectionsOpt.createHashMap(
            "taskId", taskId, "logType", DevelopTaskLog.LOG_TYPE_ISSUE_COMMENT,
            "orderBy", "logTime asc"), pageDesc);
    }
}
