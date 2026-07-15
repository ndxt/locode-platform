package net.locode.platform.pm.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.foundation.service.OptFlowNoInfoManager;
import net.locode.platform.pm.dao.DevelopTaskInfoDao;
import net.locode.platform.pm.dao.DevelopTaskLogDao;
import net.locode.platform.pm.po.DevelopTaskInfo;
import net.locode.platform.pm.po.DevelopTaskLog;
import net.locode.platform.pm.service.DevelopTaskManager;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
@Transactional
public class DevelopTaskManagerImpl implements DevelopTaskManager {

    private static final String ISSUE_SERIAL_CODE = "PM_ISSUE";
    private static final int MAX_LABEL_COUNT = 20;
    private static final int MAX_LABEL_LENGTH = 64;
    private static final int MAX_LABELS_LENGTH = 500;
    private static final int ISSUE_TEMPLATE_VERSION = 1;
    private static final int BUG_TEMPLATE_VERSION = 2;
    private static final Pattern TEMPLATE_MARKER_PATTERN = Pattern.compile(
        "(?m)^\\s*<!--\\s*locode-issue-template:[^>]+-->\\s*");
    private static final Pattern TEMPLATE_COMMENT_PATTERN = Pattern.compile(
        "<!--[\\s\\S]*?-->");
    private static final Pattern EMPTY_TEMPLATE_LIST_ITEM_PATTERN = Pattern.compile(
        "(?m)^\\s*(?:\\d+[.)、]|[-*+]\\s*(?:\\[[ xX]?\\])?)\\s*(?:\\.{3}|…)?\\s*$");

    @Autowired
    private DevelopTaskInfoDao developTaskInfoDao;

    @Autowired
    private DevelopTaskLogDao developTaskLogDao;

    @Autowired
    private OptFlowNoInfoManager optFlowNoInfoManager;

    @Override
    public DevelopTaskInfo createIssue(DevelopTaskInfo issue, UserInfo currentUser) {
        if (issue == null || StringUtils.isBlank(issue.getApplicationId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "应用编号不能为空");
        }
        validateTitle(issue.getTaskTitle());
        normalizeIssueTemplate(issue);

        Date now = DatetimeOpt.currentUtilDate();
        issue.setTaskId(UuidOpt.getUuidAsString22());
        issue.setTaskState(DevelopTaskInfo.ISSUE_STATE_OPEN);
        issue.setTaskClass(normalizeTaskClass(issue.getTaskClass()));
        issue.setTaskPriority(normalizePriority(issue.getTaskPriority()));
        issue.setIssueLabels(normalizeLabelsFromText(issue.getIssueLabels()));
        issue.setTaskReporter(currentUser.getUserCode());
        issue.setUserCode(currentUser.getUserCode());
        issue.setLastUpdator(currentUser.getUserCode());
        issue.setCreateTime(now);
        issue.setLastUpdateTime(now);
        issue.setCloseTime(null);
        issue.setClosedBy(null);
        if (StringUtils.isNotBlank(issue.getTaskOfficer())) {
            issue.setAssignTime(now);
        } else {
            issue.setTaskOfficer(null);
            issue.setAssignTime(null);
        }

        // 唯一索引是跨节点并发的最终保障；冲突时重新领取序号再写入。
        for (int attempt = 0; attempt < 3; attempt++) {
            issue.setIssueNo(optFlowNoInfoManager.assignNextLsh(issue.getApplicationId(), ISSUE_SERIAL_CODE));
            try {
                developTaskInfoDao.saveIssue(issue);
                return issue;
            } catch (DuplicateKeyException ex) {
                if (attempt == 2) {
                    throw ex;
                }
            }
        }
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Issue 编号生成失败");
    }

    @Override
    public DevelopTaskInfo getIssue(String taskId) {
        return developTaskInfoDao.getIssue(taskId);
    }

    @Override
    public List<DevelopTaskInfo> listIssues(Map<String, Object> filter, PageDesc pageDesc) {
        return developTaskInfoDao.listIssues(filter, pageDesc);
    }

