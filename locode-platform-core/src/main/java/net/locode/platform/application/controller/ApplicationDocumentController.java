package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSON;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;

import java.util.List;

@Tag(name = "应用设计文档接口", description = "应用/模块设计期文档（需求、ER设计、测试统计等）的统一读写")
@Controller
@RequestMapping("/app/document")
public class ApplicationDocumentController extends BaseController {

    @Autowired
    private ApplicationDocumentManager applicationDocumentManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Autowired
    private ModuleManager moduleManager;

    @Operation(summary = "列出应用设计文档", description = "返回应用下全部文档的摘要列表（不含文档内容）")
    @GetMapping("/list/{applicationId}")
    @WrapUpResponseBody
    public List<ApplicationDocument> listDocuments(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkApplicationPower(applicationId, currentUser, false);
        return applicationDocumentManager.listDocumentSummaries(applicationId);
    }

    @Operation(summary = "读取应用级文档", description = "requirement 返回纯文本，JSON 型文档返回已解析的对象")
    @GetMapping("/{applicationId}/{docType}")
    @WrapUpResponseBody
    public Object getApplicationDocument(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "文档类型", required = true) @PathVariable String docType,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkApplicationPower(applicationId, currentUser, false);
        return readContent(applicationId, null, docType);
    }

    @Operation(summary = "保存应用级文档", description = "不存在则创建，存在则更新内容与摘要")
    @PutMapping("/{applicationId}/{docType}")
    @WrapUpResponseBody
    public ResponseData saveApplicationDocument(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "文档类型", required = true) @PathVariable String docType,
            @RequestBody(required = false) String content,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkApplicationPower(applicationId, currentUser, true);
        validateContent(docType, content);
        applicationDocumentManager.saveDocument(applicationId, null, docType, content, currentUser.getUserCode());
        logOperation(applicationId, "update", docType, null, currentUser, request);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "读取模块级文档", description = "文档不存在返回 null")
    @GetMapping("/{applicationId}/{moduleId}/{docType}")
    @WrapUpResponseBody
    public Object getModuleDocument(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            @Parameter(description = "文档类型", required = true) @PathVariable String docType,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkModulePower(applicationId, moduleId, currentUser, false);
        return readContent(applicationId, moduleId, docType);
    }

    @Operation(summary = "保存模块级文档", description = "不存在则创建，存在则更新内容与摘要")
    @PutMapping("/{applicationId}/{moduleId}/{docType}")
    @WrapUpResponseBody
    public ResponseData saveModuleDocument(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            @Parameter(description = "文档类型", required = true) @PathVariable String docType,
            @RequestBody(required = false) String content,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkModulePower(applicationId, moduleId, currentUser, true);
        validateContent(docType, content);
        applicationDocumentManager.saveDocument(applicationId, moduleId, docType, content, currentUser.getUserCode());
        logOperation(applicationId, "update", docType, moduleId, currentUser, request);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除模块级文档", description = "删除指定类型的模块文档，不存在则忽略")
    @DeleteMapping("/{applicationId}/{moduleId}/{docType}")
    @WrapUpResponseBody
    public ResponseData deleteModuleDocument(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            @Parameter(description = "文档类型", required = true) @PathVariable String docType,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkModulePower(applicationId, moduleId, currentUser, true);
        applicationDocumentManager.deleteDocument(applicationId, moduleId, docType);
        logOperation(applicationId, "delete", docType, moduleId, currentUser, request);
        return ResponseData.makeSuccessResponse();
    }

    /**
     * requirement 返回纯文本（Markdown），其余类型按 JSON 对象返回
     */
    private Object readContent(String applicationId, String moduleId, String docType) {
        if (ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(docType)) {
            return applicationDocumentManager.getDocumentContent(applicationId, moduleId, docType);
        }
        return applicationDocumentManager.getDocumentJson(applicationId, moduleId, docType);
    }

    /**
     * JSON 型文档保存前校验内容为合法 JSON（空内容放行，等价于清空）
     */
    private void validateContent(String docType, String content) {
        if (!ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(docType)
                && StringUtils.isNotBlank(content) && !JSON.isValid(content)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "文档内容不是合法的JSON: " + docType);
        }
    }

    private void checkApplicationPower(String applicationId, UserInfo currentUser, boolean needWrite) {
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.604.application_not_found"));
        }
        if (needWrite) {
            SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(),
                    applicationId, currentUser.getUserCode());
        } else {
            SecurityMetadata.assertTenantUser(applicationInfo.getTopUnit(), currentUser.getUserCode());
        }
    }

    private void checkModulePower(String applicationId, String moduleId,
                                  UserInfo currentUser, boolean needWrite) {
        ModuleInfo moduleInfo = moduleManager.getModuleById(moduleId);
        if (moduleInfo == null || !StringUtils.equals(applicationId, moduleInfo.getApplicationId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.604.module_not_found"));
        }
        checkApplicationPower(applicationId, currentUser, needWrite);
    }

    private void logOperation(String applicationId, String method, String docType,
                              String moduleId, UserInfo currentUser, HttpServletRequest request) {
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        OperationLogCenter.log(OperationLog.create()
                .module("appDocument").method(method)
                .user(currentUser.getUserCode())
                .topUnit(applicationInfo != null ? applicationInfo.getTopUnit() : null)
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("保存设计文档：" + docType
                        + (moduleId != null ? "（模块：" + moduleId + "）" : "（应用级）")));
    }
}
