package net.locode.platform.dde.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.engine.BusinessDateResolver;
import net.locode.platform.dde.engine.JobRunState;
import net.locode.platform.dde.engine.JobTriggerType;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.service.JobOrchestrationService;
import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/** JobOrchestrationService 的 core 实现。 */
@Service
public class JobOrchestrationServiceImpl implements JobOrchestrationService {

    private static final Pattern VARIABLE_KEY = Pattern.compile("[A-Za-z0-9_][A-Za-z0-9_.-]*");
    private static final Pattern SENSITIVE_KEY = Pattern.compile("(?i).*(password|passwd|secret|token|credential|private.?key).*");
    private static final Set<String> ALLOWED_SUBMIT_TRIGGERS = Set.of("MANUAL", "UPSTREAM");
    private static final Set<String> ALLOWED_INTERNAL_TRIGGERS = Set.of("BACKFILL");
    private static final Set<String> ALLOWED_STATES = Set.of("PENDING", "RUNNING", "SUCCESS", "FAILED", "CANCELLED");
    private static final Set<String> ALLOWED_TRIGGER_TYPES = Set.of("CRON", "MANUAL", "UPSTREAM", "BACKFILL", "RETRY");

    @Autowired
    private JobRunManager jobRunManager;

    @Autowired
    private OptApiInfoDao optApiInfoDao;

    @Autowired
    private BusinessDateResolver businessDateResolver;

    /** rerun 按 (optApiId, topUnit) 串行化，避免同一 JVM 内活动检查与创建之间的 TOCTOU。 */
    private final Map<String, Object> rerunLocks = new ConcurrentHashMap<>();