    @Override
    public DevelopTaskInfo updateIssue(String taskId, DevelopTaskInfo request, UserInfo currentUser) {
        DevelopTaskInfo issue = requireIssue(taskId);
        if (request == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Issue 内容不能为空");
        }
        validateTitle(request.getTaskTitle());
        issue.setTaskTitle(request.getTaskTitle());
        issue.setTaskContent(request.getTaskContent());
        issue.setTaskClass(normalizeTaskClass(request.getTaskClass()));
        issue.setTaskPriority(normalizePriority(request.getTaskPriority()));
        issue.setDeadlineTime(request.getDeadlineTime());
        issue.setModuleId(request.getModuleId());
        issue.setOptMethod(request.getOptMethod());
        touch(issue, currentUser, DatetimeOpt.currentUtilDate());
        developTaskInfoDao.updateIssue(issue);
        return issue;
    }

    @Override
    public DevelopTaskInfo changeIssueState(String taskId, String taskState, UserInfo currentUser) {
        DevelopTaskInfo issue = requireIssue(taskId);
        if (!Strings.CS.equalsAny(taskState, DevelopTaskInfo.ISSUE_STATE_OPEN,
                DevelopTaskInfo.ISSUE_STATE_CLOSED)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Issue 状态只能为 O 或 C");
        }
        Date now = DatetimeOpt.currentUtilDate();
        issue.setTaskState(taskState);
        if (DevelopTaskInfo.ISSUE_STATE_CLOSED.equals(taskState)) {
            issue.setCloseTime(now);
            issue.setClosedBy(currentUser.getUserCode());
        } else {
            issue.setCloseTime(null);
            issue.setClosedBy(null);
        }
        touch(issue, currentUser, now);
        developTaskInfoDao.updateIssueState(issue);
        return issue;
    }

    @Override
    public DevelopTaskInfo assignIssue(String taskId, String assignee, UserInfo currentUser) {
        DevelopTaskInfo issue = requireIssue(taskId);
        Date now = DatetimeOpt.currentUtilDate();
        issue.setTaskOfficer(StringUtils.trimToNull(assignee));
        issue.setAssignTime(issue.getTaskOfficer() == null ? null : now);
        touch(issue, currentUser, now);
        developTaskInfoDao.updateIssueAssignee(issue);
        return issue;
    }

    @Override
    public DevelopTaskInfo updateIssueLabels(String taskId, List<String> labels, UserInfo currentUser) {
        DevelopTaskInfo issue = requireIssue(taskId);
        issue.setIssueLabels(normalizeLabels(labels));
        touch(issue, currentUser, DatetimeOpt.currentUtilDate());
        developTaskInfoDao.updateIssueLabels(issue);
        return issue;
    }

    @Override
    public List<DevelopTaskLog> listIssueComments(String taskId, PageDesc pageDesc) {
        return developTaskLogDao.listIssueComments(taskId, pageDesc);
    }

