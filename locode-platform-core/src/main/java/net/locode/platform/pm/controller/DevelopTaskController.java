package net.locode.platform.pm.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.pm.dto.IssueAssigneeRequest;
import net.locode.platform.pm.dto.IssueCommentRequest;
import net.locode.platform.pm.dto.IssueFeedbackUpdateRequest;
import net.locode.platform.pm.dto.IssueLabelsRequest;
import net.locode.platform.pm.dto.IssueStateRequest;
import net.locode.platform.pm.po.DevelopTaskInfo;
import net.locode.platform.pm.po.DevelopTaskLog;
import net.locode.platform.pm.service.DevelopTaskManager;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.WorkGroupManager;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * @author codefan@sina.com
 */
@Tag(name = "Issue 管理", description = "复用研发任务和任务日志表的轻量 Issue 管理")
@Controller
@RequestMapping("/pm/issues")
public class DevelopTaskController extends BaseController {

    @Autowired
    private DevelopTaskManager developTaskManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Autowired
    private WorkGroupManager workGroupManager;

    @Operation(summary = "准备反馈附件目录", description = "应用所属租户用户可幂等准备当前应用的 attachments/feedback 目录；仅该目录设置为租户可读、可写，文件仍通过现有上传接口提交")
    @PostMapping("/attachment-folder")
    @WrapUpResponseBody
    public JSONObject prepareIssueAttachmentFolder(
            @Parameter(description = "应用编号", required = true) @RequestParam String applicationId,
            @Parameter(description = "租户编号，用于校验应用归属") @RequestParam(required = false) String topUnit,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = resolveApplication(applicationId, topUnit);
        SecurityMetadata.assertTenantUser(application.getTopUnit(), currentUser.getUserCode());
        FileFolderInfo folder = developTaskManager.prepareIssueAttachmentFolder(
            application.getApplicationId(), application.getTopUnit(), currentUser.getUserCode());
        JSONObject result = new JSONObject();
        result.put("applicationId", application.getApplicationId());
        result.put("topUnit", application.getTopUnit());
        result.put("libraryId", folder.getLibraryId());
        result.put("folderPath", "attachments/feedback");
        result.put("folderId", folder.getFolderId());
        return result;
    }

