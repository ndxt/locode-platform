package net.locode.platform.pm.controller;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.pm.dto.HelpDocContentRequest;
import net.locode.platform.pm.po.HelpDoc;
import net.locode.platform.pm.service.HelpDocManager;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Tag(name = "项目文档", description = "项目帮助文档、操作手册和开发指南")
@Controller
@RequestMapping("/pm/help")
public class HelpDocController extends BaseController {

    @Autowired
    private HelpDocManager helpDocManager;

    @Autowired
    private ApplicationManager applicationManager;

    //匿名访问接口
    @Operation(summary = "获取项目文档树", description = "获取项目的文档树状结构目录")
    @GetMapping("/tree/{applicationId}")
    @WrapUpResponseBody
    public JSONArray getDocTree(
            @Parameter(description = "应用ID", required = true, example = "app123")
            @PathVariable String applicationId) {
        return helpDocManager.getDocTree(applicationId);
    }

    //匿名访问接口。必须限定租户或应用，禁止跨租户检索帮助文档。
    @Operation(summary = "全文检索帮助文档", description = "按关键字全文检索帮助文档，topUnit 和 applicationId 至少提供一个")
    @GetMapping("/search")
    @WrapUpResponseBody
    public PageQueryResult<Map<String, Object>> fullSearch(
            @Parameter(description = "租户代码，与 applicationId 至少提供一个")
            @RequestParam(required = false) String topUnit,
            @Parameter(description = "应用ID，与 topUnit 至少提供一个")
            @RequestParam(required = false) String applicationId,
            @Parameter(description = "全文检索关键字")
            @RequestParam(required = false) String keyWord,
            @Parameter(description = "分页信息") PageDesc pageDesc) {
        if (StringUtils.isBlank(topUnit) && StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.helpdoc_search_scope_required"));
        }

        Map<String, Object> searchQuery = new HashMap<>(2);
        if (StringUtils.isNotBlank(topUnit)) {
            searchQuery.put("topUnit", topUnit);
        }
        if (StringUtils.isNotBlank(applicationId)) {
            searchQuery.put("applicationId", applicationId);
        }
        List<Map<String, Object>> result = helpDocManager.fullSearch(searchQuery, keyWord, pageDesc);
        return PageQueryResult.createResult(result, pageDesc);
    }

    //匿名访问接口
    @Operation(summary = "获取文档内容", description = "获取指定文档的详细内容")
    @GetMapping("/{docId}")
    @WrapUpResponseBody
    public HelpDoc getHelpDoc(
            @Parameter(description = "文档ID", required = true, example = "doc123")
            @PathVariable String docId) {
        return helpDocManager.getHelpDoc(docId);
    }

    @Operation(summary = "创建项目文档", description = "创建新的项目文档")
    @PostMapping
    @WrapUpResponseBody
    @RecordOperationLog(content = "创建项目文档：{helpDoc.docTitle}", module = "helpDoc", method = "create", topUnit = "helpDoc.topUnit")
    public HelpDoc createHelpDoc(
            @Parameter(description = "文档信息", required = true)
            @RequestBody HelpDoc helpDoc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = resolveApplication(helpDoc.getApplicationId(), helpDoc.getTopUnit());
        SecurityMetadata.assertAdminOrDeveloper(application.getTopUnit(), application.getApplicationId(), currentUser.getUserCode());
        helpDoc.setTopUnit(application.getTopUnit());
        helpDoc.setLastUpdator(currentUser.getUserCode());
        helpDocManager.createHelpDoc(helpDoc);
        return helpDoc;
    }

