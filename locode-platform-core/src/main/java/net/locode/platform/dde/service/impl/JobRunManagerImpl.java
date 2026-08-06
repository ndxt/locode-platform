package net.locode.platform.dde.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.dao.JobRunDao;
import net.locode.platform.dde.engine.JobRunState;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.service.JobRunManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 作业运行实例管理实现。
 *
 * <p>状态流转用位置参数 SQL 原子更新并校验前置状态（如 PENDING→RUNNING→SUCCESS），
 * 避免并发覆盖 PROGRESS_JSON；进度更新独立于状态，供 jobContext 算子与断点续跑使用。</p>
 */
@Service
public class JobRunManagerImpl implements JobRunManager {

    private static final int MAX_ERROR_LENGTH = 1024;

    @Autowired
    private JobRunDao jobRunDao;

    @Override
    public JobRun createJobRun(String runId, String optApiId, String topUnit, String applicationId,
                               Date businessDate, String triggerType, String parentRunId, int retryAttempt,
                               Date nextRetryTime) {
        JobRun jobRun = new JobRun();
        if (StringUtils.isNotBlank(runId)) {
            jobRun.setRunId(runId);
        }
        jobRun.setOptApiId(optApiId);
        jobRun.setTopUnit(topUnit);
        jobRun.setApplicationId(applicationId);
        jobRun.setBusinessDate(businessDate);
        jobRun.setJobState(JobRunState.PENDING.name());
        jobRun.setTriggerType(triggerType);
        jobRun.setParentRunId(parentRunId);
        jobRun.setRetryAttempt(retryAttempt);
        jobRun.setNextRetryTime(nextRetryTime);
        Date now = DatetimeOpt.currentUtilDate();
        jobRun.setCreateTime(now);
        jobRun.setLastUpdateTime(now);
        jobRunDao.saveNewObject(jobRun);
        return jobRun;
    }

    @Override
    public JobRun getJobRun(String runId) {
        return jobRunDao.getObjectById(runId);
    }

    @Override
    public boolean markRunning(String runId) {
        Date now = DatetimeOpt.currentUtilDate();
        int rows = DatabaseOptUtils.doExecuteSql(jobRunDao,
            "update F_DDE_JOB_RUN set JOB_STATE = ?, BEGIN_TIME = ?, LAST_UPDATE_TIME = ? "
                + "where RUN_ID = ? and JOB_STATE = ?",
            new Object[]{ JobRunState.RUNNING.name(), now, now, runId, JobRunState.PENDING.name() });
        return rows > 0;
    }

    @Override
    public void markSuccess(String runId) {
        Date now = DatetimeOpt.currentUtilDate();
        DatabaseOptUtils.doExecuteSql(jobRunDao,
            "update F_DDE_JOB_RUN set JOB_STATE = ?, END_TIME = ?, ERROR_MESSAGE = null, LAST_UPDATE_TIME = ? "
                + "where RUN_ID = ? and JOB_STATE = ?",
            new Object[]{ JobRunState.SUCCESS.name(), now, now, runId, JobRunState.RUNNING.name() });
    }

    @Override
    public void markFailed(String runId, String errorMessage) {
        Date now = DatetimeOpt.currentUtilDate();
        DatabaseOptUtils.doExecuteSql(jobRunDao,
            "update F_DDE_JOB_RUN set JOB_STATE = ?, END_TIME = ?, ERROR_MESSAGE = ?, LAST_UPDATE_TIME = ? "
                + "where RUN_ID = ? and JOB_STATE in (?, ?)",
            new Object[]{ JobRunState.FAILED.name(), now, truncate(errorMessage), now, runId,
                JobRunState.PENDING.name(), JobRunState.RUNNING.name() });
    }

    @Override
    public void markCancelled(String runId) {
        Date now = DatetimeOpt.currentUtilDate();
        DatabaseOptUtils.doExecuteSql(jobRunDao,
            "update F_DDE_JOB_RUN set JOB_STATE = ?, END_TIME = ?, LAST_UPDATE_TIME = ? "
                + "where RUN_ID = ? and JOB_STATE in (?, ?)",
            new Object[]{ JobRunState.CANCELLED.name(), now, now, runId,
                JobRunState.PENDING.name(), JobRunState.RUNNING.name() });
    }