    @Override
    public DevelopTaskLog addIssueComment(String taskId, String content, UserInfo currentUser) {
        DevelopTaskInfo issue = requireIssue(taskId);
        if (StringUtils.isBlank(content)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "评论内容不能为空");
        }
        DevelopTaskLog comment = new DevelopTaskLog();
        comment.setLogId(UuidOpt.getUuidAsString22());
        comment.setTaskId(issue.getTaskId());
        comment.setApplicationId(issue.getApplicationId());
        comment.setTopUnit(issue.getTopUnit());
        comment.setLogType(DevelopTaskLog.LOG_TYPE_ISSUE_COMMENT);
        comment.setLogContent(content);
        Date now = DatetimeOpt.currentUtilDate();
        comment.setLogTime(now);
        comment.setUserCode(currentUser.getUserCode());
        developTaskLogDao.saveIssueComment(comment);
        touch(issue, currentUser, now);
        developTaskInfoDao.updateIssueActivity(issue);
        return comment;
    }

    @Override
    public JSONObject countIssues(String topUnit, String applicationId) {
        JSONObject counts = new JSONObject();
        long openCount = developTaskInfoDao.countIssues(topUnit, applicationId, DevelopTaskInfo.ISSUE_STATE_OPEN);
        long closedCount = developTaskInfoDao.countIssues(topUnit, applicationId, DevelopTaskInfo.ISSUE_STATE_CLOSED);
        counts.put("openCount", openCount);
        counts.put("closedCount", closedCount);
        counts.put("totalCount", openCount + closedCount);
        return counts;
    }

    @Override
    public JSONObject getIssueStats(String topUnit, String applicationId, String taskState,
                                    int days, String currentUserCode) {
        String normalizedState = normalizeStatsState(taskState);
        if (days != 7 && days != 30 && days != 90) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "统计天数只能为 7、30 或 90");
        }

        JSONObject result = new JSONObject();
        JSONObject totals = countIssues(topUnit, applicationId);
        totals.put("unassignedCount",
            developTaskInfoDao.countUnassignedIssues(topUnit, applicationId, normalizedState));
        totals.put("mineCount",
            developTaskInfoDao.countAssignedIssues(topUnit, applicationId, normalizedState, currentUserCode));
        result.put("totals", totals);
        result.put("trend", buildTrend(topUnit, applicationId, days));
        result.put("byType", normalizeStatsRows(
            developTaskInfoDao.groupIssueStats(topUnit, applicationId, normalizedState, "taskClass"), "T"));
        result.put("byPriority", normalizeStatsRows(
            developTaskInfoDao.groupIssueStats(topUnit, applicationId, normalizedState, "taskPriority"), "C"));
        result.put("byAssignee", normalizeStatsRows(
            developTaskInfoDao.groupIssueStats(topUnit, applicationId, normalizedState, "taskOfficer"), "__unassigned__"));
        result.put("byLabel", buildLabelStats(topUnit, applicationId, normalizedState));
        result.put("taskState", normalizedState == null ? "all" : normalizedState);
        result.put("days", days);
        return result;
    }

    @Override
    public List<String> listLabelSuggestions(String topUnit, String applicationId) {
        Set<String> labels = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
        for (String rawLabels : developTaskInfoDao.listIssueLabelStrings(topUnit, applicationId)) {
            for (String label : rawLabels.split(",")) {
                String tag = StringUtils.trimToNull(label);
                if (tag != null) {
                    labels.add(tag);
                }
            }
        }
        return new ArrayList<>(labels);
    }

    private String normalizeStatsState(String taskState) {
        if (StringUtils.isBlank(taskState) || "all".equalsIgnoreCase(taskState)) {
            return null;
        }
        if (!StringUtils.equalsAny(taskState, DevelopTaskInfo.ISSUE_STATE_OPEN,
                DevelopTaskInfo.ISSUE_STATE_CLOSED)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "统计状态只能为 O、C 或 all");
        }
        return taskState;
    }

    private JSONArray normalizeStatsRows(JSONArray rows, String emptyKey) {
        JSONArray normalized = new JSONArray();
        if (rows == null) {
            return normalized;
        }
        for (Object value : rows) {
            JSONObject row = JSONObject.from(value);
            JSONObject item = new JSONObject();
            item.put("key", StringUtils.defaultIfBlank(row.getString("statKey"), emptyKey));
            item.put("value", row.getLongValue("statValue"));
            normalized.add(item);
        }
        return normalized;
    }

    private JSONArray buildLabelStats(String topUnit, String applicationId, String taskState) {
        Map<String, Long> counts = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        for (String rawLabels : developTaskInfoDao.listIssueLabelStrings(topUnit, applicationId, taskState)) {
            Set<String> issueLabels = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
            for (String label : rawLabels.split(",")) {
                String normalized = StringUtils.trimToNull(label);
                if (normalized != null) {
                    issueLabels.add(normalized);
                }
            }
            for (String label : issueLabels) {
                counts.merge(label, 1L, Long::sum);
            }
        }
        JSONArray result = new JSONArray();
        counts.entrySet().stream()
            .sorted((left, right) -> Long.compare(right.getValue(), left.getValue()))
            .forEach(entry -> {
                JSONObject item = new JSONObject();
                item.put("key", entry.getKey());
                item.put("value", entry.getValue());
                result.add(item);
            });
        return result;
    }

    private JSONArray buildTrend(String topUnit, String applicationId, int days) {
        Calendar calendar = Calendar.getInstance();
        calendar.set(Calendar.HOUR_OF_DAY, 0);
        calendar.set(Calendar.MINUTE, 0);
        calendar.set(Calendar.SECOND, 0);
        calendar.set(Calendar.MILLISECOND, 0);
        calendar.add(Calendar.DAY_OF_MONTH, -(days - 1));
        Date since = calendar.getTime();

        Map<String, JSONObject> trend = new LinkedHashMap<>();
        Calendar cursor = (Calendar) calendar.clone();
        for (int index = 0; index < days; index++) {
            String date = String.format("%1$tY-%1$tm-%1$td", cursor.getTime());
            JSONObject item = new JSONObject();
            item.put("date", date);
            item.put("created", 0L);
            item.put("closed", 0L);
            trend.put(date, item);
            cursor.add(Calendar.DAY_OF_MONTH, 1);
        }
        mergeTrendRows(trend, developTaskInfoDao.listIssueTrend(topUnit, applicationId, since, false), "created");
        mergeTrendRows(trend, developTaskInfoDao.listIssueTrend(topUnit, applicationId, since, true), "closed");
        return new JSONArray(trend.values());
    }

    private void mergeTrendRows(Map<String, JSONObject> trend, JSONArray rows, String fieldName) {
        if (rows == null) {
            return;
        }
        for (Object value : rows) {
            JSONObject row = JSONObject.from(value);
            String date = row.getString("statDate");
            if (date != null && date.length() >= 10) {
                date = date.substring(0, 10);
            }
            JSONObject item = trend.get(date);
            if (item != null) {
                item.put(fieldName, row.getLongValue("statValue"));
            }
        }
    }

    private DevelopTaskInfo requireIssue(String taskId) {
        if (StringUtils.isBlank(taskId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Issue 编号不能为空");
        }
        DevelopTaskInfo issue = developTaskInfoDao.getIssue(taskId);
        if (issue == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Issue 不存在或已被移除");
        }
        return issue;
    }

    private void touch(DevelopTaskInfo issue, UserInfo currentUser, Date now) {
        issue.setLastUpdator(currentUser.getUserCode());
        issue.setLastUpdateTime(now);
        issue.setUserCode(currentUser.getUserCode());
    }

    private void validateTitle(String title) {
        if (StringUtils.isBlank(title)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Issue 标题不能为空");
        }
    }

    private String normalizeTaskClass(String taskClass) {
        if (StringUtils.isBlank(taskClass)) {
            return DevelopTaskInfo.ISSUE_CLASS_TASK;
        }
        if (!Strings.CS.equalsAny(taskClass, DevelopTaskInfo.ISSUE_CLASS_BUG,
                DevelopTaskInfo.ISSUE_CLASS_FEATURE, DevelopTaskInfo.ISSUE_CLASS_TASK)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "Issue 类型只能为 B、F 或 T");
        }
        return taskClass;
    }

    private void normalizeIssueTemplate(DevelopTaskInfo issue) {
        String templateId = StringUtils.lowerCase(StringUtils.trim(issue.getIssueTemplateId()));
        if (!StringUtils.equalsAny(templateId,
                DevelopTaskInfo.ISSUE_TEMPLATE_BUG,
                DevelopTaskInfo.ISSUE_TEMPLATE_FEATURE,
                DevelopTaskInfo.ISSUE_TEMPLATE_TASK,
                DevelopTaskInfo.ISSUE_TEMPLATE_BLANK)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                "Issue 模板只能为 bug、feature、task 或 blank");
        }
        issue.setIssueTemplateId(templateId);
        if (DevelopTaskInfo.ISSUE_TEMPLATE_BLANK.equals(templateId)) {
            return;
        }

        String taskClass;
        String systemLabel;
        int templateVersion = ISSUE_TEMPLATE_VERSION;
        String[][] requiredSections;
        switch (templateId) {
            case DevelopTaskInfo.ISSUE_TEMPLATE_BUG -> {
                taskClass = DevelopTaskInfo.ISSUE_CLASS_BUG;
                systemLabel = "bug";
                templateVersion = BUG_TEMPLATE_VERSION;
                requiredSections = new String[][]{
                    {"问题描述"}, {"复现步骤"}, {"预期结果", "期望结果"}, {"实际结果"}
                };
            }
            case DevelopTaskInfo.ISSUE_TEMPLATE_FEATURE -> {
                taskClass = DevelopTaskInfo.ISSUE_CLASS_FEATURE;
                systemLabel = "feature";
                requiredSections = new String[][]{
                    {"背景与问题"}, {"目标与价值"}, {"需求说明"}, {"验收标准"}
                };
            }
            case DevelopTaskInfo.ISSUE_TEMPLATE_TASK -> {
                taskClass = DevelopTaskInfo.ISSUE_CLASS_TASK;
                systemLabel = "task";
                requiredSections = new String[][]{
                    {"任务目标"}, {"工作内容"}, {"交付物"}, {"验收标准"}
                };
            }
            default -> throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "未知 Issue 模板");
        }

        String content = StringUtils.defaultString(issue.getTaskContent());
        for (String[] sectionNames : requiredSections) {
            String sectionContent = findTemplateSection(content, sectionNames);
            if (!hasMeaningfulTemplateContent(sectionContent)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "Issue 模板必填项不能为空：" + sectionNames[0]);
            }
        }

        String contentWithoutMarker = TEMPLATE_MARKER_PATTERN.matcher(content).replaceAll("").trim();
        issue.setTaskContent("<!-- locode-issue-template:" + templateId + "@" + templateVersion
            + " -->\n\n" + contentWithoutMarker);
        issue.setTaskClass(taskClass);
        List<String> labels = new ArrayList<>();
        labels.add(systemLabel);
        if (StringUtils.isNotBlank(issue.getIssueLabels())) {
            labels.addAll(Arrays.asList(issue.getIssueLabels().split(",")));
        }
        issue.setIssueLabels(normalizeLabels(labels));
    }

    private String findTemplateSection(String content, String[] sectionNames) {
        String sectionPattern = Arrays.stream(sectionNames)
            .map(Pattern::quote)
            .collect(Collectors.joining("|"));
        Matcher matcher = Pattern.compile(
            "(?ms)^##\\s*(?:" + sectionPattern + ")\\s*\\R(.*?)(?=^##\\s+|\\z)")
            .matcher(content);
        return matcher.find() ? matcher.group(1) : null;
    }

    private boolean hasMeaningfulTemplateContent(String content) {
        if (StringUtils.isBlank(content)) {
            return false;
        }
        String normalized = TEMPLATE_COMMENT_PATTERN.matcher(content).replaceAll("");
        normalized = EMPTY_TEMPLATE_LIST_ITEM_PATTERN.matcher(normalized).replaceAll("");
        return StringUtils.isNotBlank(normalized);
    }

    private String normalizePriority(String priority) {
        if (StringUtils.isBlank(priority)) {
            return "C";
        }
        if (!Strings.CS.equalsAny(priority, "A", "B", "C", "D", "E")) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "优先级只能为 A、B、C、D 或 E");
        }
        return priority;
    }

    private String normalizeLabelsFromText(String labels) {
        if (StringUtils.isBlank(labels)) {
            return null;
        }
        return normalizeLabels(Arrays.asList(labels.split(",")));
    }

    private String normalizeLabels(List<String> labels) {
        if (labels == null || labels.isEmpty()) {
            return null;
        }
        LinkedHashSet<String> normalized = new LinkedHashSet<>();
        for (String label : labels) {
            String tag = StringUtils.trimToNull(label);
            if (tag == null) {
                continue;
            }
            if (tag.indexOf(',') >= 0) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "标签不能包含英文逗号");
            }
            if (tag.length() > MAX_LABEL_LENGTH) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "单个标签不能超过 " + MAX_LABEL_LENGTH + " 个字符");
            }
            normalized.add(tag);
        }
        if (normalized.size() > MAX_LABEL_COUNT) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "一次最多设置 " + MAX_LABEL_COUNT + " 个标签");
        }
        String result = String.join(",", normalized);
        if (result.length() > MAX_LABELS_LENGTH) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "标签总长度不能超过 " + MAX_LABELS_LENGTH + " 个字符");
        }
        return StringUtils.defaultIfBlank(result, null);
    }
}