    @Operation(summary = "创建 Issue", description = "应用所属租户用户可创建标准模板 Issue；项目成员可设置本项目负责人；仅项目开发者、项目经理和租户管理员可使用空白模板或设置自由标签")
    @PostMapping
    @WrapUpResponseBody
    public DevelopTaskInfo createIssue(@RequestBody DevelopTaskInfo issue, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        if (issue == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_content_required"));
        }
        ApplicationInfo application = resolveApplication(issue.getApplicationId(), issue.getTopUnit());
        SecurityMetadata.assertTenantUser(application.getTopUnit(), currentUser.getUserCode());
        issue.setApplicationId(application.getApplicationId());
        issue.setTopUnit(application.getTopUnit());
        String templateId = normalizeTemplateId(issue.getIssueTemplateId());
        issue.setIssueTemplateId(templateId);
        boolean canManage = canManageIssues(application, currentUser);
        if (DevelopTaskInfo.ISSUE_TEMPLATE_BLANK.equals(templateId) && !canManage) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.issue_blank_create_forbidden"));
        }
        if (!canManage) {
            if (StringUtils.isNotBlank(issue.getTaskOfficer()) &&
                    workGroupManager.getMember(application.getApplicationId(), currentUser.getUserCode()) == null) {
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.issue_assignee_set_forbidden"));
            }
            assertOnlySystemLabel(issue.getIssueLabels(), templateId);
            // 标准模板的系统标签由服务端统一添加，普通成员不能借此设置自由标签。
            issue.setIssueLabels(null);
        }
        assertAssigneeIsProjectMember(application, issue.getTaskOfficer());
        DevelopTaskInfo savedIssue = developTaskManager.createIssue(issue, currentUser);
        recordOperation(savedIssue, currentUser, request, "create", "创建 Issue");
        return savedIssue;
    }

    @Operation(summary = "查询 Issue 列表", description = "默认查询 Open Issue；支持状态、类型、优先级、标签、负责人、创建人、关键字和我负责筛选")
    @GetMapping
    @WrapUpResponseBody
    public PageQueryResult<DevelopTaskInfo> listIssues(
            @Parameter(description = "应用编号", required = true) @RequestParam String applicationId,
            @Parameter(description = "租户编号，用于校验应用归属") @RequestParam(required = false) String topUnit,
            @RequestParam(required = false, defaultValue = DevelopTaskInfo.ISSUE_STATE_OPEN) String taskState,
            @RequestParam(required = false) String taskClass,
            @RequestParam(required = false) String taskPriority,
            @RequestParam(required = false) String label,
            @RequestParam(required = false) String assignee,
            @RequestParam(required = false) String reporter,
            @RequestParam(required = false) Long issueNo,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) Boolean mine,
            @RequestParam(required = false) Boolean unassigned,
            PageDesc pageDesc, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = resolveApplication(applicationId, topUnit);
        assertProjectMember(application, currentUser);
        Map<String, Object> filter = new HashMap<>();
        filter.put("topUnit", application.getTopUnit());
        filter.put("applicationId", application.getApplicationId());
        putFilter(filter, "taskState", "all".equalsIgnoreCase(taskState) ? null : taskState);
        putFilter(filter, "taskClass", taskClass);
        putFilter(filter, "taskPriority", taskPriority);
        putFilter(filter, "label", label);
        putFilter(filter, "taskOfficer", Boolean.TRUE.equals(mine) ? currentUser.getUserCode() : assignee);
        if (Boolean.TRUE.equals(unassigned)) {
            filter.remove("taskOfficer");
            filter.put("unassigned", true);
        }
        putFilter(filter, "taskReporter", reporter);
        if (issueNo != null) {
            filter.put("issueNo", issueNo);
        }
        putFilter(filter, "keyword", keyword);
        List<DevelopTaskInfo> issues = developTaskManager.listIssues(filter, pageDesc);
        return PageQueryResult.createResultMapDict(application.getTopUnit(), issues, pageDesc);
    }

    @Operation(summary = "查询本人反馈", description = "应用所属租户用户查询自己创建的问题，默认只查询未关闭问题，按创建时间倒序")
    @GetMapping("/feedback")
    @WrapUpResponseBody
    public PageQueryResult<DevelopTaskInfo> listFeedback(
            @RequestParam String applicationId,
            @RequestParam(required = false) String topUnit,
            @RequestParam(defaultValue = "false") boolean includeClosed,
            PageDesc pageDesc, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = resolveApplication(applicationId, topUnit);
        SecurityMetadata.assertTenantUser(application.getTopUnit(), currentUser.getUserCode());
        return PageQueryResult.createResultMapDict(application.getTopUnit(),
            developTaskManager.listFeedback(application.getTopUnit(), application.getApplicationId(),
                currentUser.getUserCode(), includeClosed, pageDesc), pageDesc);
    }

    @Operation(summary = "查看本人反馈详情", description = "只能查看当前应用中自己创建的问题")
    @GetMapping("/feedback/{taskId}")
    @WrapUpResponseBody
    public DevelopTaskInfo getFeedback(@PathVariable String taskId,
            @RequestParam String applicationId,
            @RequestParam(required = false) String topUnit, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = resolveApplication(applicationId, topUnit);
        SecurityMetadata.assertTenantUser(application.getTopUnit(), currentUser.getUserCode());
        return developTaskManager.getFeedback(taskId, application.getTopUnit(),
            application.getApplicationId(), currentUser.getUserCode());
    }

    @Operation(summary = "修改本人未分配反馈", description = "只能修改当前应用中自己创建、未关闭且尚未分配负责人的问题；仅修改标题、正文、优先级和截止时间")
    @PutMapping("/feedback/{taskId}")
    @WrapUpResponseBody
    public DevelopTaskInfo updateFeedback(@PathVariable String taskId,
            @RequestParam String applicationId,
            @RequestParam(required = false) String topUnit,
            @RequestBody IssueFeedbackUpdateRequest updateRequest, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = resolveApplication(applicationId, topUnit);
        SecurityMetadata.assertTenantUser(application.getTopUnit(), currentUser.getUserCode());
        DevelopTaskInfo updatedIssue = developTaskManager.updateFeedback(taskId, application.getTopUnit(),
            application.getApplicationId(), updateRequest, currentUser);
        recordOperation(updatedIssue, currentUser, request, "update", "修改本人反馈");
        return updatedIssue;
    }

    @Operation(summary = "查询本人反馈评论", description = "本人创建的问题无论是否分配或关闭，均可查看评论；按评论时间正序")
    @GetMapping("/feedback/{taskId}/comments")
    @WrapUpResponseBody
    public PageQueryResult<DevelopTaskLog> listFeedbackComments(@PathVariable String taskId,
            @RequestParam String applicationId,
            @RequestParam(required = false) String topUnit, PageDesc pageDesc, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = resolveApplication(applicationId, topUnit);
        SecurityMetadata.assertTenantUser(application.getTopUnit(), currentUser.getUserCode());
        return PageQueryResult.createResultMapDict(application.getTopUnit(),
            developTaskManager.listFeedbackComments(taskId, application.getTopUnit(),
                application.getApplicationId(), currentUser.getUserCode(), pageDesc), pageDesc);
    }

    @Operation(summary = "新增本人反馈评论", description = "本人创建的问题无论是否分配或关闭，均可添加 Markdown 评论；作者取当前登录用户")
    @PostMapping("/feedback/{taskId}/comments")
    @WrapUpResponseBody
    public DevelopTaskLog addFeedbackComment(@PathVariable String taskId,
            @RequestParam String applicationId,
            @RequestParam(required = false) String topUnit,
            @RequestBody IssueCommentRequest commentRequest, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = resolveApplication(applicationId, topUnit);
        SecurityMetadata.assertTenantUser(application.getTopUnit(), currentUser.getUserCode());
        DevelopTaskInfo issue = developTaskManager.getFeedback(taskId, application.getTopUnit(),
            application.getApplicationId(), currentUser.getUserCode());
        DevelopTaskLog comment = developTaskManager.addFeedbackComment(taskId, application.getTopUnit(),
            application.getApplicationId(), commentRequest == null ? null : commentRequest.getContent(), currentUser);
        recordOperation(issue, currentUser, request, "comment", "新增本人反馈评论");
        return comment;
    }

    @Operation(summary = "删除本人未分配反馈", description = "只能删除当前应用中自己创建、未关闭且尚未分配负责人的问题")
    @DeleteMapping("/feedback/{taskId}")
    @WrapUpResponseBody
    public void deleteFeedback(@PathVariable String taskId,
            @RequestParam String applicationId,
            @RequestParam(required = false) String topUnit, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = resolveApplication(applicationId, topUnit);
        SecurityMetadata.assertTenantUser(application.getTopUnit(), currentUser.getUserCode());
        DevelopTaskInfo deletedIssue = developTaskManager.deleteFeedback(taskId, application.getTopUnit(),
            application.getApplicationId(), currentUser.getUserCode());
        recordOperation(deletedIssue, currentUser, request, "delete", "删除本人反馈");
    }

    @Operation(summary = "获取 Open/Closed 数量")
    @GetMapping("/counts")
    @WrapUpResponseBody
    public JSONObject countIssues(
            @Parameter(description = "应用编号", required = true) @RequestParam String applicationId,
            @RequestParam(required = false) String topUnit, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = resolveApplication(applicationId, topUnit);
        assertProjectMember(application, currentUser);
        return developTaskManager.countIssues(application.getTopUnit(), application.getApplicationId());
    }

    @Operation(summary = "获取当前用户的 Issue 权限能力")
    @GetMapping("/capabilities")
    @WrapUpResponseBody
    public JSONObject getIssueCapabilities(
            @Parameter(description = "应用编号", required = true) @RequestParam String applicationId,
            @RequestParam(required = false) String topUnit, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = resolveApplication(applicationId, topUnit);
        assertProjectMember(application, currentUser);
        WorkGroup projectMember = workGroupManager.getMember(
            application.getApplicationId(), currentUser.getUserCode());
        boolean canManage = canManageIssues(application, currentUser);
        JSONObject result = new JSONObject();
        result.put("userCode", currentUser.getUserCode());
        result.put("projectRole", projectMember == null ? ConstValueRepo.GROUP_ROLE_TENANT_ADMIN
            : projectMember.getRoleCode());
        result.put("canCreate", true);
        result.put("canComment", true);
        result.put("canEditAny", canManage);
        result.put("canAssign", true);
        result.put("canManageLabels", canManage);
        result.put("canChangeState", canManage);
        result.put("canCreateBlank", canManage);
        return result;
    }

    @Operation(summary = "获取 Issue 统计")
    @GetMapping("/stats")
    @WrapUpResponseBody
    public JSONObject getIssueStats(
            @Parameter(description = "应用编号", required = true) @RequestParam String applicationId,
            @RequestParam(required = false) String topUnit,
            @RequestParam(required = false, defaultValue = DevelopTaskInfo.ISSUE_STATE_OPEN) String taskState,
            @RequestParam(required = false, defaultValue = "30") int days,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = resolveApplication(applicationId, topUnit);
        assertProjectMember(application, currentUser);
        return developTaskManager.getIssueStats(application.getTopUnit(), application.getApplicationId(),
            taskState, days, currentUser.getUserCode());
    }

    @Operation(summary = "获取标签建议", description = "从当前应用已有 Issue 标签中拆分、去重后返回")
    @GetMapping("/label-suggestions")
    @WrapUpResponseBody
    public List<String> listLabelSuggestions(
            @Parameter(description = "应用编号", required = true) @RequestParam String applicationId,
            @RequestParam(required = false) String topUnit, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = resolveApplication(applicationId, topUnit);
        assertProjectMember(application, currentUser);
        return developTaskManager.listLabelSuggestions(application.getTopUnit(), application.getApplicationId());
    }

    @Operation(summary = "获取 Issue 详情")
    @GetMapping("/{taskId}")
    @WrapUpResponseBody
    public DevelopTaskInfo getIssue(@PathVariable String taskId, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        return getIssueAndAssertMember(taskId, currentUser);
    }

    @Operation(summary = "修改 Issue", description = "创建人只能修改自己的 Open Issue；项目开发者、项目经理和租户管理员可修改任意 Issue")
    @PutMapping("/{taskId}")
    @WrapUpResponseBody
    public DevelopTaskInfo updateIssue(@PathVariable String taskId, @RequestBody DevelopTaskInfo issue,
                                       HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        DevelopTaskInfo existing = getIssueAndAssertMember(taskId, currentUser);
        assertCanEditIssue(existing, currentUser);
        DevelopTaskInfo updatedIssue = developTaskManager.updateIssue(taskId, issue, currentUser);
        recordOperation(updatedIssue, currentUser, request, "update", "修改 Issue");
        return updatedIssue;
    }

    @Operation(summary = "关闭或重开 Issue")
    @PutMapping("/{taskId}/state")
    @WrapUpResponseBody
    public DevelopTaskInfo changeIssueState(@PathVariable String taskId, @RequestBody IssueStateRequest stateRequest,
                                            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        DevelopTaskInfo existing = getIssueAndAssertMember(taskId, currentUser);
        assertIssueManager(existing, currentUser);
        DevelopTaskInfo updatedIssue = developTaskManager.changeIssueState(taskId,
            stateRequest == null ? null : stateRequest.getTaskState(), currentUser);
        recordOperation(updatedIssue, currentUser, request, "state",
            DevelopTaskInfo.ISSUE_STATE_CLOSED.equals(updatedIssue.getTaskState()) ? "关闭 Issue" : "重开 Issue");
        return updatedIssue;
    }

    @Operation(summary = "设置或清空唯一负责人", description = "项目成员可将负责人设置为本项目任意成员，支持清空负责人")
    @PutMapping("/{taskId}/assignee")
    @WrapUpResponseBody
    public DevelopTaskInfo assignIssue(@PathVariable String taskId, @RequestBody IssueAssigneeRequest assigneeRequest,
                                       HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        DevelopTaskInfo existing = getIssueAndAssertMember(taskId, currentUser);
        String assignee = assigneeRequest == null ? null : assigneeRequest.getUserCode();
        assertAssigneeIsProjectMember(resolveApplication(existing.getApplicationId(), existing.getTopUnit()), assignee);
        DevelopTaskInfo updatedIssue = developTaskManager.assignIssue(taskId, assignee, currentUser);
        recordOperation(updatedIssue, currentUser, request, "assign", "设置 Issue 负责人");
        return updatedIssue;
    }

    @Operation(summary = "替换自由标签")
    @PutMapping("/{taskId}/labels")
    @WrapUpResponseBody
    public DevelopTaskInfo updateIssueLabels(@PathVariable String taskId, @RequestBody IssueLabelsRequest labelsRequest,
                                             HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        DevelopTaskInfo existing = getIssueAndAssertMember(taskId, currentUser);
        assertIssueManager(existing, currentUser);
        DevelopTaskInfo updatedIssue = developTaskManager.updateIssueLabels(taskId,
            labelsRequest == null ? null : labelsRequest.getLabels(), currentUser);
        recordOperation(updatedIssue, currentUser, request, "labels", "更新 Issue 标签");
        return updatedIssue;
    }

    @Operation(summary = "查询 Issue 评论", description = "只返回 M 类型任务日志，按评论时间正序")
    @GetMapping("/{taskId}/comments")
    @WrapUpResponseBody
    public PageQueryResult<DevelopTaskLog> listIssueComments(@PathVariable String taskId, PageDesc pageDesc,
                                                               HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        DevelopTaskInfo issue = getIssueAndAssertMember(taskId, currentUser);
        return PageQueryResult.createResultMapDict(issue.getTopUnit(),
            developTaskManager.listIssueComments(taskId, pageDesc), pageDesc);
    }

    @Operation(summary = "新增 Issue 评论", description = "评论仅支持新增和查询，不支持编辑、删除")
    @PostMapping("/{taskId}/comments")
    @WrapUpResponseBody
    public DevelopTaskLog addIssueComment(@PathVariable String taskId, @RequestBody IssueCommentRequest commentRequest,
                                          HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        DevelopTaskInfo issue = getIssueAndAssertMember(taskId, currentUser);
        DevelopTaskLog comment = developTaskManager.addIssueComment(taskId,
            commentRequest == null ? null : commentRequest.getContent(), currentUser);
        recordOperation(issue, currentUser, request, "comment", "新增 Issue 评论");
        return comment;
    }

    private ApplicationInfo resolveApplication(String applicationId, String suppliedTopUnit) {
        if (StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.application_id_blank"));
        }
        ApplicationInfo application = applicationManager.getApplicationInfoById(applicationId);
        if (application == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.application_not_found"));
        }
        if (StringUtils.isNotBlank(suppliedTopUnit) && !Strings.CS.equals(suppliedTopUnit, application.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.application_topunit_mismatch"));
        }
        return application;
    }

    private DevelopTaskInfo getIssueAndAssertMember(String taskId, UserInfo currentUser) {
        DevelopTaskInfo issue = developTaskManager.getIssue(taskId);
        if (issue == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.issue_not_found"));
        }
        assertProjectMember(resolveApplication(issue.getApplicationId(), issue.getTopUnit()), currentUser);
        return issue;
    }

    private void assertProjectMember(ApplicationInfo application, UserInfo currentUser) {
        if (isTenantAdmin(application, currentUser) ||
                workGroupManager.getMember(application.getApplicationId(), currentUser.getUserCode()) != null) {
            return;
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
            I18nSupport.getMessage("error.403.not_project_member"));
    }

    private void assertAssigneeIsProjectMember(ApplicationInfo application, String assignee) {
        if (StringUtils.isBlank(assignee)) {
            return;
        }
        WorkGroup member = workGroupManager.getMember(application.getApplicationId(), assignee);
        if (member == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_assignee_not_member"));
        }
    }

    private void assertCanEditIssue(DevelopTaskInfo issue, UserInfo currentUser) {
        ApplicationInfo application = resolveApplication(issue.getApplicationId(), issue.getTopUnit());
        if (canManageIssues(application, currentUser)) {
            return;
        }
        if (Strings.CS.equals(issue.getTaskReporter(), currentUser.getUserCode()) &&
                DevelopTaskInfo.ISSUE_STATE_OPEN.equals(issue.getTaskState())) {
            return;
        }
        throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
            I18nSupport.getMessage("error.403.issue_edit_own_open_only"));
    }

    private void assertIssueManager(DevelopTaskInfo issue, UserInfo currentUser) {
        if (!canManageIssues(resolveApplication(issue.getApplicationId(), issue.getTopUnit()), currentUser)) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                I18nSupport.getMessage("error.403.issue_manage_forbidden"));
        }
    }

    private boolean canManageIssues(ApplicationInfo application, UserInfo currentUser) {
        if (isTenantAdmin(application, currentUser)) {
            return true;
        }
        WorkGroup member = workGroupManager.getMember(application.getApplicationId(), currentUser.getUserCode());
        return member != null && Strings.CS.equalsAny(member.getRoleCode(),
            ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER, ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP);
    }

    private String normalizeTemplateId(String templateId) {
        String normalized = StringUtils.lowerCase(StringUtils.trim(templateId), Locale.ROOT);
        if (!StringUtils.equalsAny(normalized,
                DevelopTaskInfo.ISSUE_TEMPLATE_BUG,
                DevelopTaskInfo.ISSUE_TEMPLATE_FEATURE,
                DevelopTaskInfo.ISSUE_TEMPLATE_TASK,
                DevelopTaskInfo.ISSUE_TEMPLATE_BLANK)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.issue_template_invalid"));
        }
        return normalized;
    }

    private void assertOnlySystemLabel(String labels, String templateId) {
        if (StringUtils.isBlank(labels)) {
            return;
        }
        String systemLabel = switch (templateId) {
            case DevelopTaskInfo.ISSUE_TEMPLATE_BUG -> "bug";
            case DevelopTaskInfo.ISSUE_TEMPLATE_FEATURE -> "feature";
            case DevelopTaskInfo.ISSUE_TEMPLATE_TASK -> "task";
            default -> null;
        };
        for (String label : labels.split(",")) {
            if (!StringUtils.equalsIgnoreCase(StringUtils.trim(label), systemLabel)) {
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.issue_free_label_set_forbidden"));
            }
        }
    }

    private boolean isTenantAdmin(ApplicationInfo application, UserInfo currentUser) {
        if (SecurityMetadata.isTenantAdmin(application.getTopUnit(), currentUser.getUserCode())) {
            return true;
        }
        WorkGroup member = workGroupManager.getMember(application.getTopUnit(), currentUser.getUserCode());
        return member != null && Strings.CS.equalsAny(member.getRoleCode(),
            ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, ConstValueRepo.GROUP_ROLE_TENANT_OWNER);
    }

    private void putFilter(Map<String, Object> filter, String key, String value) {
        if (StringUtils.isNotBlank(value)) {
            filter.put(key, value.trim());
        }
    }

    private void recordOperation(DevelopTaskInfo issue, UserInfo currentUser, HttpServletRequest request,
                                 String method, String content) {
        OperationLogCenter.log(OperationLog.create()
            .module("pmIssue")
            .method(method)
            .user(currentUser.getUserCode())
            .topUnit(issue.getTopUnit())
            .application(issue.getApplicationId())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content(content + "：#" + issue.getIssueNo() + " " + issue.getTaskTitle()));
    }

}
