package net.locode.platform.application.controller;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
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
import net.locode.platform.resource.service.TableDesignDocumentWriteGuard;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "应用设计文档接口", description = "应用设计期文档（需求、计划、ER设计、测试统计等）的统一读写")
@Controller
@RequestMapping("/app/document")
public class ApplicationDocumentController extends BaseController {

    @Autowired
    private ApplicationDocumentManager applicationDocumentManager;

    @Autowired
    private WorkspaceSyncManager workspaceSyncManager;

    @Autowired
    private ProjectWriteGateManager projectWriteGateManager;

    @Autowired
    private ProjectWriteTargetResolver projectWriteTargetResolver;

    @Autowired
    private ApplicationManager applicationManager;

    @Autowired
    private TableDesignDocumentWriteGuard tableDesignWriteGuard;

    @Operation(summary = "列出应用设计文档", description = "返回应用下文档的摘要列表（不含文档内容），支持按类型过滤")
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

    @Operation(summary = "按文档ID读取", description = "requirement/plan 返回纯文本，JSON 型文档返回已解析的对象")
    @GetMapping("/{docId}")
    @WrapUpResponseBody
    public Object getDocumentById(
            @Parameter(description = "文档ID", required = true) @PathVariable String docId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        ApplicationDocument document = loadDocument(docId);
        checkApplicationPower(document.getApplicationId(), currentUser, false);
        if (ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(document.getDocType())
                || ApplicationDocument.DOC_TYPE_DEVELOP_PLAN.equals(document.getDocType())) {
            return applicationDocumentManager.getDocumentContent(docId);
        }
        return applicationDocumentManager.getDocumentJson(docId);
    }

    @Operation(summary = "读取应用级文档", description = "requirement/plan 返回纯文本，JSON 型文档返回已解析的对象")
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

    @Operation(summary = "更新单个测试目标的统计", description = "锁定应用 testStats 文档并合并，保留其他目标统计")
    @PutMapping("/test-stats/{applicationId}/{targetId}")
    @WrapUpResponseBody
    public void updateTestStatistics(@PathVariable String applicationId, @PathVariable String targetId,
            @RequestBody JSONObject statistics, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        checkApplicationPower(applicationId, currentUser, true);
        applicationDocumentManager.updateTestStatistics(applicationId, targetId, statistics, currentUser.getUserCode());
    }

    @Operation(summary = "只读核验数据库设计来源", description = "区分创建和更新，核验当前应用、文档及新变更共享表来源，不创建草稿、文档或物理表")
    @PostMapping("/validate-table-design/{applicationId}")
    @WrapUpResponseBody
    public JSONObject validateTableDesign(@PathVariable String applicationId,
            @RequestBody JSONObject input, HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        checkApplicationPower(applicationId, user, true);
        if (input == null || !java.util.Set.of("operation", "moduleId", "docId", "content").containsAll(input.keySet())
                || !(input.get("content") instanceof JSONObject)
                || !(input.get("operation") instanceof String operation)
                || !java.util.Set.of("create", "update").contains(operation))
            throw tableDesignInputInvalid();
        String docId = tableDesignOptionalId(input, "docId", false);
        String moduleId = tableDesignOptionalId(input, "moduleId", true);
        boolean creating = "create".equals(operation);
        ApplicationDocument target;
        if (creating) {
            projectWriteTargetResolver.assertCreationScope(applicationId, applicationId, moduleId);
            target = new ApplicationDocument();
            target.setApplicationId(applicationId);
            target.setModuleId(moduleId);
            target.setDocType(ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
            target.setDocId(docId);
        } else {
            if (docId == null) throw tableDesignInputInvalid();
            target = loadDocument(docId);
            if (!applicationId.equals(target.getApplicationId())
                    || !ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(target.getDocType())
                    || Boolean.TRUE.equals(target.isDeleted())
                    || input.containsKey("moduleId") && !java.util.Objects.equals(moduleId, target.getModuleId()))
                throw tableDesignInputInvalid();
        }
        return tableDesignWriteGuard.preview(target, input.getJSONObject("content").toJSONString(), user.getUserCode(), creating);
    }

    private static String tableDesignOptionalId(JSONObject input, String key, boolean nullable) {
        if (!input.containsKey(key) || nullable && input.get(key) == null) return null;
        if (!(input.get(key) instanceof String value) || value.isBlank() || !value.equals(value.trim()))
            throw tableDesignInputInvalid();
        return value;
    }

    private static ObjectException tableDesignInputInvalid() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.table_design.identity"));
    }

