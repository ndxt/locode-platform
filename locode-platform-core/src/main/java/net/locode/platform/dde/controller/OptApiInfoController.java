package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONException;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.*;
import net.locode.platform.dde.dto.ApiPublicationStatus;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.dde.utils.McpToolBuilder;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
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
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@Tag(name = "接口管理", description = "接口的新建、维护、发布、模版创建")
@Controller
@RequestMapping("/dde/info")
public class OptApiInfoController extends ResourceBaseController {

    @Autowired
    private WorkspaceSyncManager workspaceSyncManager;

    @Autowired
    private ProjectWriteGateManager projectWriteGateManager;

    @Autowired
    private ProjectWriteTargetResolver projectWriteTargetResolver;

    @Autowired
    private OptApiInfoManager optApiInfoManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Autowired
    private ModuleManager moduleManager;

    @Autowired
    private ResourceIdentityManager resourceIdentityManager;

    @Operation(summary = "查询应用接口发布状态", description = "批量比较草稿与正式定义，不返回接口正文")
    @GetMapping("/publication-status")
    @WrapUpResponseBody
    public List<ApiPublicationStatus> listPublicationStatus(
            @RequestParam String applicationId, HttpServletRequest request) {
        applicationManager.checkApplicationDeveloper(applicationId, SessionDataUtils.assertGetSessionUserCode(request));
        return optApiInfoManager.listPublicationStatus(applicationId);
    }

    @GetMapping("/application/{applicationId}/permissions")
    @WrapUpResponseBody
    @Operation(summary = "查询应用完整接口权限清单")
    public JSONArray listPermissionInventory(@PathVariable String applicationId,
            HttpServletRequest request) {
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        applicationManager.checkApplicationDeveloper(applicationId, user.getUserCode());
        return optApiInfoManager.listPermissionInventory(applicationId);
    }