    @Override
    public OptApiInfo requireRunnableApi(String optApiId, String topUnit, String applicationId) {
        if (StringUtils.isBlank(optApiId)) {
            throw invalid("optApiId 不能为空");
        }
        OptApiInfo api = optApiInfoDao.getObjectById(optApiId.trim());
        if (api == null || !api.canRunAsNormal()) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                "作业不存在或已禁用: " + optApiId);
        }
        // Controller 先取目标 API 再做 SecurityMetadata 校验；此处允许其传入空 scope。
        // DDE hub/服务调用必须提供当前 topUnit，届时会严格执行租户/应用隔离。
        if (StringUtils.isNotBlank(topUnit) || StringUtils.isNotBlank(applicationId)) {
            assertScope(api.getTopUnit(), api.getApplicationId(), topUnit, applicationId, false);
        }
        return api;
    }

    @Override
    public Submission submitPending(String optApiId, String topUnit, String applicationId,
                                    String parentRunId, SubmitSpec spec) {
        if (spec == null) {
            throw invalid("提交参数不能为空");
        }
        return createPending(optApiId, topUnit, applicationId, parentRunId, spec, false);
    }

    @Override
    public int submitBackfill(String optApiId, String topUnit, String applicationId,
                              Date startDate, Date endDate) {
        if (startDate == null || endDate == null) {
            throw invalid("补数据需要 startDate 和 endDate");
        }
        Date day = businessDateResolver.truncateToDay(startDate);
        Date end = businessDateResolver.truncateToDay(endDate);
        if (day == null || end == null || day.after(end)) {
            throw invalid("startDate 不能晚于 endDate");
        }
        int count = 0;
        while (!day.after(end)) {
            createPending(optApiId, topUnit, applicationId, null,
                new SubmitSpec(day, JobTriggerType.BACKFILL.name(), null, null), true);
            day = businessDateResolver.addDays(day, 1);
            count++;
        }
        return count;
    }

    @Override
    public DependencyResult checkDependency(String topUnit, String applicationId,
                                            DependencySpec spec) {
        requireTenant(topUnit);
        if (spec == null || spec.upstreamJobIds() == null || spec.upstreamJobIds().isEmpty()) {
            throw invalid("upstreamJobIds 不能为空");
        }
        List<String> ids = normalizeIds(spec.upstreamJobIds());
        if (ids.size() > MAX_DEPENDENCIES) {
            throw invalid("upstreamJobIds 最多支持 " + MAX_DEPENDENCIES + " 个");
        }
        boolean requireAll = spec.requireAll();
        boolean failOnError = spec.failOnUpstreamError();
        List<DependencyItem> items = new ArrayList<>(ids.size());
        boolean anyReady = false;
        boolean allReady = true;
        boolean hasFailure = false;
        boolean hasNotFound = false;
        for (String id : ids) {
            OptApiInfo api = requireRunnableApi(id, topUnit, applicationId);
            Date expectedDate = spec.businessDate() == null ? null
                : businessDateResolver.truncateToDay(spec.businessDate());
            JobRun latest = jobRunManager.findLatestRun(id, expectedDate, api.getTopUnit(),
                applicationId == null ? null : api.getApplicationId());
            if (latest == null && expectedDate != null) {
                // 指定业务日期未命中时回退查任意日期，用于区分"从未运行"(NOT_FOUND)
                // 与"该日期尚未就绪但其它日期已运行"(BLOCKED)，避免把未就绪误报为不存在。
                latest = jobRunManager.findLatestRun(id, null, api.getTopUnit(),
                    applicationId == null ? null : api.getApplicationId());
            }
            if (latest == null) {
                // 上游从未运行过任何实例，才是真正的 NOT_FOUND。
                hasNotFound = true;
                allReady = false;
                items.add(new DependencyItem(id, null, null, null));
                continue;
            }
            boolean dateMatches = expectedDate == null
                || sameBusinessDay(latest.getBusinessDate(), expectedDate);
            String state = latest.getJobState();
            boolean success = dateMatches && JobRunState.SUCCESS.name().equals(state);
            anyReady |= success;
            allReady &= success;
            if (dateMatches && (JobRunState.FAILED.name().equals(state)
                || JobRunState.CANCELLED.name().equals(state))) {
                hasFailure = true;
                allReady = false;
            }
            // dateMatches == false（其它日期运行过、指定日期未就绪）：不记 NOT_FOUND，
            // 仅 allReady=false 使整体落在 BLOCKED，让 wait 模式继续等待而非误报 NOT_FOUND。
            items.add(new DependencyItem(id, latest.getRunId(), dateMatches ? state : null,
                latest.getBusinessDate()));
        }
        String status;
        if (hasFailure) {
            status = "FAILED";
        } else if (requireAll ? allReady : anyReady) {
            status = "READY";
        } else if (hasNotFound) {
            status = "NOT_FOUND";
        } else {
            status = "BLOCKED";
        }
        return new DependencyResult(status, items);
    }

    @Override
    public QueryResult queryRuns(String topUnit, String applicationId, QuerySpec spec,
                                 PageDesc pageDesc) {
        requireTenant(topUnit);
        QuerySpec effective = spec == null
            ? new QuerySpec(null, null, null, Collections.emptyList(), Collections.emptyList(), false)
            : spec;
        List<String> states = normalizeWhitelist(effective.jobStates(), ALLOWED_STATES, "jobState");
        List<String> triggers = normalizeWhitelist(effective.triggerTypes(), ALLOWED_TRIGGER_TYPES, "triggerType");
        PageDesc page = pageDesc == null ? new PageDesc(1, DEFAULT_PAGE_SIZE) : pageDesc;
        sanitizePage(page);

        if (StringUtils.isNotBlank(effective.runId())) {
            JobRun exact = jobRunManager.getJobRun(effective.runId().trim());
            if (exact == null || !isInScope(exact.getTopUnit(), exact.getApplicationId(), topUnit, applicationId)) {
                return new QueryResult(Collections.emptyList(), 0, true, page.getPageNo(), page.getPageSize(), false);
            }
            if (StringUtils.isNotBlank(effective.optApiId())
                && !effective.optApiId().equals(exact.getOptApiId())) {
                return new QueryResult(Collections.emptyList(), 0, true, page.getPageNo(), page.getPageSize(), false);
            }
            if (effective.businessDate() != null
                && !sameBusinessDay(exact.getBusinessDate(), businessDateResolver.truncateToDay(effective.businessDate()))) {
                return new QueryResult(Collections.emptyList(), 0, true, page.getPageNo(), page.getPageSize(), false);
            }
            List<JobRun> exactList = List.of(copyForQuery(exact, effective.includeProgress()));
            return new QueryResult(exactList, 1, false, page.getPageNo(), page.getPageSize(), false);
        }

        Map<String, Object> filter = new LinkedHashMap<>();
        filter.put("topUnit", topUnit);
        if (StringUtils.isNotBlank(applicationId)) {
            filter.put("applicationId", applicationId);
        }
        if (StringUtils.isNotBlank(effective.optApiId())) {
            filter.put("optApiId", effective.optApiId().trim());
        }
        if (effective.businessDate() != null) {
            filter.put("businessDate", businessDateResolver.truncateToDay(effective.businessDate()));
        }
        if (!states.isEmpty()) {
            filter.put("jobState", states);
        }
        if (!triggers.isEmpty()) {
            filter.put("triggerType", triggers);
        }
        List<JobRun> queried = jobRunManager.listJobRuns(filter, page);
        List<JobRun> safeRuns = queried == null ? Collections.emptyList() : queried.stream()
            .map(run -> copyForQuery(run, effective.includeProgress()))
            .toList();
        int total = page.getTotalRows();
        boolean hasMore = page.getPageNo() > 0 && page.getPageSize() > 0
            && page.getPageNo() * page.getPageSize() < total;
        return new QueryResult(safeRuns, total, false, page.getPageNo(), page.getPageSize(), hasMore);
    }

    @Override
    public ControlResult cancel(String runId, String topUnit, String applicationId) {
        JobRun run = requireScopedRun(runId, topUnit, applicationId);
        if (run.getJobState() == null) {
            throw invalid("作业实例状态为空: " + runId);
        }
        if (JobRunState.valueOf(run.getJobState()).isTerminal()) {
            return new ControlResult(copyForQuery(run, true), true);
        }
        jobRunManager.markCancelled(runId);
        JobRun latest = jobRunManager.getJobRun(runId);
        return new ControlResult(copyForQuery(latest == null ? run : latest, true),
            latest != null && latest.getJobState() != null
                && JobRunState.valueOf(latest.getJobState()).isTerminal()
                && !JobRunState.CANCELLED.name().equals(latest.getJobState()));
    }

    @Override
    public JobRun rerun(String runId, String topUnit, String applicationId) {
        JobRun original = requireScopedRun(runId, topUnit, applicationId);
        if (original.getJobState() == null || !JobRunState.valueOf(original.getJobState()).isTerminal()) {
            throw invalid("只有终态作业实例允许重跑: " + runId);
        }
        String applicationScope = applicationId == null ? null : original.getApplicationId();
        // 同进程内按 (optApiId, topUnit) 串行化"活动检查 + 创建"，消除 TOCTOU 窗口。
        // 跨进程（主 API 与 agent 同时 rerun 同一终态实例，且在 agent 抢占新 PENDING 之前）的极窄窗口
        // 仍需目标作业幂等写入兜底；彻底消除需为 F_DDE_JOB_RUN 增加"活动实例唯一"约束（另立）。
        Object lock = rerunLocks.computeIfAbsent(
            original.getOptApiId() + "|" + original.getTopUnit(), k -> new Object());
        synchronized (lock) {
            if (jobRunManager.hasActive(original.getOptApiId(), original.getTopUnit(), applicationScope)) {
                throw invalid("作业已有运行中/待执行实例: " + original.getOptApiId());
            }
            OptApiInfo api = requireRunnableApi(original.getOptApiId(), topUnit, applicationId);
            Submission submission = createPending(api.getOptApiId(), api.getTopUnit(),
                api.getApplicationId(), null,
                new SubmitSpec(original.getBusinessDate(), JobTriggerType.MANUAL.name(), null,
                    "rerun-" + UuidOpt.getUuidAsString22()), false);
            return submission.run();
        }
    }

    private Submission createPending(String optApiId, String topUnit, String applicationId,
                                     String parentRunId, SubmitSpec spec, boolean internalTrigger) {
        OptApiInfo api = requireRunnableApi(optApiId, topUnit, applicationId);
        String trigger = spec.triggerType().toUpperCase(Locale.ROOT);
        boolean allowed = ALLOWED_SUBMIT_TRIGGERS.contains(trigger)
            || (internalTrigger && ALLOWED_INTERNAL_TRIGGERS.contains(trigger));
        if (!allowed) {
            throw invalid("triggerType 只支持 MANUAL/UPSTREAM；内部补数使用 BACKFILL");
        }
        Date businessDate = spec.businessDate() == null
            ? businessDateResolver.resolve(net.locode.platform.dde.engine.JobConfig.fromExtProps(api.getExtProps()), new Date())
            : businessDateResolver.truncateToDay(spec.businessDate());
        if (businessDate == null) {
            throw invalid("businessDate 无法解析");
        }
        String effectiveParent = StringUtils.trimToNull(parentRunId);
        if ("UPSTREAM".equals(trigger)) {
            if (effectiveParent == null) {
                throw invalid("UPSTREAM 提交必须有当前 parentRunId");
            }
            JobRun parent = jobRunManager.getJobRun(effectiveParent);
            if (parent == null || !isInScope(parent.getTopUnit(), parent.getApplicationId(), api.getTopUnit(), api.getApplicationId())) {
                throw scopeError();
            }
        }
        JSONObject initialProgress = normalizeVariables(spec.variables());
        String requestedRunId = UuidOpt.getUuidAsString22();
        String dedupeKey = buildRequestDedupeKey(api, businessDate, trigger, effectiveParent,
            spec.requestKey());
        JobRun run = jobRunManager.createJobRun(requestedRunId, api.getOptApiId(), api.getTopUnit(),
            api.getApplicationId(), businessDate, trigger, effectiveParent, 0, null,
            dedupeKey, initialProgress);
        if (run == null) {
            throw new IllegalStateException("JobRun 创建失败");
        }
        return new Submission(run, !requestedRunId.equals(run.getRunId()));
    }

    private JSONObject normalizeVariables(JSONObject variables) {
        if (variables == null || variables.isEmpty()) {
            return null;
        }
        if (variables.size() > MAX_VARIABLES) {
            throw invalid("variables 最多支持 " + MAX_VARIABLES + " 个键");
        }
        JSONObject safeVariables = new JSONObject(new LinkedHashMap<>());
        for (Map.Entry<String, Object> entry : variables.entrySet()) {
            String key = entry.getKey();
            if (StringUtils.isBlank(key) || !VARIABLE_KEY.matcher(key).matches() || SENSITIVE_KEY.matcher(key).matches()) {
                throw invalid("variables 含有非法或敏感键: " + key);
            }
            Object value = entry.getValue();
            safeVariables.put(key, value == null || value instanceof String || value instanceof Number
                || value instanceof Boolean ? value == null ? null : String.valueOf(value) : JSON.toJSONString(value));
        }
        JSONObject progress = new JSONObject(new LinkedHashMap<>());
        progress.put("variables", safeVariables);
        if (JSON.toJSONBytes(progress).length > MAX_VARIABLE_BYTES) {
            throw invalid("variables 总大小不能超过 " + MAX_VARIABLE_BYTES + " 字节");
        }
        return progress;
    }

    private String buildRequestDedupeKey(OptApiInfo api, Date businessDate, String trigger,
                                         String parentRunId, String requestKey) {
        String key = StringUtils.trimToNull(requestKey);
        if (key == null) {
            return null;
        }
        if (key.length() > MAX_REQUEST_KEY_LENGTH) {
            throw invalid("requestKey 长度不能超过 " + MAX_REQUEST_KEY_LENGTH);
        }
        String date = businessDate == null ? "none" : Long.toString(businessDate.getTime());
        String result = api.getTopUnit() + "|" + api.getOptApiId() + "|" + trigger + "|"
            + date + "|" + StringUtils.defaultString(parentRunId, "root") + "|request=" + key;
        if (result.length() > 255) {
            throw invalid("requestKey 组合后的 dedupeKey 超过 255 字符");
        }
        return result;
    }

    private JobRun requireScopedRun(String runId, String topUnit, String applicationId) {
        if (StringUtils.isBlank(runId)) {
            throw invalid("runId 不能为空");
        }
        JobRun run = jobRunManager.getJobRun(runId.trim());
        if (run == null || !isInScope(run.getTopUnit(), run.getApplicationId(), topUnit, applicationId)) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "作业实例不存在: " + runId);
        }
        return run;
    }

    private static List<String> normalizeIds(List<String> ids) {
        LinkedHashSet<String> unique = new LinkedHashSet<>();
        for (String id : ids) {
            if (StringUtils.isNotBlank(id)) {
                unique.add(id.trim());
            }
        }
        return new ArrayList<>(unique);
    }

    private static List<String> normalizeWhitelist(List<String> values, Set<String> allowed, String field) {
        if (values == null || values.isEmpty()) {
            return Collections.emptyList();
        }
        List<String> result = new ArrayList<>();
        for (String value : values) {
            if (StringUtils.isBlank(value)) {
                continue;
            }
            String normalized = value.trim().toUpperCase(Locale.ROOT);
            if (!allowed.contains(normalized)) {
                throw invalid(field + " 不在允许白名单中: " + value);
            }
            if (!result.contains(normalized)) {
                result.add(normalized);
            }
        }
        return result;
    }

    private static void sanitizePage(PageDesc page) {
        if (page.getPageNo() < 1) {
            page.setPageNo(1);
        }
        if (page.getPageSize() < 1) {
            page.setPageSize(DEFAULT_PAGE_SIZE);
        } else if (page.getPageSize() > MAX_PAGE_SIZE) {
            page.setPageSize(MAX_PAGE_SIZE);
        }
    }

    private JobRun copyForQuery(JobRun source, boolean includeProgress) {
        if (source == null) {
            return null;
        }
        JobRun copy = new JobRun();
        copy.setRunId(source.getRunId());
        copy.setOptApiId(source.getOptApiId());
        copy.setDedupeKey(source.getDedupeKey());
        copy.setTopUnit(source.getTopUnit());
        copy.setApplicationId(source.getApplicationId());
        copy.setBusinessDate(copyDate(source.getBusinessDate()));
        copy.setJobState(source.getJobState());
        copy.setTriggerType(source.getTriggerType());
        copy.setParentRunId(source.getParentRunId());
        copy.setRetryAttempt(source.getRetryAttempt());
        copy.setNextRetryTime(copyDate(source.getNextRetryTime()));
        String progress = includeProgress ? source.getProgressJson() : null;
        copy.setProgressJson(progress == null || progress.length() <= MAX_PROGRESS_BYTES
            ? progress : progress.substring(0, MAX_PROGRESS_BYTES));
        copy.setProgressVersion(source.getProgressVersion());
        copy.setErrorMessage(source.getErrorMessage());
        copy.setBeginTime(copyDate(source.getBeginTime()));
        copy.setEndTime(copyDate(source.getEndTime()));
        copy.setCreateTime(copyDate(source.getCreateTime()));
        copy.setLastUpdateTime(copyDate(source.getLastUpdateTime()));
        return copy;
    }

    private static Date copyDate(Date date) {
        return date == null ? null : new Date(date.getTime());
    }

    private boolean sameBusinessDay(Date left, Date right) {
        if (left == null || right == null) {
            return left == right;
        }
        Date l = businessDateResolver.truncateToDay(left);
        Date r = businessDateResolver.truncateToDay(right);
        return l != null && l.equals(r);
    }

    private static boolean isInScope(String resourceTopUnit, String resourceApplication,
                                     String currentTopUnit, String currentApplication) {
        if (StringUtils.isBlank(currentTopUnit) || !StringUtils.equals(resourceTopUnit, currentTopUnit)) {
            return false;
        }
        return StringUtils.isBlank(currentApplication) || StringUtils.equals(resourceApplication, currentApplication);
    }

    private static void assertScope(String resourceTopUnit, String resourceApplication,
                                    String currentTopUnit, String currentApplication, boolean notFound) {
        if (!isInScope(resourceTopUnit, resourceApplication, currentTopUnit, currentApplication)) {
            throw notFound ? new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "资源不存在") : scopeError();
        }
    }

    private static void requireTenant(String topUnit) {
        if (StringUtils.isBlank(topUnit)) {
            throw scopeError();
        }
    }

    private static ObjectException scopeError() {
        return new ObjectException(ResponseData.ERROR_BAD_PROCESS_DATASCOPE, "作业租户或应用边界不匹配");
    }

    private static ObjectException invalid(String message) {
        return new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID, message);
    }
}