    @Operation(summary = "新增文档", description = "创建具有稳定 UUID 的文档")
    @PostMapping
    @WrapUpResponseBody
    @Transactional
    public ApplicationDocument createDocument(
            @Parameter(description = "文档信息") @RequestBody(required = false) ApplicationDocument document,
            @RequestParam(required = false) String parentId,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.creationApplication(document == null ? null : document.getApplicationId(), document == null ? null : document.getModuleId());
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertCreationScope(writeApplicationId, document == null ? null : document.getApplicationId(), document == null ? null : document.getModuleId());
            document.setApplicationId(writeApplicationId);

            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            validateDocument(document);
            assertOrdinaryDocument(document);
            checkApplicationPower(document.getApplicationId(), currentUser, true);
            validateContent(document.getDocType(), document.getDocContent());
            ApplicationDocument created = (ApplicationDocument) workspaceSyncManager.commitArtifact(
                    document.getApplicationId(), WorkspaceSyncOperation.document("create", document, parentId), currentUser);
            logOperation(created.getApplicationId(), "create", created, currentUser, request);
            return created;
        });
    }

    @Operation(summary = "修改文档", description = "按稳定 docId 修改文档名称和内容")
    @PutMapping
    @WrapUpResponseBody
    @Transactional
    public ApplicationDocument updateDocument(
            @Parameter(description = "文档信息") @RequestBody(required = false) ApplicationDocument document,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("document", document == null ? null : document.getDocId(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "document", document == null ? null : document.getDocId(), request);

            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            if (document == null || StringUtils.isBlank(document.getDocId())) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "修改文档必须指定 docId");
            }
            ApplicationDocument existing = loadDocument(document.getDocId());
            assertOrdinaryDocument(existing);
            if ((document.getApplicationId() != null && !existing.getApplicationId().equals(document.getApplicationId()))
                    || (document.getDocType() != null && !existing.getDocType().equals(document.getDocType()))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "不能变更文档所属应用或类型");
            }
            checkApplicationPower(existing.getApplicationId(), currentUser, true);
            validateContent(existing.getDocType(), document.getDocContent());
            existing.setDocContent(document.getDocContent());
            if (document.getDocName() != null) existing.setDocName(document.getDocName());
            ApplicationDocument updated = (ApplicationDocument) workspaceSyncManager.commitArtifact(
                    existing.getApplicationId(), WorkspaceSyncOperation.document("update", existing, null), currentUser);
            logOperation(existing.getApplicationId(), "update", existing, currentUser, request);
            return updated;
        });
    }

    @Operation(summary = "删除文档", description = "按 DOC_ID 删除，不存在则忽略")
    @DeleteMapping("/{docId}")
    @WrapUpResponseBody
    @Transactional
    public ResponseData deleteDocument(
            @Parameter(description = "文档ID", required = true) @PathVariable String docId,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("document", docId, request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "document", docId, request);

            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            ApplicationDocument document = loadDocument(docId);
            checkApplicationPower(document.getApplicationId(), currentUser, true);
            assertOrdinaryDocument(document);
            workspaceSyncManager.commitArtifact(document.getApplicationId(),
                    WorkspaceSyncOperation.document("delete", document, null), currentUser);
            logOperation(document.getApplicationId(), "delete", document, currentUser, request);
            return ResponseData.makeSuccessResponse();
        });
    }

    @GetMapping("/recycle/{applicationId}")
    @WrapUpResponseBody
    @Operation(summary = "查询文档回收站")
    public List<ApplicationDocument> listRecycle(@PathVariable String applicationId, HttpServletRequest request) {
        checkApplicationPower(applicationId, SessionDataUtils.assertGetSessionUser(request), true);
        return applicationDocumentManager.listDeletedDocuments(applicationId);
    }

    @PostMapping("/restore/{docId}")
    @WrapUpResponseBody
    @Operation(summary = "恢复文档")
    @Transactional
    public void restore(@PathVariable String docId, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("document", docId, request);
        projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "document", docId, request);

            ApplicationDocument document = loadDocument(docId);
            assertOrdinaryDocument(document);
            checkApplicationPower(document.getApplicationId(), SessionDataUtils.assertGetSessionUser(request), true);
            workspaceSyncManager.commitArtifact(document.getApplicationId(),
                    WorkspaceSyncOperation.document("restore", document, null), SessionDataUtils.assertGetSessionUser(request));
            return null;
        });
    }

    @DeleteMapping("/recycle/{docId}")
    @WrapUpResponseBody
    @Operation(summary = "彻底删除回收站文档")
    @Transactional
    public void deletePermanently(@PathVariable String docId, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("document", docId, request);
        projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "document", docId, request);

            ApplicationDocument document = loadDocument(docId);
            assertOrdinaryDocument(document);
            checkApplicationPower(document.getApplicationId(), SessionDataUtils.assertGetSessionUser(request), true);
            workspaceSyncManager.commitArtifact(document.getApplicationId(),
                    WorkspaceSyncOperation.document("purge", document, null), SessionDataUtils.assertGetSessionUser(request));
            return null;
        });
    }

    /**
     * requirement/plan 返回纯文本（Markdown），其余类型按 JSON 对象返回
     */
    private Object readContent(String applicationId, String moduleId, String docType, String docName) {
        if (ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(docType)
                || ApplicationDocument.DOC_TYPE_DEVELOP_PLAN.equals(docType)) {
            return applicationDocumentManager.getDocumentContent(applicationId, moduleId, docType, docName);
        }
        return applicationDocumentManager.getDocumentJson(applicationId, moduleId, docType, docName);
    }

    /**
     * 新增/修改的基础校验
     */
    private void assertOrdinaryDocument(ApplicationDocument document) {
        if (ApplicationDocument.isSingletonDocType(document.getDocType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "系统文档须通过专用接口修改");
        }
    }

    private void validateDocument(ApplicationDocument document) {
        if (document == null || StringUtils.isBlank(document.getApplicationId())
                || StringUtils.isBlank(document.getDocType())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "文档的 applicationId 与 docType 不能为空");
        }
    }

    /**
     * JSON 型文档保存前校验内容为合法 JSON（空内容放行，等价于清空）；requirement/plan 为纯文本不校验
     */
    private void validateContent(String docType, String content) {
        if (!ApplicationDocument.DOC_TYPE_REQUIREMENT.equals(docType)
                && !ApplicationDocument.DOC_TYPE_DEVELOP_PLAN.equals(docType)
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
                        ));
    }
}
