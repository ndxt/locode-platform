package net.locode.platform.pm.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.foundation.service.OptFlowNoInfoManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.pm.dao.DevelopTaskInfoDao;
import net.locode.platform.pm.dao.DevelopTaskLogDao;
import net.locode.platform.pm.dto.IssueFeedbackUpdateRequest;
import net.locode.platform.pm.po.DevelopTaskInfo;
import net.locode.platform.pm.po.DevelopTaskLog;
import net.locode.platform.pm.service.DevelopTaskManager;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Service
@Transactional
public class DevelopTaskManagerImpl implements DevelopTaskManager {
    @Autowired
    private FileFolderManager fileFolderManager;


    private static final String ISSUE_SERIAL_CODE = "PM_ISSUE";
    private static final int ISSUE_METADATA_VERSION = 1;
    private static final int MAX_LABEL_COUNT = 20;
    private static final int MAX_LABEL_LENGTH = 64;
    private static final int MAX_LABELS_LENGTH = 500;
    private static final int ISSUE_TEMPLATE_VERSION = 1;
    private static final int BUG_TEMPLATE_VERSION = 2;
    private static final Pattern TEMPLATE_MARKER_PATTERN = Pattern.compile(
        "(?m)^\\s*<!--\\s*locode-issue-template:[^>]+-->\\s*");

    @Autowired
    private DevelopTaskInfoDao developTaskInfoDao;

    @Autowired
    private DevelopTaskLogDao developTaskLogDao;

    @Autowired
    private OptFlowNoInfoManager optFlowNoInfoManager;

    @Autowired
    private FileFolderInfoDao fileFolderInfoDao;

    @Autowired
    private FileLibraryManager fileLibraryManager;

    @Override
    public FileFolderInfo getFolderByPathNoExistCreate(FileLibraryInfo libraryInfo, String folderPath) {
        if (libraryInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.file_library_not_found"));
        }
        FileFolderInfo folderInfo = fileFolderInfoDao.getObjectById(libraryInfo.getLibraryId());
        if (folderInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.file_library_root_missing"));
        }
        String[] folderPaths = folderPath.split("/");
        int n = folderPaths.length;
        String parentFolder = libraryInfo.getLibraryId();
        int i = 0;
        while (i < n) { // 找到最后一个已有目录
            FileFolderInfo tempInfo = fileFolderInfoDao.getObjectByProperties(CollectionsOpt.createHashMap(
                "libraryId", libraryInfo.getLibraryId(), "folderName", folderPaths[i], "parentFolder", parentFolder));
            if (tempInfo == null) {
                break;
            }
            i++;
            folderInfo = tempInfo;
            parentFolder = folderInfo.getFolderId();
        }
        while (i < n) {
            folderInfo.setParentFolder(parentFolder);
            folderInfo.setFolderId(UuidOpt.getUuidAsString32());
            folderInfo.setFolderName(folderPaths[i]);
            folderInfo.setCreateTime(DatetimeOpt.currentUtilDate());
            fileFolderInfoDao.saveNewObject(folderInfo);
            i++;
            parentFolder = folderInfo.getFolderId();
        }
        return folderInfo;
    }

    @Override
    public FileFolderInfo prepareIssueAttachmentFolder(String applicationId, String topUnit, String userCode) {
        // 必须在查询子目录前锁定根目录，使并发准备请求在提交后读取最新目录。
        FileFolderInfo rootFolder = fileFolderInfoDao.getFolderByIdForUpdate(applicationId);
        if (rootFolder == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.file_library_root_missing"));
        }
        FileLibraryInfo library = fileLibraryManager.getFileLibraryInfoById(applicationId);
        if (library == null || Boolean.TRUE.equals(library.getIsDeleted())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.file_library_not_found"));
        }
        if (!Strings.CS.equals(topUnit, library.getTopUnit())
                || !"I".equals(library.getLibraryType())
                || !Strings.CS.equals(applicationId, library.getLibraryId())
                || !Strings.CS.equals(applicationId, rootFolder.getLibraryId())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.file_upload_denied"));
        }
        FileFolderInfo attachments = ensureIssueAttachmentChild(rootFolder, "attachments", "P", "T", userCode);
        FileFolderInfo feedback = ensureIssueAttachmentChild(attachments, "feedback", "T", "T", userCode);
        if (!"T".equals(feedback.getReadPower()) || !"T".equals(feedback.getWritePower())) {
            feedback.setReadPower("T");
            feedback.setWritePower("T");
            feedback.setLastUpdator(userCode);
            fileFolderManager.updateFileFolderInfo(feedback);
        }
        return feedback;
    }

