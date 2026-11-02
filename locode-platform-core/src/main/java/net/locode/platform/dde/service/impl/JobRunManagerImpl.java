package net.locode.platform.dde.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.utils.DBType;
import net.locode.platform.dde.dao.JobRunDao;
import net.locode.platform.dde.engine.JobRunState;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.service.JobRunManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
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
    private static final int MAX_DEDUPE_LENGTH = 255;
    private static final int MAX_PROGRESS_CAS_RETRIES = 5;

    @Autowired
    private JobRunDao jobRunDao;

    @Override
    public JobRun createJobRun(String runId, String optApiId, String topUnit, String applicationId,
                               Date businessDate, String triggerType, String parentRunId, int retryAttempt,
                               Date nextRetryTime) {
        return createJobRun(runId, optApiId, topUnit, applicationId, businessDate, triggerType,
            parentRunId, retryAttempt, nextRetryTime, null, null);
    }

    @Override
    public JobRun createJobRun(String runId, String optApiId, String topUnit, String applicationId,
                               Date businessDate, String triggerType, String parentRunId, int retryAttempt,
                               Date nextRetryTime, String dedupeKey) {
        return createJobRun(runId, optApiId, topUnit, applicationId, businessDate, triggerType,
            parentRunId, retryAttempt, nextRetryTime, dedupeKey, null);
    }

    @Override
    public JobRun createJobRun(String runId, String optApiId, String topUnit, String applicationId,
                               Date businessDate, String triggerType, String parentRunId, int retryAttempt,
                               Date nextRetryTime, String dedupeKey, JSONObject initialProgress) {
        if (StringUtils.isBlank(optApiId)) {
            throw new IllegalArgumentException("optApiId 不能为空");
        }
        JobRun jobRun = new JobRun();
        String effectiveRunId = StringUtils.defaultIfBlank(runId, UuidOpt.getUuidAsString22());
        String effectiveDedupeKey = StringUtils.defaultIfBlank(dedupeKey,
            buildDedupeKey(optApiId, businessDate, triggerType, parentRunId, retryAttempt));
        if (effectiveDedupeKey.length() > MAX_DEDUPE_LENGTH) {
            throw new IllegalArgumentException("dedupeKey 长度不能超过 " + MAX_DEDUPE_LENGTH);
        }
        jobRun.setRunId(effectiveRunId);
        jobRun.setOptApiId(optApiId);
        jobRun.setDedupeKey(effectiveDedupeKey);
        jobRun.setTopUnit(topUnit);
        jobRun.setApplicationId(applicationId);
        jobRun.setBusinessDate(businessDate);
        jobRun.setJobState(JobRunState.PENDING.name());
        jobRun.setTriggerType(triggerType);
        jobRun.setParentRunId(parentRunId);
        jobRun.setRetryAttempt(retryAttempt);
        jobRun.setNextRetryTime(nextRetryTime);
        jobRun.setProgressJson(initialProgress == null ? null : initialProgress.toJSONString());
        Date now = DatetimeOpt.currentUtilDate();
        jobRun.setCreateTime(now);
        jobRun.setLastUpdateTime(now);
        // Preserve atomic insert-if-absent on each database, then read the existing run.
        DatabaseOptUtils.doExecuteSql(jobRunDao,
            "insert into F_DDE_JOB_RUN (RUN_ID, OPT_API_ID, DEDUPE_KEY, TOP_UNIT, APPLICATION_ID, "
                + "BUSINESS_DATE, JOB_STATE, TRIGGER_TYPE, PARENT_RUN_ID, RETRY_ATTEMPT, "
                + "NEXT_RETRY_TIME, PROGRESS_JSON, PROGRESS_VERSION, CREATE_TIME, LAST_UPDATE_TIME) "
                + "values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
                + (jobRunDao.getDBtype() == DBType.PostgreSql
                    ? "on conflict do nothing" : "on duplicate key update RUN_ID = RUN_ID"),
            new Object[]{ effectiveRunId, optApiId, effectiveDedupeKey, topUnit, applicationId,
                businessDate, JobRunState.PENDING.name(), triggerType, parentRunId, retryAttempt,
                nextRetryTime, jobRun.getProgressJson(), 0L, now, now });
        JobRun persisted = getByDedupeKey(effectiveDedupeKey);
        if (persisted == null) {
            // 仅用于兼容未启用 dedupe 列的旧库；正式 p8 结构必须能读回。
            persisted = jobRunDao.getObjectById(effectiveRunId);
        }
        if (persisted == null) {
            throw new IllegalStateException("JobRun insert 后无法读取实例: " + effectiveRunId);
        }
        return persisted;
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
        for (int attempt = 0; attempt < MAX_PROGRESS_CAS_RETRIES; attempt++) {
            ProgressSnapshot snapshot = getProgressSnapshot(runId);
            if (snapshot == null) {
                return;
            }
            int rows = DatabaseOptUtils.doExecuteSql(jobRunDao,
                "update F_DDE_JOB_RUN set PROGRESS_JSON = ?, PROGRESS_VERSION = ?, LAST_UPDATE_TIME = ? "
                    + "where RUN_ID = ? and PROGRESS_VERSION = ?",
                new Object[]{ json, snapshot.version + 1, DatetimeOpt.currentUtilDate(), runId,
                    snapshot.version });
            if (rows > 0) {
                return;
            }
        }
        throw new IllegalStateException("并发更新 JobRun progress 超过重试次数: " + runId);
    }

    @Override
    public void updateProgressValue(String runId, String key, String value) {
        if (StringUtils.isBlank(key)) {
            throw new IllegalArgumentException("progress key 不能为空");
        }
        for (int attempt = 0; attempt < MAX_PROGRESS_CAS_RETRIES; attempt++) {
            ProgressSnapshot snapshot = getProgressSnapshot(runId);
            if (snapshot == null) {
                return;
            }
            JSONObject progress = snapshot.json == null ? new JSONObject() : snapshot.json;
            putProgressValue(progress, key, value);
            int rows = DatabaseOptUtils.doExecuteSql(jobRunDao,
                "update F_DDE_JOB_RUN set PROGRESS_JSON = ?, PROGRESS_VERSION = ?, LAST_UPDATE_TIME = ? "
                    + "where RUN_ID = ? and PROGRESS_VERSION = ?",
                new Object[]{ progress.toJSONString(), snapshot.version + 1, DatetimeOpt.currentUtilDate(),
                    runId, snapshot.version });
            if (rows > 0) {
                return;
            }
        }
        throw new IllegalStateException("并发更新 JobRun progress 超过重试次数: " + runId);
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

    private ProgressSnapshot getProgressSnapshot(String runId) {
        JSONObject row = DatabaseOptUtils.getObjectBySqlAsJson(jobRunDao,
            "select PROGRESS_JSON, PROGRESS_VERSION from F_DDE_JOB_RUN where RUN_ID = ?",
            new Object[]{ runId });
        if (row == null) {
            return null;
        }
        String json = row.getString("progressJson");
        if (json == null) {
            json = row.getString("PROGRESS_JSON");
        }
        Long version = row.getLong("progressVersion");
        if (version == null) {
            version = row.getLong("PROGRESS_VERSION");
        }
        JSONObject parsed = StringUtils.isBlank(json) ? null : JSONObject.parseObject(json);
        return new ProgressSnapshot(version == null ? 0L : version, parsed);
    }

    private JobRun getByDedupeKey(String dedupeKey) {
        List<JobRun> runs = jobRunDao.listObjectsBySql(
            "select * from F_DDE_JOB_RUN where DEDUPE_KEY = ?", new Object[]{ dedupeKey });
        return runs == null || runs.isEmpty() ? null : runs.get(0);
    }

    private static String buildDedupeKey(String optApiId, Date businessDate, String triggerType,
                                         String parentRunId, int retryAttempt) {
        String date = businessDate == null ? "none" : Long.toString(businessDate.getTime());
        String parent = StringUtils.defaultString(parentRunId, "root");
        return optApiId + "|" + date + "|" + StringUtils.defaultString(triggerType, "MANUAL")
            + "|" + parent + "|" + retryAttempt;
    }

    private static void putProgressValue(JSONObject progress, String key, String value) {
        if (key.startsWith("variables.")) {
            JSONObject variables = progress.getJSONObject("variables");
            if (variables == null) {
                variables = new JSONObject();
                progress.put("variables", variables);
            }
            variables.put(key.substring("variables.".length()), value);
        } else {
            progress.put(key, value);
        }
    }

    private static final class ProgressSnapshot {
        private final long version;
        private final JSONObject json;

        private ProgressSnapshot(long version, JSONObject json) {
            this.version = version;
            this.json = json;
        }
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
    public boolean hasActive(String optApiId, String topUnit, String applicationId) {
        StringBuilder sql = new StringBuilder(
            "select count(*) from F_DDE_JOB_RUN where OPT_API_ID = ? and TOP_UNIT = ? "
                + "and JOB_STATE in (?, ?)");
        List<Object> params = new java.util.ArrayList<>();
        params.add(optApiId);
        params.add(topUnit);
        params.add(JobRunState.PENDING.name());
        params.add(JobRunState.RUNNING.name());
        if (StringUtils.isNotBlank(applicationId)) {
            sql.append(" and APPLICATION_ID = ?");
            params.add(applicationId);
        }
        Object obj = DatabaseOptUtils.getScalarObjectQuery(jobRunDao, sql.toString(), params.toArray());
        return obj instanceof Number n && n.intValue() > 0;
    }

    @Override
    public JobRun createRerunIfNoActive(String optApiId, String topUnit, String applicationId,
                                        Date businessDate, String sourceRunId, String runId,
                                        String dedupeKey) {
        if (StringUtils.isBlank(sourceRunId) || StringUtils.isBlank(runId)
            || StringUtils.isBlank(dedupeKey)) {
            throw new IllegalArgumentException("rerun 锁定参数不能为空");
        }
        if (jobRunDao.getDataSource() == null) {
            throw new IllegalStateException("JobRunDao 未配置数据源");
        }
        String lockSql = "select JOB_STATE from F_DDE_JOB_RUN where RUN_ID = ? for update";
        String activeSql = "select count(*) from F_DDE_JOB_RUN where OPT_API_ID = ? "
            + "and TOP_UNIT = ? and APPLICATION_ID <=> ? and JOB_STATE in (?, ?)";
        String insertSql = "insert into F_DDE_JOB_RUN (RUN_ID, OPT_API_ID, DEDUPE_KEY, TOP_UNIT, "
            + "APPLICATION_ID, BUSINESS_DATE, JOB_STATE, TRIGGER_TYPE, PARENT_RUN_ID, "
            + "RETRY_ATTEMPT, NEXT_RETRY_TIME, PROGRESS_JSON, PROGRESS_VERSION, CREATE_TIME, "
            + "LAST_UPDATE_TIME) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
        Date now = DatetimeOpt.currentUtilDate();
        try (Connection connection = jobRunDao.getDataSource().getConnection()) {
            boolean previousAutoCommit = connection.getAutoCommit();
            connection.setAutoCommit(false);
            try {
                String sourceState;
                try (PreparedStatement statement = connection.prepareStatement(lockSql)) {
                    statement.setString(1, sourceRunId);
                    try (ResultSet resultSet = statement.executeQuery()) {
                        if (!resultSet.next()) {
                            throw new IllegalArgumentException("源作业实例不存在: " + sourceRunId);
                        }
                        sourceState = resultSet.getString(1);
                    }
                }
                if (!JobRunState.SUCCESS.name().equals(sourceState)
                    && !JobRunState.FAILED.name().equals(sourceState)
                    && !JobRunState.CANCELLED.name().equals(sourceState)) {
                    connection.rollback();
                    return null;
                }

                try (PreparedStatement statement = connection.prepareStatement(activeSql)) {
                    statement.setString(1, optApiId);
                    statement.setString(2, topUnit);
                    statement.setString(3, applicationId);
                    statement.setString(4, JobRunState.PENDING.name());
                    statement.setString(5, JobRunState.RUNNING.name());
                    try (ResultSet resultSet = statement.executeQuery()) {
                        resultSet.next();
                        if (resultSet.getLong(1) > 0) {
                            connection.rollback();
                            return null;
                        }
                    }
                }

                try (PreparedStatement statement = connection.prepareStatement(insertSql)) {
                    statement.setString(1, runId);
                    statement.setString(2, optApiId);
                    statement.setString(3, dedupeKey);
                    statement.setString(4, topUnit);
                    statement.setString(5, applicationId);
                    statement.setDate(6, businessDate == null ? null : new java.sql.Date(businessDate.getTime()));
                    statement.setString(7, JobRunState.PENDING.name());
                    statement.setString(8, "MANUAL");
                    statement.setString(9, null);
                    statement.setInt(10, 0);
                    statement.setTimestamp(11, null);
                    statement.setString(12, null);
                    statement.setLong(13, 0L);
                    statement.setTimestamp(14, new java.sql.Timestamp(now.getTime()));
                    statement.setTimestamp(15, new java.sql.Timestamp(now.getTime()));
                    statement.executeUpdate();
                }
                connection.commit();
            } catch (Exception exception) {
                try {
                    connection.rollback();
                } catch (Exception rollbackException) {
                    exception.addSuppressed(rollbackException);
                }
                if (exception instanceof RuntimeException runtimeException) {
                    throw runtimeException;
                }
                throw new IllegalStateException("rerun 原子创建失败", exception);
            } finally {
                connection.setAutoCommit(previousAutoCommit);
            }
        } catch (RuntimeException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new IllegalStateException("rerun 原子创建失败", exception);
        }
        return getJobRun(runId);
    }

    @Override
    public JobRun findLatestRun(String optApiId, Date businessDate, String topUnit, String applicationId) {
        StringBuilder sql = new StringBuilder(
            "select * from F_DDE_JOB_RUN where OPT_API_ID = ? and TOP_UNIT = ?");
        List<Object> params = new java.util.ArrayList<>();
        params.add(optApiId);
        params.add(topUnit);
        if (businessDate != null) {
            sql.append(" and BUSINESS_DATE = ?");
            params.add(businessDate);
        }
        if (StringUtils.isNotBlank(applicationId)) {
            sql.append(" and APPLICATION_ID = ?");
            params.add(applicationId);
        }
        sql.append(" order by CREATE_TIME desc limit 1");
        List<JobRun> runs = jobRunDao.listObjectsBySql(sql.toString(), params.toArray());
        return runs == null || runs.isEmpty() ? null : runs.get(0);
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
    public boolean hasSuccessRun(String optApiId, Date businessDate, String topUnit) {
        String sql = businessDate == null
            ? "select count(*) from F_DDE_JOB_RUN where OPT_API_ID = ? and TOP_UNIT = ? and JOB_STATE = ?"
            : "select count(*) from F_DDE_JOB_RUN where OPT_API_ID = ? and TOP_UNIT = ? "
                + "and BUSINESS_DATE = ? and JOB_STATE = ?";
        Object[] params = businessDate == null
            ? new Object[]{ optApiId, topUnit, JobRunState.SUCCESS.name() }
            : new Object[]{ optApiId, topUnit, businessDate, JobRunState.SUCCESS.name() };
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
