package net.locode.platform.resource.controller;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.resource.po.I18nMessage;
import net.locode.platform.resource.service.I18nMessageManager;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@Tag(name = "国际化信息接口", description = "国际化信息维护")
@Controller
@RequestMapping("/res/i8n")
public class I18nController extends BaseController {
    @Autowired private ProjectWriteGateManager projectWriteGateManager;
    @Autowired private ProjectWriteTargetResolver projectWriteTargetResolver;


    @Autowired
    private I18nMessageManager i18nMessageManager;

    @Autowired
    private ApplicationManager applicationManager;

    private void assertAppDeveloper(String applicationId, UserInfo currentUser) {
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId, currentUser.getUserCode());
    }

    @Operation(summary = "新增国际化信息", description = "创建新的国际化信息")
    @PostMapping
    @WrapUpResponseBody
    @Transactional
    public I18nMessage createI18nMessage(
            @Parameter(description = "国际化信息", required = true) @RequestBody I18nMessage i18nMessage,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = i18nMessage.getApplicationId();
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            // applicationId is part of the native composite PK; authorization runs against the locked actual App.
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            assertAppDeveloper(i18nMessage.getApplicationId(), currentUser);
            i18nMessage.setLastUpdator(currentUser.getUserCode());
            i18nMessage.setLastUpdateTime(DatetimeOpt.currentUtilDate());
            i18nMessageManager.saveNewI18nMessage(i18nMessage);
            projectWriteGateManager.markChanged(writeApplicationId);
            return i18nMessage;

        });
    }

    @Operation(summary = "修改国际化信息", description = "更新已有的国际化信息")
    @PutMapping
    @WrapUpResponseBody
    @Transactional
    public ResponseData updateI18nMessage(
            @Parameter(description = "国际化信息", required = true) @RequestBody I18nMessage i18nMessage,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = i18nMessage.getApplicationId();
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            // applicationId is part of the native composite PK; authorization runs against the locked actual App.
            I18nMessage dbMessage = i18nMessageManager.getI18nMessage(
                    i18nMessage.getApplicationId(), i18nMessage.getMsgKey());
            if (dbMessage == null) {
                return ResponseData.makeErrorMessage(604,
                        getI18nMessage("error.604.object_not_found", request,
                                "I18nMessage", i18nMessage.getMsgKey()));
            }
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            assertAppDeveloper(i18nMessage.getApplicationId(), currentUser);
            i18nMessage.setLastUpdator(currentUser.getUserCode());
            i18nMessage.setLastUpdateTime(DatetimeOpt.currentUtilDate());
            i18nMessageManager.updateI18nMessage(i18nMessage);
            projectWriteGateManager.markChanged(writeApplicationId);
            return ResponseData.makeSuccessResponse();

        });
    }

    @Operation(summary = "删除国际化信息", description = "删除指定的国际化信息")
    @DeleteMapping("/{applicationId}/{msgKey}")
    @WrapUpResponseBody
    @Transactional
    public ResponseData deleteI18nMessage(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "标签ID", required = true) @PathVariable String msgKey,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = applicationId;
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            // applicationId is part of the native composite PK; authorization runs against the locked actual App.
            I18nMessage dbMessage = i18nMessageManager.getI18nMessage(applicationId, msgKey);
            if (dbMessage == null) {
                return ResponseData.makeErrorMessage(604,
                        getI18nMessage("error.604.object_not_found", request,
                                "I18nMessage", msgKey));
            }
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            assertAppDeveloper(applicationId, currentUser);
            i18nMessageManager.deleteI18nMessage(applicationId, msgKey);
            projectWriteGateManager.markChanged(writeApplicationId);
            return ResponseData.makeSuccessResponse();

        });
    }

    @Operation(summary = "获取国际化信息", description = "根据应用ID和标签ID获取国际化信息")
    @GetMapping("/{applicationId}/{msgKey}")
    @WrapUpResponseBody
    @CertificateFilter
    public I18nMessage getI18nMessage(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            @Parameter(description = "标签ID", required = true) @PathVariable String msgKey) {
        return i18nMessageManager.getI18nMessage(applicationId, msgKey);
    }

    @Operation(summary = "查询国际化信息列表", description = "分页查询应用下的国际化信息")
    @GetMapping("/list/{applicationId}")
    @WrapUpResponseBody
    @CertificateFilter
    public PageQueryResult<I18nMessage> listI18nMessages(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        Map<String, Object> filterMap = BaseController.collectRequestParameters(request);
        List<I18nMessage> messages = i18nMessageManager.listI18nMessages(applicationId, filterMap, pageDesc);
        return PageQueryResult.createResult(messages, pageDesc);
    }
}
