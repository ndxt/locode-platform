package net.locode.platform.pm.controller;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.HistoryVersion;
import net.locode.platform.application.service.HistoryManager;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.pm.po.HelpDoc;
import net.locode.platform.pm.service.HelpDocManager;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "项目文档", description = "项目帮助文档、操作手册和开发指南")
@Controller
@RequestMapping("/pm/document")
public class HelpDocController extends BaseController {

    @Autowired
    private HelpDocManager helpDocManager;

    @Autowired
    private HistoryManager historyManager;

    @Operation(summary = "获取项目文档树", description = "获取项目的文档树状结构目录")
    @GetMapping("/tree/{applicationId}")
    @WrapUpResponseBody
    @CertificateFilter(projectId = "applicationId")
    public JSONArray getDocTree(
            @Parameter(description = "应用ID", required = true, example = "app123")
            @PathVariable String applicationId) {
        return helpDocManager.getDocTree(applicationId);
    }

    @Operation(summary = "获取文档内容", description = "获取指定文档的详细内容")
    @GetMapping("/{docId}")
    @WrapUpResponseBody
    @CertificateFilter
    public HelpDoc getHelpDoc(
            @Parameter(description = "文档ID", required = true, example = "doc123")
            @PathVariable String docId) {
        return helpDocManager.getHelpDoc(docId);
    }

    @Operation(summary = "创建项目文档", description = "创建新的项目文档")
    @PostMapping("/")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "helpDoc.topUnit", projectId = "helpDoc.applicationId",
            groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP)
    public void createHelpDoc(
            @Parameter(description = "文档信息", required = true)
            @RequestBody HelpDoc helpDoc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        helpDoc.setLastUpdator(currentUser.getUserCode());
        helpDocManager.createHelpDoc(helpDoc);
    }

    @Operation(summary = "更新文档信息", description = "更新文档的标题、归属等信息，不包括内容")
    @PutMapping("/")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "helpDoc.topUnit", projectId = "helpDoc.applicationId",
            groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP)
    public void updateHelpDoc(
            @Parameter(description = "文档信息", required = true)
            @RequestBody HelpDoc helpDoc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        helpDoc.setLastUpdator(currentUser.getUserCode());
        helpDocManager.updateHelpDoc(helpDoc);
    }

    @Operation(summary = "更新文档内容", description = "更新文档的具体内容")
    @PutMapping("/content")
    @WrapUpResponseBody
    @CertificateFilter
    public void updateHelpDocContent(
            @Parameter(description = "文档ID", required = true, example = "doc123")
            @RequestParam String docId,
            @Parameter(description = "文档内容，富文本", required = true)
            @RequestBody String docFile) {
        helpDocManager.updateHelpDocContent(docId, docFile);
    }

    @Operation(summary = "删除项目文档", description = "删除指定的项目文档，如果存在子文档则不能删除")
    @DeleteMapping("/{docId}")
    @WrapUpResponseBody
    @CertificateFilter
    public void deleteHelpDoc(
            @Parameter(description = "文档ID", required = true, example = "doc123")
            @PathVariable String docId) {
        helpDocManager.deleteHelpDoc(docId);
    }

    @Operation(summary = "移动项目文档", description = "移动文档到新的父文档下，并设置排序")
    @PutMapping("/move")
    @WrapUpResponseBody
    @CertificateFilter
    public void moveHelpDoc(
            @Parameter(description = "文档ID", required = true, example = "doc123")
            @RequestParam String docId,
            @Parameter(description = "新的父文档ID", example = "parentDoc123")
            @RequestParam(required = false) String newParentDocId,
            @Parameter(description = "文档排序号", example = "1")
            @RequestParam(required = false) Integer docOrder) {
        helpDocManager.moveHelpDoc(docId, newParentDocId, docOrder);
    }

    @Operation(summary = "保存文档历史版本", description = "将当前文档内容保存为历史版本")
    @PostMapping("/history")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "historyVersion.topUnit", projectId = "historyVersion.applicationId",
            groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP)
    public void saveDocHistory(
            @Parameter(description = "历史版本信息", required = true)
            @RequestBody HistoryVersion historyVersion,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        historyVersion.setCreator(currentUser.getUserCode());
        historyVersion.setType("D");
        historyManager.saveHistoryVersion(historyVersion);
    }

    @Operation(summary = "获取文档历史版本列表", description = "获取指定文档的所有历史版本")
    @GetMapping("/history/{docId}")
    @WrapUpResponseBody
    @CertificateFilter
    public PageQueryResult<HistoryVersion> listDocHistory(
            @Parameter(description = "文档ID", required = true, example = "doc123")
            @PathVariable String docId,
            PageDesc pageDesc) {
        List<HistoryVersion> versions = historyManager.listHistoryVersions(docId, pageDesc);
        return PageQueryResult.createResult(versions, pageDesc);
    }

    @Operation(summary = "恢复历史版本", description = "将文档内容恢复到指定的历史版本")
    @PutMapping("/history/restore/{versionId}")
    @WrapUpResponseBody
    @CertificateFilter
    public void restoreDocHistory(
            @Parameter(description = "历史版本ID", required = true, example = "version123")
            @PathVariable String versionId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        HistoryVersion version = historyManager.getHistoryVersion(versionId);
        if (version != null && version.getContent() != null) {
            helpDocManager.updateHelpDocContent(version.getRelationId(), version.getContent());
            HelpDoc helpDoc = helpDocManager.getHelpDoc(version.getRelationId());
            if (helpDoc != null) {
                helpDoc.setLastUpdator(currentUser.getUserCode());
                helpDocManager.updateHelpDoc(helpDoc);
            }
        }
    }
}
