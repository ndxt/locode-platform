package net.locode.platform.pm.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.pm.dto.IssueFeedbackUpdateRequest;
import net.locode.platform.pm.po.DevelopTaskInfo;
import net.locode.platform.pm.po.DevelopTaskLog;
import net.locode.platform.system.po.UserInfo;

import java.util.List;
import java.util.Map;

/**
 * Issue Lite 服务，复用研发任务和研发任务日志两张原表。
 */
public interface DevelopTaskManager {

    /**
     * 根据路径获取文件夹，如果不存在则创建，并继承已有上级目录属性。
     * 调用方必须先完成上传空间与目录写权限校验。
     */
    FileFolderInfo getFolderByPathNoExistCreate(FileLibraryInfo libraryInfo, String folderPath);

    /**
     * 在应用文件库中幂等准备租户可读、可写的 attachments/feedback 目录。
     * 调用方必须先按应用实际租户校验用户；该操作不改变已有父目录权限。
     */
    FileFolderInfo prepareIssueAttachmentFolder(String applicationId, String topUnit, String userCode);

    DevelopTaskInfo createIssue(DevelopTaskInfo issue, UserInfo currentUser);

    DevelopTaskInfo getIssue(String taskId);

    List<DevelopTaskInfo> listIssues(Map<String, Object> filter, PageDesc pageDesc);

    List<DevelopTaskInfo> listFeedback(String topUnit, String applicationId, String userCode,
                                       boolean includeClosed, PageDesc pageDesc);

    DevelopTaskInfo getFeedback(String taskId, String topUnit, String applicationId, String userCode);

    DevelopTaskInfo deleteFeedback(String taskId, String topUnit, String applicationId, String userCode);

    DevelopTaskInfo updateFeedback(String taskId, String topUnit, String applicationId,
                                   IssueFeedbackUpdateRequest request, UserInfo currentUser);

    List<DevelopTaskLog> listFeedbackComments(String taskId, String topUnit, String applicationId,
                                             String userCode, PageDesc pageDesc);

    DevelopTaskLog addFeedbackComment(String taskId, String topUnit, String applicationId,
                                      String content, UserInfo currentUser);

    DevelopTaskInfo updateIssue(String taskId, DevelopTaskInfo request, UserInfo currentUser);

    DevelopTaskInfo changeIssueState(String taskId, String taskState, UserInfo currentUser);

    DevelopTaskInfo assignIssue(String taskId, String assignee, UserInfo currentUser);

    DevelopTaskInfo updateIssueLabels(String taskId, List<String> labels, UserInfo currentUser);

    List<DevelopTaskLog> listIssueComments(String taskId, PageDesc pageDesc);

    DevelopTaskLog addIssueComment(String taskId, String content, UserInfo currentUser);

    JSONObject countIssues(String topUnit, String applicationId);

    JSONObject getIssueStats(String topUnit, String applicationId, String taskState,
                             int days, String currentUserCode);

    List<String> listLabelSuggestions(String topUnit, String applicationId);
}