    @Operation(summary = "获取租户api接口树，用于全局角色定义")
    @GetMapping("/apiTree/{topUnit}")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = "topUnit")
    public JSONArray listTopUntOptApiTrees(
            @Parameter(description = "租户ID", required = true) @PathVariable String topUnit) {
        return optApiInfoManager.listTopUntOptApiTrees(topUnit);
    }

    @Operation(summary = "根据模块查询API草稿列表", description = "查询指定模块下的所有API草稿")
    @GetMapping("/draft/module/{moduleId}")
    @WrapUpResponseBody
    public List<OptApiDraft> listOptApiDraftsByModule(
            @Parameter(description = "模块ID", required = true) @PathVariable String moduleId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        moduleManager.checkModuleDeveloper(moduleId, currentUser.getUserCode());
        return optApiInfoManager.listOptApiDraftsByModule(moduleId);
    }

    @Operation(summary = "条件查询API草稿列表", description = "根据自定义条件查询API草稿")
    @GetMapping("/draft/query")
    @WrapUpResponseBody
    public PageQueryResult<OptApiDraft> listOptApiDrafts(PageDesc pageDesc, HttpServletRequest request) {
        Map<String, Object> filterMap = BaseController.collectRequestParameters(request);
        String moduleId = StringBaseOpt.castObjectToString(filterMap.get("moduleId"));
        String applicationId = StringBaseOpt.castObjectToString(filterMap.get("applicationId"));
        if (StringUtils.isBlank(moduleId) && StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                I18nSupport.getMessage("error.611.module_id_required"));
        }

        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        if(StringUtils.isNotBlank(moduleId)) {
            moduleManager.checkModuleDeveloper(moduleId, currentUser.getUserCode());
        }
        if(StringUtils.isNotBlank(applicationId)){
            applicationManager.checkApplicationDeveloper(applicationId, currentUser.getUserCode());
        }

        List<OptApiDraft> optApiDrafts = optApiInfoManager.listOptApiDrafts(filterMap, pageDesc);
        return PageQueryResult.createResult(optApiDrafts, pageDesc);
    }

    @Operation(summary = "新增API草稿", description = "创建新的API草稿")
    @PostMapping("/draft")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "optApiDraft.topUnit", projectId = "optApiDraft.applicationId",
        groupRole = ConstValueRepo.GROUP_ROLE_MEMBER)
    @RecordOperationLog(content = "创建API：{optApiDraft.optName}", module = "optApi", method = "create", topUnit = "optApiDraft.topUnit")
    @Transactional
    public OptApiDraft createOptApiDraft(
            @Parameter(description = "API草稿信息", required = true) @RequestBody OptApiDraft optApiDraft,
            @RequestParam(required = false) String parentId,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.creationApplication(optApiDraft == null ? null : optApiDraft.getApplicationId(), optApiDraft == null ? null : optApiDraft.getModuleId());
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertCreationScope(writeApplicationId, optApiDraft == null ? null : optApiDraft.getApplicationId(), optApiDraft == null ? null : optApiDraft.getModuleId());
            optApiDraft.setApplicationId(writeApplicationId);

            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            optApiDraft.setCreator(currentUser.getUserCode());
            optApiDraft.setLastUpdator(currentUser.getUserCode());
            WorkspaceSyncOperation operation = WorkspaceSyncOperation.artifact("create", "api",
                    optApiDraft.getOptApiId(), optApiDraft.getOptName(), optApiDraft);
            operation.getNode().put("parentId", parentId);
            return (OptApiDraft) workspaceSyncManager.commitArtifact(optApiDraft.getApplicationId(), operation, currentUser);
        });
    }

    @Operation(summary = "修改API草稿", description = "更新已有的API草稿")
    @PutMapping("/draft")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "optApiDraft.topUnit", projectId = "optApiDraft.applicationId",
        groupRole = ConstValueRepo.GROUP_ROLE_MEMBER)
    @RecordOperationLog(content = "修改API：{optApiDraft.optName}", module = "optApi", method = "update", topUnit = "optApiDraft.topUnit")
    @Transactional
    public OptApiDraft updateOptApiDraft(
            @Parameter(description = "API草稿信息", required = true) @RequestBody OptApiDraft optApiDraft,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("api", optApiDraft == null ? null : optApiDraft.getOptApiId(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "api", optApiDraft == null ? null : optApiDraft.getOptApiId(), request);

            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            optApiDraft.setLastUpdator(currentUser.getUserCode());
            return (OptApiDraft) workspaceSyncManager.commitArtifact(optApiDraft.getApplicationId(),
                    WorkspaceSyncOperation.artifact("update", "api", optApiDraft.getOptApiId(), optApiDraft.getOptName(), optApiDraft), currentUser);
        });
    }

    @Operation(summary = "根据API草稿信息", description = "根据API草稿信息")
    @Parameter(name = "optApiId", description = "API_ID", required = true)
    @GetMapping("/draft/{optApiId}")
    @WrapUpResponseBody
    public OptApiDraft getOptApiDraft(@PathVariable String optApiId, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        OptApiDraft optApiDraft = optApiInfoManager.getOptApiDraft(optApiId);
        if (optApiDraft == null) {
            throw new ObjectException(ResponseData.HTTP_NOT_FOUND,
                    I18nSupport.getMessage("dde.604.api_not_found", optApiId));
        }
        SecurityMetadata.assertAdminOrDeveloper(optApiDraft.getTopUnit(),
                optApiDraft.getApplicationId(), currentUser.getUserCode());
        return optApiDraft;
    }

    @Operation(summary = "读取 API 草稿及业务助手的输入合同")
    @GetMapping(value = "/draft/{optApiId}", params = "include=agent-input-schema")
    @WrapUpResponseBody
    public JSONObject getDraftWithAgentInputSchema(@PathVariable String optApiId, HttpServletRequest request) {
        OptApiDraft draft = getOptApiDraft(optApiId, request);
        JSONObject result = JSONObject.of("draft", draft);
        try {
            result.put("agentInputSchema", McpToolBuilder.buildInputSchema(draft.getExtProps()));
        } catch (ObjectException e) {
            // The tool's body argument conflicts with a parameter. Keep the draft readable for repair.
            result.put("agentInputSchemaError", JSONObject.of("reason", e.getMessage(), "path", "$.body"));
        } catch (JSONException e) {
            result.put("agentInputSchemaError", JSONObject.of("reason", "invalid-input-metadata", "path", "$"));
        }
        return result;
    }

    @Operation(summary = "获取已发布接口开发合同", description = "读取真实正式接口定义，要求所属应用的租户成员及管理员或开发权限")
    @GetMapping("/published/{optApiId}")
    @WrapUpResponseBody
    public OptApiInfo getPublishedOptApiInfo(@PathVariable String optApiId, HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        String remoteId = ResourceIdentityManager.hasReferenceHeaders(request)
                ? resourceIdentityManager.resolve(request, "api", optApiId) : optApiId;
        OptApiInfo published = optApiInfoManager.getOptApiInfo(remoteId);
        if (published == null || published.isDeleted()
                || StringUtils.isBlank(published.getApplicationId()) || StringUtils.isBlank(published.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    I18nSupport.getMessage("error.api.published_unavailable"));
        }
        ResourceIdentityManager.assertApplication(request, published.getApplicationId());
        ApplicationInfo application = applicationManager.getApplicationInfoById(published.getApplicationId());
        if (application == null || !"T".equals(application.getAppStatus())
                || !StringUtils.equals(application.getApplicationId(), published.getApplicationId())
                || !StringUtils.equals(application.getTopUnit(), published.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    I18nSupport.getMessage("error.api.published_unavailable"));
        }
        SecurityMetadata.assertTenantUser(application.getTopUnit(), currentUser.getUserCode());
        SecurityMetadata.assertAdminOrDeveloper(application.getTopUnit(), application.getApplicationId(), currentUser.getUserCode());
        return published;
    }

    @Operation(summary = "发布API草稿", description = "将草稿发布为正式API")
    @PostMapping("/publish/{optApiId}")
    @WrapUpResponseBody
    @Transactional
    public OptApiInfo publishOptApiDraft(
            @Parameter(description = "API草稿ID", required = true) @PathVariable String optApiId,
            @RequestBody(required = false) JSONObject publication,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("api", optApiId, request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "api", optApiId, request);

            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            String remoteId = ResourceIdentityManager.hasReferenceHeaders(request)
                    ? resourceIdentityManager.resolve(request, "api", optApiId) : optApiId;
            OptApiDraft optApiDraft = optApiInfoManager.getOptApiDraft(remoteId);
            if (optApiDraft == null) throw ResourceIdentityManager.missing();
            ResourceIdentityManager.assertApplication(request, optApiDraft.getApplicationId());
            SecurityMetadata.assertAdminOrDeveloper(optApiDraft.getTopUnit(),
                    optApiDraft.getApplicationId(), currentUser.getUserCode());
            OptApiInfo result = optApiInfoManager.publishOptApiDraft(remoteId, currentUser.getUserCode(),
                    publication == null ? null : publication.getString("expectedDraftDigest"));
            OperationLogCenter.log(OperationLog.create()
                .module("optApi").method("publish")
                .user(currentUser.getUserCode())
                .topUnit(optApiDraft.getTopUnit())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("发布API：" + optApiDraft.getOptName() + "(" + optApiId + ")"));
            projectWriteGateManager.markChanged(writeApplicationId);
            return result;
        });
    }

    @Operation(summary = "查询回收站")
    @GetMapping("/recycle")
    @WrapUpResponseBody
    public PageQueryResult<OptApiDraft> listRecycleBin(PageDesc pageDesc, HttpServletRequest request) {
        Map<String, Object> filterMap = BaseController.collectRequestParameters(request);
        String applicationId = StringBaseOpt.castObjectToString(filterMap.get("applicationId"));
        if (StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                I18nSupport.getMessage("error.611.application_id_blank"));
        }
        applicationManager.checkApplicationDeveloper(applicationId, SessionDataUtils.assertGetSessionUserCode(request));
        filterMap.put("deleted", true);
        List<OptApiDraft> optApiDraft = optApiInfoManager.listOptApiDrafts(filterMap, pageDesc);
        return PageQueryResult.createResult(optApiDraft, pageDesc);
    }

    @Operation(summary = "移动API到回收站", description = "将API草稿和已发布信息移动到回收站")
    @PostMapping("/recycle/{optApiId}")
    @WrapUpResponseBody
    @Transactional
    public void moveOptApiToRecycleBin(
            @Parameter(description = "API ID", required = true) @PathVariable String optApiId,
            HttpServletRequest  request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("api", optApiId, request);
        projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "api", optApiId, request);

            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            OptApiDraft optApiDraft = optApiInfoManager.getOptApiDraft(optApiId);
            SecurityMetadata.assertAdminOrDeveloper(optApiDraft.getTopUnit(),
                    optApiDraft.getApplicationId(), currentUser.getUserCode());
            OperationLogCenter.log(OperationLog.create()
                .module("optApi").method("delete")
                .user(currentUser.getUserCode())
                .topUnit(optApiDraft.getTopUnit())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("移动API到回收站：" + optApiDraft.getOptName() + "(" + optApiId + ")"));

            workspaceSyncManager.commitArtifact(optApiDraft.getApplicationId(),
                    WorkspaceSyncOperation.artifact("delete", "api", optApiId, null, null), currentUser);
            return null;
        });
    }

    @Operation(summary = "从回收站恢复API", description = "从回收站恢复API草稿和已发布信息")
    @PostMapping("/recover/{optApiId}")
    @WrapUpResponseBody
    @Transactional
    public void recoverOptApiFromRecycleBin(
            @Parameter(description = "API ID", required = true) @PathVariable String optApiId,
            HttpServletRequest  request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("api", optApiId, request);
        projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "api", optApiId, request);

            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            OptApiDraft optApiDraft = optApiInfoManager.getOptApiDraft(optApiId);
            SecurityMetadata.assertAdminOrDeveloper(optApiDraft.getTopUnit(),
                    optApiDraft.getApplicationId(), currentUser.getUserCode());
            OperationLogCenter.log(OperationLog.create()
                .module("optApi").method("update")
                .user(currentUser.getUserCode())
                .topUnit(optApiDraft.getTopUnit())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("从回收站恢复API：" + optApiDraft.getOptName() + "(" + optApiId + ")"));

            workspaceSyncManager.commitArtifact(optApiDraft.getApplicationId(),
                    WorkspaceSyncOperation.artifact("restore", "api", optApiId, null, null), currentUser);
            return null;
        });
    }

    @Operation(summary = "从回收站删除API", description = "永久删除回收站中的API")
    @PostMapping("/clearRecycle")
    @Transactional
    @WrapUpResponseBody
    public void deleteOptApiFromRecycleBin(@RequestBody JSONArray optApiIds,
            HttpServletRequest  request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        if (optApiIds == null || optApiIds.isEmpty()) return;
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("api", optApiIds.getString(0), request);
        projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "api", optApiIds.getString(0), request);

            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            List<String> optApiIdList = optApiIds.toJavaList(String.class);
            if(optApiIdList.isEmpty()) return null;
            OptApiDraft optApiDraft = optApiInfoManager.getOptApiDraft(optApiIdList.get(0));
            if(optApiDraft==null) return null;
            SecurityMetadata.assertAdminOrDeveloper(optApiDraft.getTopUnit(),
                    optApiDraft.getApplicationId(), currentUser.getUserCode());

            for (String id : optApiIdList) {
                workspaceSyncManager.commitArtifact(optApiDraft.getApplicationId(),
                        WorkspaceSyncOperation.artifact("purge", "api", id, null, null), currentUser);
            }

            OperationLogCenter.log(OperationLog.create()
                .module("optApi").method("delete")
                .user(currentUser.getUserCode())
                .topUnit(optApiDraft.getTopUnit())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("永久删除API： "+ optApiIds.toJSONString()));
            return null;
        });
    }

}