    private FileFolderInfo ensureIssueAttachmentChild(FileFolderInfo parent, String folderName,
                                                      String readPower, String writePower, String userCode) {
        FileFolderInfo folder = fileFolderInfoDao.getObjectByProperties(CollectionsOpt.createHashMap(
            "libraryId", parent.getLibraryId(), "parentFolder", parent.getFolderId(), "folderName", folderName));
        if (folder != null) {
            return folder;
        }
        folder = new FileFolderInfo();
        folder.setFolderId(UuidOpt.getUuidAsString22());
        folder.setLibraryId(parent.getLibraryId());
        folder.setParentFolder(parent.getFolderId());
        folder.setFolderName(folderName);
        folder.setReadPower(readPower);
        folder.setWritePower(writePower);
        folder.setCreator(userCode);
        folder.setLastUpdator(userCode);
        fileFolderManager.saveFileFolderInfo(folder);
        return folder;
    }

    @Override
    public DevelopTaskInfo createIssue(DevelopTaskInfo issue, UserInfo currentUser) {
        if (issue == null || StringUtils.isBlank(issue.getApplicationId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.application_id_blank"));
        }
        validateTitle(issue.getTaskTitle());
        normalizeIssueTemplate(issue);

        Date now = DatetimeOpt.currentUtilDate();
        issue.setTaskId(UuidOpt.getUuidAsString22());
        issue.setIssueNo(optFlowNoInfoManager.assignNextLsh(
            issue.getApplicationId(), ISSUE_SERIAL_CODE));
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
        issue.setCommentCount(0);
        if (StringUtils.isNotBlank(issue.getTaskOfficer())) {
            issue.setAssignTime(now);
        } else {
            issue.setTaskOfficer(null);
            issue.setAssignTime(null);
        }

        developTaskInfoDao.saveIssue(issue);
        developTaskLogDao.saveIssueMetadata(newMetadataLog(issue));
        return issue;
    }

    @Override
    public DevelopTaskInfo getIssue(String taskId) {
        DevelopTaskInfo task = developTaskInfoDao.getTask(taskId);
        if (task == null) {
            return null;
        }
        List<DevelopTaskLog> metadataLogs = developTaskLogDao.listIssueMetadata(taskId);
        if (metadataLogs == null || metadataLogs.isEmpty()) {
            return null;
        }
        DevelopTaskInfo issue = hydrateIssue(task, requireSingleMetadata(taskId, metadataLogs));
        issue.setCommentCount(developTaskLogDao.countIssueComments(taskId));
        return issue;
    }

    @Override
    public List<DevelopTaskInfo> listIssues(Map<String, Object> filter, PageDesc pageDesc) {
        List<DevelopTaskInfo> issues = loadIssues(filter);
        Long issueNo = castIssueNo(filter.get("issueNo"));
        String label = StringUtils.trimToNull((String) filter.get("label"));
        issues.removeIf(issue -> issueNo != null && !issueNo.equals(issue.getIssueNo()));
        issues.removeIf(issue -> label != null && !hasLabel(issue.getIssueLabels(), label));
        issues.sort(Comparator
            .comparing(DevelopTaskInfo::getLastUpdateTime,
                Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(DevelopTaskInfo::getTaskId, Comparator.reverseOrder()));
        return paginate(issues, pageDesc);
    }

    @Override
    public List<DevelopTaskInfo> listFeedback(String topUnit, String applicationId, String userCode,
                                             boolean includeClosed, PageDesc pageDesc) {
        Map<String, Object> filter = issueFilter(topUnit, applicationId,
            includeClosed ? null : DevelopTaskInfo.ISSUE_STATE_OPEN);
        filter.put("taskReporter", userCode);
        List<DevelopTaskInfo> issues = loadIssues(filter);
        issues.sort(Comparator
            .comparing(DevelopTaskInfo::getCreateTime, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(DevelopTaskInfo::getTaskId, Comparator.reverseOrder()));
        return paginate(issues, pageDesc);
    }

    @Override
    public DevelopTaskInfo getFeedback(String taskId, String topUnit, String applicationId, String userCode) {
        DevelopTaskInfo issue = requireIssue(taskId);
        if (!Strings.CS.equals(issue.getTopUnit(), topUnit)
                || !Strings.CS.equals(issue.getApplicationId(), applicationId)
                || !Strings.CS.equals(issue.getTaskReporter(), userCode)) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.issue_feedback_own_only"));
        }
        return issue;
    }

    @Override
    public DevelopTaskInfo deleteFeedback(String taskId, String topUnit, String applicationId, String userCode) {
        DevelopTaskInfo issue = getFeedback(taskId, topUnit, applicationId, userCode);
        if (!DevelopTaskInfo.ISSUE_STATE_OPEN.equals(issue.getTaskState())
                || StringUtils.isNotBlank(issue.getTaskOfficer())
                || developTaskInfoDao.deleteOwnUnassignedFeedback(taskId, topUnit, applicationId, userCode) != 1) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.issue_feedback_delete_unassigned_only"));
        }
        developTaskLogDao.deleteIssueLogs(taskId, topUnit, applicationId);
        return issue;
    }

    @Override
    public DevelopTaskInfo updateFeedback(String taskId, String topUnit, String applicationId,
                                          IssueFeedbackUpdateRequest request, UserInfo currentUser) {
        DevelopTaskInfo issue = getFeedbackForUpdate(taskId, topUnit, applicationId, currentUser.getUserCode());
        if (!DevelopTaskInfo.ISSUE_STATE_OPEN.equals(issue.getTaskState())
                || StringUtils.isNotBlank(issue.getTaskOfficer())) {
            throw feedbackEditError();
        }
        if (request == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_content_required"));
        }
        validateTitle(request.getTaskTitle());
        String priority = normalizePriority(request.getTaskPriority());
        String content = preserveFeedbackTemplateMarker(issue.getTaskContent(), request.getTaskContent());
        issue.setTaskTitle(request.getTaskTitle());
        issue.setTaskContent(content);
        issue.setTaskPriority(priority);
        issue.setDeadlineTime(request.getDeadlineTime());
        touch(issue, currentUser, DatetimeOpt.currentUtilDate());
        if (developTaskInfoDao.updateOwnUnassignedFeedback(issue, currentUser.getUserCode()) != 1) {
            throw feedbackEditError();
        }
        updateMetadata(issue);
        return issue;
    }

    @Override
    public List<DevelopTaskLog> listFeedbackComments(String taskId, String topUnit, String applicationId,
                                                    String userCode, PageDesc pageDesc) {
        getFeedback(taskId, topUnit, applicationId, userCode);
        return listIssueComments(taskId, pageDesc);
    }

    @Override
    public DevelopTaskLog addFeedbackComment(String taskId, String topUnit, String applicationId,
                                             String content, UserInfo currentUser) {
        getFeedbackForUpdate(taskId, topUnit, applicationId, currentUser.getUserCode());
        return addIssueComment(taskId, content, currentUser);
    }

    private DevelopTaskInfo getFeedbackForUpdate(String taskId, String topUnit,
                                                 String applicationId, String userCode) {
        // 先按本人和应用范围锁定主行，再读取元数据，保留刚完成的关闭、标签和审计更新。
        DevelopTaskInfo issue = developTaskInfoDao.getOwnFeedbackForUpdate(taskId, topUnit, applicationId, userCode);
        if (issue == null) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.issue_feedback_own_only"));
        }
        List<DevelopTaskLog> metadata = developTaskLogDao.listIssueMetadata(taskId);
        if (metadata == null || metadata.isEmpty()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.issue_not_found"));
        }
        hydrateIssue(issue, requireSingleMetadata(taskId, metadata));
        issue.setCommentCount(developTaskLogDao.countIssueComments(taskId));
        return issue;
    }

