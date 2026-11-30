package net.locode.platform.page.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.service.*;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.ResourceBaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.page.service.PagePublicationDigest;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@Tag(name = "页面管理", description = "页面的新建、维护、发布、模版创建")
@Controller
@RequestMapping("/page/info")
public class PageController extends ResourceBaseController {

    @Autowired
    private ResourceIdentityManager resourceIdentityManager;

    @Autowired
    private WorkspaceSyncManager workspaceSyncManager;

    @Autowired
    private ProjectWriteGateManager projectWriteGateManager;

    @Autowired
    private ProjectWriteTargetResolver projectWriteTargetResolver;

    @Autowired
    private PageDefineManager pageDefineManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Autowired
    private ModuleManager moduleManager;

    @Operation(summary = "根据模块查询页面草稿列表", description = "查询指定模块下的所有页面草稿")
    @GetMapping("/draft/module/{moduleId}")
    @WrapUpResponseBody
    public List<PageDraft> listPageDraftsByModule(
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        moduleManager.checkModuleDeveloper(moduleId, currentUser.getUserCode());
        return pageDefineManager.listPageDraftsByModule(moduleId);
    }

    @Operation(summary = "条件查询页面草稿列表", description = "根据自定义条件查询页面草稿")
    @GetMapping("/draft/query")
    @WrapUpResponseBody
    public PageQueryResult<PageDraft> listPageDrafts(PageDesc pageDesc, HttpServletRequest request) {
        Map<String, Object> filterMap = BaseController.collectRequestParameters(request);
        String applicationId = StringBaseOpt.castObjectToString(filterMap.get("applicationId"));
        String moduleId = StringBaseOpt.castObjectToString(filterMap.get("moduleId"));
        if (StringUtils.isBlank(moduleId) && StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                I18nSupport.getMessage("error.611.module_id_required"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        if(StringUtils.isNotBlank(applicationId)){
            applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        }
        if(StringUtils.isNotBlank(moduleId)) {
            moduleManager.checkModuleDeveloper(moduleId, currentUser.getUserCode());
        }
        List<PageDraft> pageDrafts = pageDefineManager.listPageDrafts(filterMap, pageDesc);
        return PageQueryResult.createResult(pageDrafts, pageDesc);
    }

    @Operation(summary = "新增页面草稿", description = "创建新的页面草稿")
    @PostMapping("/draft")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "pageDraft.topUnit", projectId = "pageDraft.applicationId",
        groupRole = ConstValueRepo.GROUP_ROLE_MEMBER)
    @RecordOperationLog(content = "创建页面：{pageDraft.pageName}", module = "page", method = "create", topUnit = "pageDraft.topUnit")
    @Transactional
    public PageDraft createPageDraft(
            @Parameter(description = "页面草稿信息", required = true) @RequestBody PageDraft pageDraft,
            @RequestParam(required = false) String parentId,
            @RequestParam String docType,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.creationApplication(pageDraft == null ? null : pageDraft.getApplicationId(), pageDraft == null ? null : pageDraft.getModuleId());
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertCreationScope(writeApplicationId, pageDraft == null ? null : pageDraft.getApplicationId(), pageDraft == null ? null : pageDraft.getModuleId());
            pageDraft.setApplicationId(writeApplicationId);

            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            pageDraft.setLastUpdator(currentUser.getUserCode());
            if (!List.of("page", "mobile", "react-page").contains(docType)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "无效的页面文件类型");
            }
            WorkspaceSyncOperation operation = WorkspaceSyncOperation.artifact("create", docType,
                    pageDraft.getPageId(), pageDraft.getPageName(), pageDraft);
            operation.getNode().put("parentId", parentId);
            return (PageDraft) workspaceSyncManager.commitArtifact(pageDraft.getApplicationId(), operation, currentUser);
        });
    }

    @Operation(summary = "修改页面草稿", description = "更新已有的页面草稿")
    @PutMapping("/draft")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "pageDraft.topUnit", projectId = "pageDraft.applicationId",
        groupRole = ConstValueRepo.GROUP_ROLE_MEMBER)
    @Transactional
    public PageDraft updatePageDraft(
            @Parameter(description = "页面草稿信息", required = true) @RequestBody PageDraft pageDraft,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("page", pageDraft == null ? null : pageDraft.getPageId(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "page", pageDraft == null ? null : pageDraft.getPageId(), request);

            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            pageDraft.setLastUpdator(currentUser.getUserCode());
            return (PageDraft) workspaceSyncManager.commitArtifact(pageDraft.getApplicationId(),
                    WorkspaceSyncOperation.artifact("update", "page", pageDraft.getPageId(), pageDraft.getPageName(), pageDraft), currentUser);
        });
    }

    @Operation(summary = "获取页面草稿", description = "根据页面ID获取页面草稿信息")
    @Parameter(name = "pageId", description = "页面ID", required = true)
    @GetMapping("/draft/{pageId}")
    @WrapUpResponseBody
    public PageDraft getPageDraft(@PathVariable String pageId, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        PageDraft pageDraft = requirePageDraft(pageId, request);
        applicationManager.checkApplicationDeveloper(pageDraft.getApplicationId(), currentUser.getUserCode());
        if (Boolean.TRUE.equals(pageDraft.isDeleted())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "页面已在回收站，请先恢复再预览");
        }
        return pageDraft;
    }

    @Operation(summary = "发布页面草稿", description = "将草稿发布为正式页面")
    @PostMapping("/publish/{pageId}")
    @WrapUpResponseBody
    @Transactional
    public PageDefine publishPageDraft(
            @Parameter(description = "页面草稿ID", required = true) @PathVariable String pageId,
            @RequestBody(required = false) JSONObject publication,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("page", pageId, request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "page", pageId, request);

            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            PageDraft pageDraft = requirePageDraft(pageId, request);
            applicationManager.checkApplicationDeveloper(pageDraft.getApplicationId(), currentUser.getUserCode());
            PageDefine result = pageDefineManager.publishPageDraft(pageDraft.getPageId(), currentUser.getUserCode(),
                publication == null ? null : publication.getString("expectedDraftDigest"));
            OperationLogCenter.log(OperationLog.create()
                .module("page").method("publish")
                .user(currentUser.getUserCode())
                .topUnit(result.getTopUnit())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("发布页面：" + pageDraft.getPageName() + "(" + pageId + ")"));
            projectWriteGateManager.markChanged(writeApplicationId);
            return result;
        });
    }

    @Operation(summary = "查询应用页面发布状态", description = "批量比较草稿与正式定义，不返回页面正文")
    @GetMapping("/publication-status")
    @WrapUpResponseBody
    public List<net.locode.platform.page.dto.PagePublicationStatus> listPublicationStatus(
            @RequestParam String applicationId, HttpServletRequest request) {
        applicationManager.checkApplicationDeveloper(applicationId, SessionDataUtils.assertGetSessionUserCode(request));
        return pageDefineManager.listPublicationStatus(applicationId);
    }

    @Operation(summary = "移动页面到回收站", description = "将页面草稿和已发布信息移动到回收站")
    @PostMapping("/recycle/{pageId}")
    @WrapUpResponseBody
    @Transactional
    public void movePageToRecycleBin(
            @Parameter(description = "页面ID", required = true) @PathVariable String pageId,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("page", pageId, request);
        projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "page", pageId, request);

            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            PageDraft pageDraft = requirePageDraft(pageId, request);
            applicationManager.checkApplicationDeveloper(pageDraft.getApplicationId(), currentUser.getUserCode());
            OperationLogCenter.log(OperationLog.create()
                .module("page").method("delete")
                .user(currentUser.getUserCode())
                .topUnit(pageDraft.getTopUnit())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("移动页面到回收站：" + pageDraft.getPageName() + "(" + pageId + ")"));
            workspaceSyncManager.commitArtifact(pageDraft.getApplicationId(),
                    WorkspaceSyncOperation.artifact("delete", "page", pageDraft.getPageId(), null, null), currentUser);
            return null;
        });
    }

    @Operation(summary = "查询回收站")
    @GetMapping("/recycle")
    @WrapUpResponseBody
    public PageQueryResult<PageDraft> listRecycleBin(PageDesc pageDesc, HttpServletRequest request) {
        Map<String, Object> filterMap = BaseController.collectRequestParameters(request);
        String applicationId = StringBaseOpt.castObjectToString(filterMap.get("applicationId"));
        if (StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                I18nSupport.getMessage("error.611.application_id_blank"));
        }
        applicationManager.checkApplicationDeveloper(applicationId, SessionDataUtils.assertGetSessionUserCode(request));
        filterMap.put("deleted", true);
        List<PageDraft> pageDrafts = pageDefineManager.listPageDrafts(filterMap, pageDesc);
        return PageQueryResult.createResult(pageDrafts, pageDesc);
    }

    @Operation(summary = "从回收站恢复页面", description = "从回收站恢复页面草稿和已发布信息")
    @PostMapping("/recover/{pageId}")
    @WrapUpResponseBody
    @Transactional
    public void recoverPageFromRecycleBin(
            @Parameter(description = "页面ID", required = true) @PathVariable String pageId,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("page", pageId, request);
        projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "page", pageId, request);

            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            PageDraft pageDraft = requirePageDraft(pageId, request);
            applicationManager.checkApplicationDeveloper(pageDraft.getApplicationId(), currentUser.getUserCode());
            OperationLogCenter.log(OperationLog.create()
                .module("page").method("update")
                .user(currentUser.getUserCode())
                .topUnit(pageDraft.getTopUnit())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("从回收站恢复页面：" + pageDraft.getPageName() + "(" + pageId + ")"));
            workspaceSyncManager.commitArtifact(pageDraft.getApplicationId(),
                    WorkspaceSyncOperation.artifact("restore", "page", pageDraft.getPageId(), null, null), currentUser);
            return null;
        });
    }

    @Operation(summary = "从回收站删除页面", description = "永久删除回收站中的页面")
    @PostMapping("/clearRecycle")
    @Transactional
    @WrapUpResponseBody
    public void deletePageFromRecycleBin(@RequestBody JSONArray pageIds,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        if (pageIds == null || pageIds.isEmpty()) return;
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("page", pageIds.getString(0), request);
        projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "page", pageIds.getString(0), request);

            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            List<String> pageIdList = pageIds.toJavaList(String.class);
            if(pageIdList.isEmpty()) return null;
            PageDraft pageDraft = pageDefineManager.getPageDraft(pageIdList.get(0));
            if(pageDraft == null) return null;
            applicationManager.checkApplicationDeveloper(pageDraft.getApplicationId(), currentUser.getUserCode());

            for (String id : pageIdList) {
                projectWriteTargetResolver.assertResourceScope(writeApplicationId, "page", id, request);
            }

            for (String id : pageIdList) {
                workspaceSyncManager.commitArtifact(pageDraft.getApplicationId(),
                        WorkspaceSyncOperation.artifact("purge", "page", id, null, null), currentUser);
            }

            OperationLogCenter.log(OperationLog.create()
                    .module("page").method("delete")
                    .user(currentUser.getUserCode())
                    .topUnit(pageDraft.getTopUnit())
                    .loginIp(WebOptUtils.getRequestAddr(request))
                    .content("永久删除页面：" + pageIds.toJSONString()));
            return null;
        });
    }

    @Operation(summary = "获取页面定义JSON", description = "根据页面ID获取页面定义的JSON内容，自动根据设备类型返回PC端或移动端页面")
    @Parameter(name = "pageId", description = "页面ID", required = true)
    @GetMapping("/definition/{pageId}")
    @WrapUpResponseBody
    public JSONObject getPageDefinition(@PathVariable String pageId, HttpServletRequest request) {
        String remoteId = resolvePageId(pageId, request);
        PageDefine page = pageDefineManager.getPageDefine(remoteId);
        if (page == null) {
            PageDraft draft = pageDefineManager.getPageDraft(remoteId);
            if (draft == null) throw ResourceIdentityManager.missing();
            ResourceIdentityManager.assertApplication(request, draft.getApplicationId());
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    Boolean.TRUE.equals(draft.isDeleted()) ? "页面已在回收站，请先恢复" : "页面尚未发布，请发布后访问正式版本");
        }
        ResourceIdentityManager.assertApplication(request, page.getApplicationId());
        if (Boolean.TRUE.equals(page.isDeleted())) throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "页面已在回收站，请先恢复");
        boolean mobile = WebOptUtils.isMobileDevice(request);
        JSONObject content;
        if (!mobile && page.getPageDefinition() != null && page.getPageDefinition().containsKey("assistantActions")) {
            // The digest binds the exact definition and structure returned to this mounted instance.
            content = JSONObject.of("page", page.getPageDefinition(), "structure", page.getDataStructure(),
                "definitionDigest", PagePublicationDigest.digest(page));
        } else {
            content = mobile ? pageDefineManager.getAppPageDefJson(remoteId) : pageDefineManager.getPcPageDefJson(remoteId);
        }
        if (content == null) throw ResourceIdentityManager.missing();
        content.put("pageId", page.getPageId());
        if (StringUtils.isNotBlank(page.getPageName())) {
            content.put("pageName", page.getPageName());
        }
        content.put("applicationId", page.getApplicationId());
        content.put("topUnit", page.getTopUnit());
        return content;
    }

    @Operation(summary = "获取页面草稿定义JSON", description = "根据页面ID获取页面草稿定义的JSON内容，自动根据设备类型返回PC端或移动端页面")
    @Parameter(name = "pageId", description = "页面ID", required = true)
    @GetMapping("/draftDefinition/{pageId}")
    @WrapUpResponseBody
    @CertificateFilter
    public JSONObject getPageDraftDefinition(@PathVariable String pageId, HttpServletRequest request) {
        PageDraft page = getPageDraft(pageId, request);
        return WebOptUtils.isMobileDevice(request)
                ? pageDefineManager.getAppPageDraftDefJson(page.getPageId())
                : pageDefineManager.getPcPageDraftDefJson(page.getPageId());
    }

    private String resolvePageId(String pageId, HttpServletRequest request) {
        return ResourceIdentityManager.hasReferenceHeaders(request)
                ? resourceIdentityManager.resolve(request, "page", pageId) : pageId;
    }

    private PageDraft requirePageDraft(String pageId, HttpServletRequest request) {
        PageDraft page = pageDefineManager.getPageDraft(resolvePageId(pageId, request));
        if (page == null) throw ResourceIdentityManager.missing();
        ResourceIdentityManager.assertApplication(request, page.getApplicationId());
        return page;
    }
}