    @Override
    public void updateProgress(String runId, JSONObject progress) {
        String json = progress == null ? null : progress.toJSONString();
        DatabaseOptUtils.doExecuteSql(jobRunDao,
            "update F_DDE_JOB_RUN set PROGRESS_JSON = ?, LAST_UPDATE_TIME = ? where RUN_ID = ?",
            new Object[]{ json, DatetimeOpt.currentUtilDate(), runId });
    }

    @Override
    public JSONObject getProgress(String runId) {
        Object obj = DatabaseOptUtils.getScalarObjectQuery(jobRunDao,
            "select PROGRESS_JSON from F_DDE_JOB_RUN where RUN_ID = ?", new Object[]{ runId });
        if (obj == null) {
            return null;
        }
        String json = obj.toString();
        return StringUtils.isBlank(json) ? null : JSONObject.parseObject(json);
    }

    @Override
    public List<JobRun> listByOptApiId(String optApiId) {
        Map<String, Object> filter = new HashMap<>(2);
        filter.put("optApiId", optApiId);
        return jobRunDao.listObjectsByProperties(filter);
    }

    @Override
    public List<JobRun> listDownstream(String parentRunId) {
        Map<String, Object> filter = new HashMap<>(2);
        filter.put("parentRunId", parentRunId);
        return jobRunDao.listObjectsByProperties(filter);
    }

    @Override
    public List<JobRun> listByTopUnitAndState(String topUnit, String state) {
        Map<String, Object> filter = new HashMap<>(4);
        filter.put("topUnit", topUnit);
        filter.put("jobState", state);
        return jobRunDao.listObjectsByProperties(filter);
    }

    @Override
    public List<JobRun> listByState(String state) {
        Map<String, Object> filter = new HashMap<>(2);
        filter.put("jobState", state);
        return jobRunDao.listObjectsByProperties(filter);
    }

    @Override
    public List<JobRun> listPendingDue() {
        return jobRunDao.listObjectsBySql(
            "select * from F_DDE_JOB_RUN where JOB_STATE = ? "
                + "and (NEXT_RETRY_TIME is null or NEXT_RETRY_TIME <= ?) order by CREATE_TIME",
            new Object[]{ JobRunState.PENDING.name(), DatetimeOpt.currentUtilDate() });
    }

    @Override
    public void deleteJobRun(String runId) {
        jobRunDao.deleteObjectById(runId);
    }

    @Override
    public boolean hasActive(String optApiId) {
        Object obj = DatabaseOptUtils.getScalarObjectQuery(jobRunDao,
            "select count(*) from F_DDE_JOB_RUN where OPT_API_ID = ? and JOB_STATE in (?, ?)",
            new Object[]{ optApiId, JobRunState.PENDING.name(), JobRunState.RUNNING.name() });
        return obj instanceof Number n && n.intValue() > 0;
    }

    @Override
    public boolean hasSuccessRun(String optApiId, Date businessDate) {
        String sql = businessDate == null
            ? "select count(*) from F_DDE_JOB_RUN where OPT_API_ID = ? and JOB_STATE = ?"
            : "select count(*) from F_DDE_JOB_RUN where OPT_API_ID = ? and BUSINESS_DATE = ? and JOB_STATE = ?";
        Object[] params = businessDate == null
            ? new Object[]{ optApiId, JobRunState.SUCCESS.name() }
            : new Object[]{ optApiId, businessDate, JobRunState.SUCCESS.name() };
        Object obj = DatabaseOptUtils.getScalarObjectQuery(jobRunDao, sql, params);
        return obj instanceof Number n && n.intValue() > 0;
    }

    @Override
    public List<JobRun> listJobRuns(Map<String, Object> filter, PageDesc pageDesc) {
        return jobRunDao.listObjectsByProperties(filter, pageDesc);
    }

    private static String truncate(String message) {
        if (message == null) {
            return null;
        }
        return message.length() > MAX_ERROR_LENGTH ? message.substring(0, MAX_ERROR_LENGTH) : message;
    }
}