    private ObjectException feedbackEditError() {
        return new ObjectException(ResponseData.ERROR_FORBIDDEN,
            I18nSupport.getMessage("error.403.issue_feedback_edit_unassigned_only"));
    }

    private String preserveFeedbackTemplateMarker(String originalContent, String requestedContent) {
        var originalMarker = TEMPLATE_MARKER_PATTERN.matcher(StringUtils.defaultString(originalContent));
        String marker = originalMarker.find() ? originalMarker.group().trim() : null;
        String content = TEMPLATE_MARKER_PATTERN.matcher(StringUtils.defaultString(requestedContent))
            .replaceAll("").trim();
        return marker == null ? content : marker + "\n\n" + content;
    }

    @Override
    public DevelopTaskInfo updateIssue(String taskId, DevelopTaskInfo request, UserInfo currentUser) {
        DevelopTaskInfo issue = requireIssue(taskId);
        if (request == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_content_required"));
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
        updateMetadata(issue);
        return issue;
    }

    @Override
    public DevelopTaskInfo changeIssueState(String taskId, String taskState, UserInfo currentUser) {
        DevelopTaskInfo issue = requireIssue(taskId);
        if (!Strings.CS.equalsAny(taskState, DevelopTaskInfo.ISSUE_STATE_OPEN,
                DevelopTaskInfo.ISSUE_STATE_CLOSED)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_state_invalid"));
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
        updateMetadata(issue);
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
        updateMetadata(issue);
        return issue;
    }

    @Override
    public DevelopTaskInfo updateIssueLabels(String taskId, List<String> labels, UserInfo currentUser) {
        DevelopTaskInfo issue = requireIssue(taskId);
        issue.setIssueLabels(normalizeLabels(labels));
        touch(issue, currentUser, DatetimeOpt.currentUtilDate());
        developTaskInfoDao.updateIssueActivity(issue);
        updateMetadata(issue);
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
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_comment_required"));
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
        issue.setCommentCount((issue.getCommentCount() == null ? 0 : issue.getCommentCount()) + 1);
        developTaskInfoDao.updateIssueActivity(issue);
        updateMetadata(issue);
        return comment;
    }

    @Override
    public JSONObject countIssues(String topUnit, String applicationId) {
        JSONObject counts = new JSONObject();
        long openCount = developTaskInfoDao.countIssues(
            topUnit, applicationId, DevelopTaskInfo.ISSUE_STATE_OPEN);
        long closedCount = developTaskInfoDao.countIssues(
            topUnit, applicationId, DevelopTaskInfo.ISSUE_STATE_CLOSED);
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
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_stats_days_invalid"));
        }

        JSONObject result = new JSONObject();
        JSONObject totals = countIssues(topUnit, applicationId);
        totals.put("unassignedCount",
            developTaskInfoDao.countUnassignedIssues(topUnit, applicationId, normalizedState));
        totals.put("mineCount",
            developTaskInfoDao.countAssignedIssues(
                topUnit, applicationId, normalizedState, currentUserCode));
        result.put("totals", totals);
        result.put("trend", buildTrend(topUnit, applicationId, days));
        result.put("byType", normalizeStatsRows(
            developTaskInfoDao.groupIssueStats(
                topUnit, applicationId, normalizedState, "taskClass"), "T"));
        result.put("byPriority", normalizeStatsRows(
            developTaskInfoDao.groupIssueStats(
                topUnit, applicationId, normalizedState, "taskPriority"), "C"));
        result.put("byAssignee", normalizeStatsRows(
            developTaskInfoDao.groupIssueStats(
                topUnit, applicationId, normalizedState, "taskOfficer"), "__unassigned__"));
        result.put("byLabel", buildLabelStats(
            loadIssues(issueFilter(topUnit, applicationId, normalizedState))));
        result.put("taskState", normalizedState == null ? "all" : normalizedState);
        result.put("days", days);
        return result;
    }

    @Override
    public List<String> listLabelSuggestions(String topUnit, String applicationId) {
        Set<String> labels = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
        for (DevelopTaskInfo issue : loadIssues(issueFilter(topUnit, applicationId, null))) {
            labels.addAll(splitLabels(issue.getIssueLabels()));
        }
        return new ArrayList<>(labels);
    }

    private List<DevelopTaskInfo> loadIssues(Map<String, Object> filter) {
        List<DevelopTaskInfo> tasks = developTaskInfoDao.listIssueCandidates(filter);
        if (tasks == null || tasks.isEmpty()) {
            return new ArrayList<>();
        }
        String topUnit = String.valueOf(filter.get("topUnit"));
        String applicationId = String.valueOf(filter.get("applicationId"));
        Map<String, DevelopTaskLog> metadataByTask = indexMetadata(
            developTaskLogDao.listIssueMetadata(topUnit, applicationId));
        List<DevelopTaskInfo> issues = new ArrayList<>(tasks.size());
        for (DevelopTaskInfo task : tasks) {
            DevelopTaskLog metadata = metadataByTask.get(task.getTaskId());
            if (metadata == null) {
                throw metadataError(task.getTaskId(), "缺少 I 类型元数据");
            }
            issues.add(hydrateIssue(task, metadata));
        }
        return issues;
    }

    private Map<String, DevelopTaskLog> indexMetadata(List<DevelopTaskLog> metadataLogs) {
        Map<String, DevelopTaskLog> metadataByTask = new LinkedHashMap<>();
        if (metadataLogs == null) {
            return metadataByTask;
        }
        for (DevelopTaskLog metadata : metadataLogs) {
            if (metadata == null || StringUtils.isBlank(metadata.getTaskId())) {
                throw metadataError(null, "元数据任务编号为空");
            }
            if (metadataByTask.putIfAbsent(metadata.getTaskId(), metadata) != null) {
                throw metadataError(metadata.getTaskId(), "存在重复 I 类型元数据");
            }
        }
        return metadataByTask;
    }

    private DevelopTaskLog requireSingleMetadata(String taskId, List<DevelopTaskLog> metadataLogs) {
        if (metadataLogs == null || metadataLogs.isEmpty()) {
            throw metadataError(taskId, "缺少 I 类型元数据");
        }
        if (metadataLogs.size() != 1) {
            throw metadataError(taskId, "存在重复 I 类型元数据");
        }
        return metadataLogs.get(0);
    }

    private DevelopTaskInfo hydrateIssue(DevelopTaskInfo issue, DevelopTaskLog metadataLog) {
        JSONObject metadata = parseMetadata(issue.getTaskId(), metadataLog.getLogContent());
        Long issueNo = metadata.getLong("issueNo");
        Date createTime = metadata.getDate("createTime");
        if (issueNo == null || issueNo <= 0) {
            throw metadataError(issue.getTaskId(), "Issue 编号无效");
        }
        if (createTime == null || metadataLog.getLogTime() == null) {
            throw metadataError(issue.getTaskId(), "Issue 时间信息不完整");
        }
        issue.setIssueNo(issueNo);
        issue.setIssueLabels(readLabels(issue.getTaskId(), metadata));
        issue.setCreateTime(createTime);
        issue.setLastUpdateTime(metadataLog.getLogTime());
        issue.setLastUpdator(metadataLog.getUserCode());
        issue.setCloseTime(metadata.getDate("closeTime"));
        issue.setClosedBy(metadata.getString("closedBy"));
        return issue;
    }

    private JSONObject parseMetadata(String taskId, String content) {
        try {
            JSONObject metadata = JSONObject.parseObject(content);
            if (metadata == null || metadata.getIntValue("version") != ISSUE_METADATA_VERSION) {
                throw metadataError(taskId, "元数据版本无效");
            }
            return metadata;
        } catch (ObjectException ex) {
            throw ex;
        } catch (RuntimeException ex) {
            throw metadataError(taskId, "元数据 JSON 无法解析");
        }
    }

    private String readLabels(String taskId, JSONObject metadata) {
        JSONArray values = metadata.getJSONArray("labels");
        if (values == null || values.isEmpty()) {
            return null;
        }
        List<String> labels = new ArrayList<>();
        for (Object value : values) {
            if (!(value instanceof String label)) {
                throw metadataError(taskId, "标签元数据格式无效");
            }
            labels.add(label);
        }
        return normalizeLabels(labels);
    }

    private DevelopTaskLog newMetadataLog(DevelopTaskInfo issue) {
        DevelopTaskLog metadata = new DevelopTaskLog();
        metadata.setLogId(UuidOpt.getUuidAsString22());
        metadata.setTaskId(issue.getTaskId());
        metadata.setApplicationId(issue.getApplicationId());
        metadata.setTopUnit(issue.getTopUnit());
        metadata.setLogType(DevelopTaskLog.LOG_TYPE_ISSUE_METADATA);
        applyMetadata(issue, metadata);
        return metadata;
    }

    private void updateMetadata(DevelopTaskInfo issue) {
        DevelopTaskLog metadata = requireSingleMetadata(
            issue.getTaskId(), developTaskLogDao.listIssueMetadata(issue.getTaskId()));
        applyMetadata(issue, metadata);
        developTaskLogDao.updateIssueMetadata(metadata);
    }

    private void applyMetadata(DevelopTaskInfo issue, DevelopTaskLog metadataLog) {
        JSONObject metadata = new JSONObject();
        metadata.put("version", ISSUE_METADATA_VERSION);
        metadata.put("issueNo", issue.getIssueNo());
        JSONArray labels = new JSONArray();
        labels.addAll(splitLabels(issue.getIssueLabels()));
        metadata.put("labels", labels);
        metadata.put("createTime", issue.getCreateTime());
        metadata.put("closeTime", issue.getCloseTime());
        metadata.put("closedBy", issue.getClosedBy());
        metadataLog.setLogContent(metadata.toJSONString());
        metadataLog.setLogTime(issue.getLastUpdateTime());
        metadataLog.setUserCode(issue.getLastUpdator());
    }

    private ObjectException metadataError(String taskId, String reason) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
            "Issue 元数据损坏" + (StringUtils.isBlank(taskId) ? "" : "（" + taskId + "）") + "：" + reason);
    }

    private List<DevelopTaskInfo> paginate(List<DevelopTaskInfo> issues, PageDesc pageDesc) {
        if (pageDesc == null) {
            return issues;
        }
        pageDesc.setTotalRows(issues.size());
        int pageSize = pageDesc.getPageSize();
        if (pageSize <= 0) {
            return issues;
        }
        int pageNo = Math.max(1, pageDesc.getPageNo());
        int fromIndex = Math.min((pageNo - 1) * pageSize, issues.size());
        int toIndex = Math.min(fromIndex + pageSize, issues.size());
        return new ArrayList<>(issues.subList(fromIndex, toIndex));
    }

    private Long castIssueNo(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Number number) {
            return number.longValue();
        }
        try {
            return Long.valueOf(String.valueOf(value));
        } catch (NumberFormatException ex) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_no_invalid"));
        }
    }

    private boolean hasLabel(String rawLabels, String expected) {
        return splitLabels(rawLabels).stream().anyMatch(label -> label.equalsIgnoreCase(expected));
    }

    private List<String> splitLabels(String rawLabels) {
        if (StringUtils.isBlank(rawLabels)) {
            return new ArrayList<>();
        }
        return Arrays.stream(rawLabels.split(","))
            .map(StringUtils::trimToNull)
            .filter(value -> value != null)
            .collect(Collectors.toCollection(ArrayList::new));
    }

    private Map<String, Object> issueFilter(String topUnit, String applicationId, String taskState) {
        Map<String, Object> filter = new LinkedHashMap<>();
        filter.put("topUnit", topUnit);
        filter.put("applicationId", applicationId);
        if (taskState != null) {
            filter.put("taskState", taskState);
        }
        return filter;
    }

    private String normalizeStatsState(String taskState) {
        if (StringUtils.isBlank(taskState) || "all".equalsIgnoreCase(taskState)) {
            return null;
        }
        if (!StringUtils.equalsAny(taskState, DevelopTaskInfo.ISSUE_STATE_OPEN,
                DevelopTaskInfo.ISSUE_STATE_CLOSED)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_stats_state_invalid"));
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

    private JSONArray buildLabelStats(List<DevelopTaskInfo> issues) {
        Map<String, Long> counts = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        for (DevelopTaskInfo issue : issues) {
            Set<String> issueLabels = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
            issueLabels.addAll(splitLabels(issue.getIssueLabels()));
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
            String date = formatDate(cursor.getTime());
            JSONObject item = new JSONObject();
            item.put("date", date);
            item.put("created", 0L);
            item.put("closed", 0L);
            trend.put(date, item);
            cursor.add(Calendar.DAY_OF_MONTH, 1);
        }

        for (DevelopTaskInfo issue : loadIssues(issueFilter(topUnit, applicationId, null))) {
            mergeTrendDate(trend, issue.getCreateTime(), since, "created");
            mergeTrendDate(trend, issue.getCloseTime(), since, "closed");
        }
        return new JSONArray(trend.values());
    }

    private void mergeTrendDate(Map<String, JSONObject> trend, Date date, Date since, String fieldName) {
        if (date == null || date.before(since)) {
            return;
        }
        JSONObject item = trend.get(formatDate(date));
        if (item != null) {
            item.put(fieldName, item.getLongValue(fieldName) + 1L);
        }
    }

    private String formatDate(Date date) {
        return String.format("%1$tY-%1$tm-%1$td", date);
    }

    private DevelopTaskInfo requireIssue(String taskId) {
        if (StringUtils.isBlank(taskId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_id_required"));
        }
        DevelopTaskInfo issue = getIssue(taskId);
        if (issue == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.issue_not_found"));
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
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_title_required"));
        }
    }

    private String normalizeTaskClass(String taskClass) {
        if (StringUtils.isBlank(taskClass)) {
            return DevelopTaskInfo.ISSUE_CLASS_TASK;
        }
        if (!Strings.CS.equalsAny(taskClass, DevelopTaskInfo.ISSUE_CLASS_BUG,
                DevelopTaskInfo.ISSUE_CLASS_FEATURE, DevelopTaskInfo.ISSUE_CLASS_TASK)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_class_invalid"));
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
                I18nSupport.getMessage("error.611.issue_template_invalid"));
        }
        issue.setIssueTemplateId(templateId);
        if (DevelopTaskInfo.ISSUE_TEMPLATE_BLANK.equals(templateId)) {
            return;
        }

        String taskClass;
        String systemLabel;
        int templateVersion = ISSUE_TEMPLATE_VERSION;
        switch (templateId) {
            case DevelopTaskInfo.ISSUE_TEMPLATE_BUG -> {
                taskClass = DevelopTaskInfo.ISSUE_CLASS_BUG;
                systemLabel = "bug";
                templateVersion = BUG_TEMPLATE_VERSION;
            }
            case DevelopTaskInfo.ISSUE_TEMPLATE_FEATURE -> {
                taskClass = DevelopTaskInfo.ISSUE_CLASS_FEATURE;
                systemLabel = "feature";
            }
            case DevelopTaskInfo.ISSUE_TEMPLATE_TASK -> {
                taskClass = DevelopTaskInfo.ISSUE_CLASS_TASK;
                systemLabel = "task";
            }
            default -> throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_template_unknown"));
        }

        String content = StringUtils.defaultString(issue.getTaskContent());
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

    private String normalizePriority(String priority) {
        if (StringUtils.isBlank(priority)) {
            return "C";
        }
        if (!Strings.CS.equalsAny(priority, "A", "B", "C", "D", "E")) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_priority_invalid"));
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
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.issue_label_comma_forbidden"));
            }
            if (tag.length() > MAX_LABEL_LENGTH) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.issue_label_too_long", MAX_LABEL_LENGTH));
            }
            normalized.add(tag);
        }
        if (normalized.size() > MAX_LABEL_COUNT) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_label_count_exceeded", MAX_LABEL_COUNT));
        }
        String result = String.join(",", normalized);
        if (result.length() > MAX_LABELS_LENGTH) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_labels_too_long", MAX_LABELS_LENGTH));
        }
        return StringUtils.defaultIfBlank(result, null);
    }
}