    @Operation(summary = "更新文档信息", description = "更新文档的标题、归属等信息，不包括内容")
    @PutMapping
    @WrapUpResponseBody
    @RecordOperationLog(content = "修改项目文档：{helpDoc.docTitle}", module = "helpDoc", method = "update", topUnit = "helpDoc.topUnit")
    public void updateHelpDoc(
            @Parameter(description = "文档信息", required = true)
            @RequestBody HelpDoc helpDoc,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        if (StringUtils.isBlank(helpDoc.getDocId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.doc_id_required"));
        }
        HelpDoc existing = helpDocManager.getHelpDoc(helpDoc.getDocId());
        assertUserCanEditDoc(existing, request);
        if ((StringUtils.isNotBlank(helpDoc.getApplicationId()) && !Strings.CS.equals(helpDoc.getApplicationId(), existing.getApplicationId())) ||
                (StringUtils.isNotBlank(helpDoc.getTopUnit()) && !Strings.CS.equals(helpDoc.getTopUnit(), existing.getTopUnit()))) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.helpdoc_scope_mismatch"));
        }
        helpDoc.setApplicationId(existing.getApplicationId());
        helpDoc.setTopUnit(existing.getTopUnit());
        if (helpDoc.getOpenEdit() == null) {
            helpDoc.setOpenEdit(existing.getOpenEdit());
        }
        helpDoc.setLastUpdator(currentUser.getUserCode());
        helpDocManager.updateHelpDoc(helpDoc);
    }


    private void assertUserCanEditDoc(HelpDoc helpDoc, HttpServletRequest request){
        if(helpDoc == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.doc_not_found"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationInfo application = resolveApplication(helpDoc.getApplicationId(), helpDoc.getTopUnit());
        SecurityMetadata.assertAdminOrDeveloper(application.getTopUnit(), application.getApplicationId(), currentUser.getUserCode());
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

    @Operation(summary = "更新文档内容", description = "更新文档的具体内容")
    @PutMapping("/content")
    @WrapUpResponseBody
    public void updateHelpDocContent(
            @Parameter(description = "文档ID", required = true, example = "doc123")
            @RequestParam String docId,
            @Parameter(description = "文档正文", required = true)
            @RequestBody HelpDocContentRequest content, HttpServletRequest request) {
        HelpDoc helpDoc = helpDocManager.getHelpDoc(docId);
        assertUserCanEditDoc(helpDoc, request);
        if (content == null || content.getDocFile() == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.helpdoc_content_required"));
        }
        helpDocManager.updateHelpDocContent(docId, content.getDocFile());
        OperationLogCenter.log(OperationLog.create()
            .module("helpDoc").method("update")
            .user(SessionDataUtils.assertGetSessionUser(request).getUserCode())
            .topUnit(helpDoc.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("更新文档内容：" + helpDoc.getDocTitle() + "(" + docId + ")"));
    }

    @Operation(summary = "删除项目文档", description = "删除指定的项目文档，如果存在子文档则不能删除")
    @DeleteMapping("/{docId}")
    @WrapUpResponseBody
    public void deleteHelpDoc(
            @Parameter(description = "文档ID", required = true, example = "doc123")
            @PathVariable String docId, HttpServletRequest request) {
        HelpDoc helpDoc = helpDocManager.getHelpDoc(docId);
        assertUserCanEditDoc(helpDoc, request);
        helpDocManager.deleteHelpDoc(helpDoc);
        OperationLogCenter.log(OperationLog.create()
            .module("helpDoc").method("delete")
            .user(SessionDataUtils.assertGetSessionUser(request).getUserCode())
            .topUnit(helpDoc.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除项目文档：" + helpDoc.getDocTitle() + "(" + docId + ")"));
    }

    @Operation(summary = "移动项目文档", description = "移动文档到新的父文档下，并设置排序")
    @PutMapping("/move")
    @WrapUpResponseBody
    public void moveHelpDoc(
            @Parameter(description = "文档ID", required = true, example = "doc123")
            @RequestParam String docId,
            @Parameter(description = "新的父文档ID", example = "parentDoc123")
            @RequestParam(required = false) String newParentDocId,
            @Parameter(description = "文档排序号", example = "1")
            @RequestParam(required = false) Integer docOrder, HttpServletRequest request) {
        HelpDoc helpDoc = helpDocManager.getHelpDoc(docId);
        assertUserCanEditDoc(helpDoc, request);
        helpDocManager.moveHelpDoc(helpDoc, newParentDocId, docOrder);
        OperationLogCenter.log(OperationLog.create()
            .module("helpDoc").method("update")
            .user(SessionDataUtils.assertGetSessionUser(request).getUserCode())
            .topUnit(helpDoc.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("移动项目文档：" + helpDoc.getDocTitle() + "(" + docId + ")"));
    }

}
