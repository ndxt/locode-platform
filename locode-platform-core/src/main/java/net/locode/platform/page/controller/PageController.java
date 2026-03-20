package net.locode.platform.page.controller;

import com.alibaba.fastjson2.JSONObject;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.controller.ResourceBaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.page.service.PageDefineManager;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

@Tag(name = "页面管理", description = "页面的新建、维护、发布、模版创建")
@Controller
@RequestMapping("/page/info")
public class PageController extends ResourceBaseController {

    @Autowired
    private PageDefineManager pageDefineManager;

    @Operation(summary = "新增页面草稿", description = "创建新的页面草稿")
    @PostMapping("/draft")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "pageDraft.topUnit", projectId = "pageDraft.applicationId",
        groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP)
    public PageDraft createPageDraft(
            @Parameter(description = "页面草稿信息", required = true) @RequestBody PageDraft pageDraft,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        pageDraft.setLastUpdator(currentUser.getUserCode());
        return pageDefineManager.createPageDraft(pageDraft);
    }

    @Operation(summary = "修改页面草稿", description = "更新已有的页面草稿")
    @PutMapping("/draft")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "pageDraft.topUnit", projectId = "pageDraft.applicationId",
        groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP)
    public PageDraft updatePageDraft(
            @Parameter(description = "页面草稿信息", required = true) @RequestBody PageDraft pageDraft,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        pageDraft.setLastUpdator(currentUser.getUserCode());
        return pageDefineManager.updatePageDraft(pageDraft);
    }

    @Operation(summary = "获取页面草稿", description = "根据页面ID获取页面草稿信息")
    @Parameter(name = "pageId", description = "页面ID", required = true)
    @GetMapping("/draft/{pageId}")
    @WrapUpResponseBody
    public PageDraft getPageDraft(@PathVariable String pageId, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        PageDraft pageDraft = pageDefineManager.getPageDraft(pageId);
        SecurityMetadata.assertAdminOrDeveloper(pageDraft.getTopUnit(),
                pageDraft.getApplicationId(), currentUser.getUserCode());
        return pageDraft;
    }

    @Operation(summary = "发布页面草稿", description = "将草稿发布为正式页面")
    @PostMapping("/publish/{pageId}")
    @WrapUpResponseBody
    public PageDefine publishPageDraft(
            @Parameter(description = "页面草稿ID", required = true) @PathVariable String pageId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        PageDraft pageDraft = pageDefineManager.getPageDraft(pageId);
        SecurityMetadata.assertAdminOrDeveloper(pageDraft.getTopUnit(),
                pageDraft.getApplicationId(), currentUser.getUserCode());
        return pageDefineManager.publishPageDraft(pageId, currentUser.getUserCode());
    }

    @Operation(summary = "移动页面到回收站", description = "将页面草稿和已发布信息移动到回收站")
    @PostMapping("/recycle/{pageId}")
    @WrapUpResponseBody
    public void movePageToRecycleBin(
            @Parameter(description = "页面ID", required = true) @PathVariable String pageId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        PageDraft pageDraft = pageDefineManager.getPageDraft(pageId);
        SecurityMetadata.assertAdminOrDeveloper(pageDraft.getTopUnit(),
                pageDraft.getApplicationId(), currentUser.getUserCode());
        pageDefineManager.moveToRecycleBin(pageId);
    }

    @Operation(summary = "从回收站恢复页面", description = "从回收站恢复页面草稿和已发布信息")
    @PostMapping("/recover/{pageId}")
    @WrapUpResponseBody
    public void recoverPageFromRecycleBin(
            @Parameter(description = "页面ID", required = true) @PathVariable String pageId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        PageDraft pageDraft = pageDefineManager.getPageDraft(pageId);
        SecurityMetadata.assertAdminOrDeveloper(pageDraft.getTopUnit(),
                pageDraft.getApplicationId(), currentUser.getUserCode());
        pageDefineManager.recoverFromRecycleBin(pageId);
    }

    @Operation(summary = "从回收站删除页面", description = "永久删除回收站中的页面")
    @DeleteMapping("/recycle")
    @WrapUpResponseBody
    public void deletePageFromRecycleBin(
            @Parameter(description = "页面ID", required = true) @RequestParam String pageId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        PageDraft pageDraft = pageDefineManager.getPageDraft(pageId);
        SecurityMetadata.assertAdminOrDeveloper(pageDraft.getTopUnit(),
                pageDraft.getApplicationId(), currentUser.getUserCode());
        pageDefineManager.deleteFromRecycleBin(pageDraft.getApplicationId(), pageId);
    }

    @Operation(summary = "获取页面定义JSON", description = "根据页面ID获取页面定义的JSON内容，自动根据设备类型返回PC端或移动端页面")
    @Parameter(name = "pageId", description = "页面ID", required = true)
    @GetMapping("/definition/{pageId}")
    @WrapUpResponseBody
    public JSONObject getPageDefinition(@PathVariable String pageId, HttpServletRequest request) {
        if (isMobileDevice(request)) {
            return pageDefineManager.getAppPageDefJson(pageId);
        }
        return pageDefineManager.getPcPageDefJson(pageId);
    }

    @Operation(summary = "获取页面草稿定义JSON", description = "根据页面ID获取页面草稿定义的JSON内容，自动根据设备类型返回PC端或移动端页面")
    @Parameter(name = "pageId", description = "页面ID", required = true)
    @GetMapping("/draftDefinition/{pageId}")
    @WrapUpResponseBody
    @CertificateFilter
    public JSONObject getPageDraftDefinition(@PathVariable String pageId, HttpServletRequest request) {
        if (isMobileDevice(request)) {
            return pageDefineManager.getAppPageDraftDefJson(pageId);
        }
        return pageDefineManager.getPcPageDraftDefJson(pageId);
    }

    private boolean isMobileDevice(HttpServletRequest request) {
        String userAgent = request.getHeader("User-Agent");
        if (userAgent == null) {
            return false;
        }
        userAgent = userAgent.toLowerCase();
        return userAgent.contains("mobile") || userAgent.contains("android")
            || userAgent.contains("iphone") || userAgent.contains("ipad")
            || userAgent.contains("ipod") || userAgent.contains("windows phone");
    }

}
