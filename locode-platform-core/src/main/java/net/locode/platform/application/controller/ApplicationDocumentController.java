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
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;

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

    @Operation(summary = "列出应用设计文档", description = "返回应用下文档的摘要列表（不含文档内容），支持按模块/类型过滤")
    @GetMapping("/list/{applicationId}")
    @WrapUpResponseBody
    public List<ApplicationDocument> listDocuments(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "按模块过滤") @RequestParam(required = false) String moduleId,
            @Parameter(description = "按类型过滤") @RequestParam(required = false) String docType,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkApplicationPower(applicationId, currentUser, false);
        return applicationDocumentManager.listDocumentSummaries(applicationId, moduleId, docType);
    }

    @Operation(summary = "按文档ID读取", description = "requirement 返回纯文本，JSON 型文档返回已解析的对象")
    @GetMapping("/{docId}")
    @WrapUpResponseBody
    public Object getDocumentById(
            @Parameter(description = "文档ID", required = true) @PathVariable String docId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationDocument document = loadDocument(docId);
        checkApplicationPower(document.getApplicationId(), currentUser, false);
        if (ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(document.getDocType())) {
            return applicationDocumentManager.getDocumentContent(docId);
        }
        return applicationDocumentManager.getDocumentJson(docId);
    }

    @Operation(summary = "读取应用级文档", description = "requirement 返回纯文本，JSON 型文档返回已解析的对象")
    @GetMapping("/{applicationId}/{docType}")
    @WrapUpResponseBody
    public Object getApplicationDocument(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "文档类型", required = true) @PathVariable String docType,
            @Parameter(description = "文档名称（无名默认文档省略）") @RequestParam(required = false) String docName,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkApplicationPower(applicationId, currentUser, false);
        return readContent(applicationId, null, docType, docName);
    }

    @Operation(summary = "读取模块级文档", description = "文档不存在返回 null")
    @GetMapping("/{applicationId}/{moduleId}/{docType}")
    @WrapUpResponseBody
    public Object getModuleDocument(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            @Parameter(description = "文档类型", required = true) @PathVariable String docType,
            @Parameter(description = "文档名称（无名默认文档省略）") @RequestParam(required = false) String docName,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkModulePower(applicationId, moduleId, currentUser, false);
        return readContent(applicationId, moduleId, docType, docName);
    }

    @Operation(summary = "新增文档", description = "按元组身份（applicationId/moduleId/docType/docName）创建，已存在报 409")
    @PostMapping
    @WrapUpResponseBody
    public ApplicationDocument createDocument(
            @Parameter(description = "文档信息") @RequestBody(required = false) ApplicationDocument document,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        validateDocument(document);
        checkApplicationPower(document.getApplicationId(), currentUser, true);
        validateContent(document.getDocType(), document.getDocContent());
        ApplicationDocument created = applicationDocumentManager.createDocument(
                document.getApplicationId(), document.getModuleId(), document.getDocType(),
                document.getDocName(), document.getDocContent(), currentUser.getUserCode());
        logOperation(created.getApplicationId(), "create", created, currentUser, request);
        return created;
    }

    @Operation(summary = "修改文档", description = "docId 存在按 id 更新（不存在报 404），否则按元组身份 upsert")
    @PutMapping
    @WrapUpResponseBody
    public ApplicationDocument updateDocument(
            @Parameter(description = "文档信息") @RequestBody(required = false) ApplicationDocument document,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        validateDocument(document);
        validateContent(document.getDocType(), document.getDocContent());
        if (StringUtils.isNotBlank(document.getDocId())) {
            ApplicationDocument existing = loadDocument(document.getDocId());
            checkApplicationPower(existing.getApplicationId(), currentUser, true);
            ApplicationDocument updated = applicationDocumentManager.updateDocumentByDocId(
                    document.getDocId(), document.getDocContent(), currentUser.getUserCode());
            logOperation(existing.getApplicationId(), "update", existing, currentUser, request);
            return updated;
        }
        checkApplicationPower(document.getApplicationId(), currentUser, true);
        ApplicationDocument saved = applicationDocumentManager.saveDocument(
                document.getApplicationId(), document.getModuleId(), document.getDocType(),
                document.getDocName(), document.getDocContent(), currentUser.getUserCode());
        logOperation(saved.getApplicationId(), "update", saved, currentUser, request);
        return saved;
    }

    @Operation(summary = "删除文档", description = "按 DOC_ID 删除，不存在则忽略")
    @DeleteMapping("/{docId}")
    @WrapUpResponseBody
    public ResponseData deleteDocument(
            @Parameter(description = "文档ID", required = true) @PathVariable String docId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationDocument document = loadDocument(docId);
        checkApplicationPower(document.getApplicationId(), currentUser, true);
        applicationDocumentManager.deleteDocument(docId);
        logOperation(document.getApplicationId(), "delete", document, currentUser, request);
        return ResponseData.makeSuccessResponse();
    }

    /**
     * requirement 返回纯文本（Markdown），其余类型按 JSON 对象返回
     */
    private Object readContent(String applicationId, String moduleId, String docType, String docName) {
        if (ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(docType)) {
            return applicationDocumentManager.getDocumentContent(applicationId, moduleId, docType, docName);
        }
        return applicationDocumentManager.getDocumentJson(applicationId, moduleId, docType, docName);
    }

    /**
     * 新增/修改的基础校验
     */
    private void validateDocument(ApplicationDocument document) {
        if (document == null || StringUtils.isBlank(document.getApplicationId())
                || StringUtils.isBlank(document.getDocType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "文档的 applicationId 与 docType 不能为空");
        }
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

    private ApplicationDocument loadDocument(String docId) {
        ApplicationDocument document = applicationDocumentManager.getDocumentById(docId);
        if (document == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    I18nSupport.getMessage("error.604.object_not_found", "ApplicationDocument", docId));
        }
        return document;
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

    private void logOperation(String applicationId, String method, ApplicationDocument document,
                              UserInfo currentUser, HttpServletRequest request) {
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        String action = switch (method) {
            case "create" -> "新增设计文档：";
            case "delete" -> "删除设计文档：";
            default -> "保存设计文档：";
        };
        OperationLogCenter.log(OperationLog.create()
                .module("appDocument").method(method)
                .user(currentUser.getUserCode())
                .topUnit(applicationInfo != null ? applicationInfo.getTopUnit() : null)
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content(action + document.getDocType()
                        + (StringUtils.isNotBlank(document.getDocName()) ? "（" + document.getDocName() + "）" : "")
                        + (document.isApplicationLevel() ? "（应用级）" : "（模块：" + document.getModuleId() + "）")));
    }
}
