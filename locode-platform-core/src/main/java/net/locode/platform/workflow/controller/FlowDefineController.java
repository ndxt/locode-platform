package net.locode.platform.workflow.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.VariableFormula;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dto.FlowCopyCommand;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.service.FlowDefine;
import net.locode.platform.workflow.service.FlowDefinitionMetadataService;
import net.locode.platform.workflow.service.FlowPublicationDigest;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 流程定义接口，包括：流程业务定义，流程绘制定义，流程变量定义，流程角色定义，流程权限定义
 */
@Tag(name = "流程定义接口", description = "流程定义接口，包括：流程业务定义，流程绘制定义，流程变量定义，流程角色定义，流程权限定义")
@Controller
@RequestMapping("/flow/define")
public class FlowDefineController extends BaseController {

    @Autowired
    private WorkspaceSyncManager workspaceSyncManager;

    @Autowired
    private ProjectWriteGateManager projectWriteGateManager;

    @Autowired
    private ProjectWriteTargetResolver projectWriteTargetResolver;

    @Autowired
    private FlowDefine flowDefine;

    @Autowired
    private FlowDefinitionMetadataService flowDefinitionMetadataService;

    @Autowired
    private ModuleManager moduleManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Operation(summary = "模块流程列表", description = "模块流程列表")
    @GetMapping("/draft/query")
    @WrapUpResponseBody
    public PageQueryResult<FlowInfo> listFlowDrafts(PageDesc pageDesc, HttpServletRequest request) {
        Map<String, Object> filterMap = BaseController.collectRequestParameters(request);
        String moduleId = StringBaseOpt.castObjectToString(filterMap.get("moduleId"));
        String applicationId = StringBaseOpt.castObjectToString(filterMap.get("applicationId"));
        if (StringUtils.isBlank(moduleId) && StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                I18nSupport.getMessage("error.611.module_id_required"));
        }
        filterMap.put("deleted", false);
        filterMap.put("flowVersion", 0);
        if (StringUtils.isNotBlank(applicationId)) {
            applicationManager.checkApplicationDeveloper(applicationId, SessionDataUtils.assertGetSessionUser(request).getUserCode());
        }
        if (StringUtils.isNotBlank(moduleId)) {
            FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        }
        List<FlowInfo> flowDrafts = flowDefine.listFlowInfos(filterMap, pageDesc);
        return PageQueryResult.createResult(flowDrafts, pageDesc);
    }

    @Operation(summary = "模块流程下拉列表(含通用模块)")
    @GetMapping("/module/{moduleId}/map")
    @WrapUpResponseBody
    public JSONArray listFlowForSelectedByModule(@PathVariable String moduleId, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        return flowDefine.listFlowForSelectedByModule(moduleId);
    }

    @Operation(summary = "流程版本列表")
    @GetMapping("/versions/{flowCode}")
    @WrapUpResponseBody
    public PageQueryResult<FlowInfo> listFlowVersions(
            @PathVariable String flowCode, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlow(flowDefine, flowCode, request, false, null);
        return PageQueryResult.createResult(flowDefine.listFlowsByCode(flowCode, pageDesc), pageDesc);
    }

    @Operation(summary = "流程草稿")
    @GetMapping("/draft/{flowCode}")
    @WrapUpResponseBody
    public FlowInfo getFlowDraft(@PathVariable String flowCode, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlow(flowDefine, flowCode, request, false, null);
        return flowDefine.getFlowInfo(flowCode, 0);
    }

    @Operation(summary = "流程最新版本")
    @GetMapping("/last/{flowCode}")
    @WrapUpResponseBody
    public FlowInfo getLastFlow(@PathVariable String flowCode, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlow(flowDefine, flowCode, request, false, null);
        return flowDefine.getLastVersionFlowInfo(flowCode);
    }

    @Operation(summary = "流程指定版本信息")
    @GetMapping("/detail/{flowCode}/{version}")
    @WrapUpResponseBody
    public FlowInfo getFlowInfo(@PathVariable String flowCode, @PathVariable int version, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlow(flowDefine, flowCode, request, false, null);
        return flowDefine.getFlowInfo(flowCode, version);
    }

    @Operation(summary = "新增流程定义")
    @PostMapping("/draft")
    @WrapUpResponseBody
    @Transactional
    public FlowInfo createFlowDefine(@RequestBody FlowInfo flowInfo,
            @RequestParam(required = false) String parentId, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.creationApplication(flowInfo == null ? null : flowInfo.getApplicationId(), flowInfo == null ? null : flowInfo.getModuleId());
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertCreationScope(writeApplicationId, flowInfo == null ? null : flowInfo.getApplicationId(), flowInfo == null ? null : flowInfo.getModuleId());

            String topUnit;
            if (StringUtils.isNotBlank(flowInfo.getModuleId())) {
                ModuleInfo moduleInfo = FlowOptAuthUtil.assertModule(
                    moduleManager, applicationManager, flowInfo.getModuleId(), request, true);
                flowInfo.setApplicationId(moduleInfo.getApplicationId());
                ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(moduleInfo.getApplicationId());
                if (applicationInfo != null) {
                    flowInfo.setTopUnit(applicationInfo.getTopUnit());
                }
                topUnit = flowInfo.getTopUnit();
            } else {
                ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
                    applicationManager, flowInfo.getApplicationId(), request, true);
                flowInfo.setTopUnit(applicationInfo.getTopUnit());
                topUnit = flowInfo.getTopUnit();
            }
            WorkspaceSyncOperation operation = WorkspaceSyncOperation.artifact("create", "flow",
                    flowInfo.getFlowCode(), flowInfo.getFlowName(), flowInfo);
            operation.getNode().put("parentId", parentId);
            workspaceSyncManager.commitArtifact(flowInfo.getApplicationId(), operation, SessionDataUtils.assertGetSessionUser(request));
            OperationLogCenter.log(OperationLog.create()
                .module("workflow").method("create")
                .user(SessionDataUtils.getSessionUserCode(request))
                .topUnit(topUnit).loginIp(WebOptUtils.getRequestAddr(request))
                .content("创建流程定义：" + flowInfo.getFlowName()));
            return flowInfo;
        });
    }

    @Operation(summary = "更新流程定义(包括流程图)")
    @PutMapping("/draft")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP,
            topUnit = "flowInfo.topUnit", projectId = "flowInfo.applicationId")
    @RecordOperationLog(content = "修改流程定义：{flowInfo.flowCode}", module = "workflow", method = "update", topUnit = "flowInfo.topUnit")
    @Transactional
    public void updateFlowDefine(@RequestBody FlowInfo flowInfo, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("flow", flowInfo == null ? null : flowInfo.getFlowCode(), request);
        projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "flow", flowInfo == null ? null : flowInfo.getFlowCode(), request);

            FlowInfo dbFlow = FlowOptAuthUtil.assertFlow(flowDefine, flowInfo.getFlowCode(), request, true, null);
            flowInfo.setFlowVersion(0);
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            flowInfo.setLastUpdator(currentUser.getUserCode());
            flowInfo.setApplicationId(dbFlow.getApplicationId());
            flowInfo.setModuleId(dbFlow.getModuleId());
            flowInfo.setTopUnit(dbFlow.getTopUnit());
            workspaceSyncManager.commitArtifact(flowInfo.getApplicationId(),
                    WorkspaceSyncOperation.artifact("update", "flow", flowInfo.getFlowCode(), flowInfo.getFlowName(), flowInfo), currentUser);
            return null;
        });
    }

    @Operation(summary = "获取流程图JSON")
    @GetMapping("/json/{flowCode}/{version}")
    @WrapUpResponseBody
    public JSONObject getFlowDefJson(
            @PathVariable String flowCode, @PathVariable int version, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlow(flowDefine, flowCode, request, false, null);
        return flowDefine.getFlowDefJson(flowCode, version);
    }

    @Operation(summary = "发布流程")
    @PostMapping("/publish/{flowCode}")
    @WrapUpResponseBody
    @Transactional
    public ResponseData publishFlow(@PathVariable String flowCode, @RequestBody JSONObject params,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("flow", flowCode, request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "flow", flowCode, request);

            FlowInfo flowInfo = FlowOptAuthUtil.assertFlow(flowDefine, flowCode, request, true, null);
            String expectedDigest = params.getString("expectedDraftDigest");
            if (StringUtils.isBlank(expectedDigest)) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.workflow.publication_digest_required"));
            }
            int version = flowDefine.publishFlowDef(flowCode, expectedDigest);
            OperationLogCenter.log(OperationLog.create()
                .module("workflow").method("publish")
                .user(SessionDataUtils.getSessionUserCode(request))
                .topUnit(flowInfo.getTopUnit())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .content("发布流程定义：" + flowInfo.getFlowName() + "(" + flowCode + ") v" + version));
            projectWriteGateManager.markChanged(writeApplicationId);
            return ResponseData.makeResponseData(JSONObject.of("flowCode", flowCode, "flowVersion", version));
        });
    }

    @Operation(summary = "流程发布状态", description = "草稿摘要及最新可运行发布版本，供发布前预览和回读")
    @GetMapping("/publication-status/{flowCode}")
    @WrapUpResponseBody
    public JSONObject publicationStatus(@PathVariable String flowCode, HttpServletRequest request) {
        FlowInfo draft = FlowOptAuthUtil.assertFlow(flowDefine, flowCode, request, false, null);
        FlowInfo latest = flowDefine.getLastVersionFlowInfo(flowCode);
        boolean published = FlowPublicationDigest.hasRunnableDefinition(latest);
        String draftDigest = FlowPublicationDigest.digest(draft);
        String publishedDigest = published ? FlowPublicationDigest.digest(latest) : null;
        JSONObject result = JSONObject.of("flowCode", flowCode, "applicationId", draft.getApplicationId(),
                "fileType", "flow", "draftDigest", draftDigest, "publishedDigest", publishedDigest,
                "hasPublishedVersion", published, "contentRevision", draftDigest,
                "status", !published ? "unpublished" : draftDigest.equals(publishedDigest) ? "published" : "modified");
        result.put("flowVersion", published ? latest.getFlowVersion() : null);
        return result;
    }

    @Operation(summary = "禁用流程")
    @PutMapping("/disable/{flowCode}")
    @WrapUpResponseBody
    @Transactional
    public ResponseData disableFlow(@PathVariable String flowCode, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("flow", flowCode, request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "flow", flowCode, request);

            FlowOptAuthUtil.assertAndLogFlow(flowDefine, flowCode, request, true, null,
                "workflow", "changeState", "禁用流程：" + flowCode);
            flowDefine.disableFlow(flowCode);
            projectWriteGateManager.markChanged(writeApplicationId);
            return ResponseData.makeSuccessResponse();
        });
    }

    @Operation(summary = "启用流程")
    @PutMapping("/enable/{flowCode}")
    @WrapUpResponseBody
    @Transactional
    public ResponseData enableFlow(@PathVariable String flowCode, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("flow", flowCode, request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "flow", flowCode, request);

            FlowOptAuthUtil.assertAndLogFlow(flowDefine, flowCode, request, true, null,
                "workflow", "changeState", "启用流程：" + flowCode);
            flowDefine.enableFlow(flowCode);
            projectWriteGateManager.markChanged(writeApplicationId);
            return ResponseData.makeSuccessResponse();
        });
    }

    @Operation(summary = "查询回收站")
    @GetMapping("/recycle")
    @WrapUpResponseBody
    public PageQueryResult<FlowInfo> listRecycleBin(PageDesc pageDesc, HttpServletRequest request) {
        Map<String, Object> filterMap = BaseController.collectRequestParameters(request);
        String applicationId = StringBaseOpt.castObjectToString(filterMap.get("applicationId"));
        if (StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                I18nSupport.getMessage("error.611.application_id_blank"));
        }
        filterMap.put("deleted", true);
        filterMap.put("flowVersion", 0);
        FlowOptAuthUtil.assertApplication(applicationManager, applicationId, request, true);
        List<FlowInfo> flowDrafts = flowDefine.listFlowInfos(filterMap, pageDesc);
        return PageQueryResult.createResult(flowDrafts, pageDesc);
    }

    @Operation(summary = "移入回收站")
    @PutMapping("/recycle/{flowCode}")
    @WrapUpResponseBody
    @Transactional
    public ResponseData moveToRecycleBin(@PathVariable String flowCode, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("flow", flowCode, request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "flow", flowCode, request);

            FlowOptAuthUtil.assertAndLogFlow(flowDefine, flowCode, request, true, null,
                "workflow", "delete", "移动流程到回收站：" + flowCode);
            FlowInfo draft = flowDefine.getFlowInfo(flowCode, 0);
            workspaceSyncManager.commitArtifact(draft.getApplicationId(),
                    WorkspaceSyncOperation.artifact("delete", "flow", flowCode, null, null), SessionDataUtils.assertGetSessionUser(request));
            return ResponseData.makeSuccessResponse();
        });
    }

    @Operation(summary = "恢复流程")
    @PutMapping("/recover/{flowCode}")
    @WrapUpResponseBody
    @Transactional
    public ResponseData recoverFromRecycleBin(@PathVariable String flowCode, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("flow", flowCode, request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "flow", flowCode, request);

            FlowOptAuthUtil.assertAndLogFlow(flowDefine, flowCode, request, true, null,
                "workflow", "update", "从回收站恢复流程：" + flowCode);
            FlowInfo draft = flowDefine.getFlowInfo(flowCode, 0);
            workspaceSyncManager.commitArtifact(draft.getApplicationId(),
                    WorkspaceSyncOperation.artifact("restore", "flow", flowCode, null, null), SessionDataUtils.assertGetSessionUser(request));
            return ResponseData.makeSuccessResponse();
        });
    }

    @Operation(summary = "从回收站删除流程", description = "永久删除回收站中的流程")
    @PostMapping("/clearRecycle")
    @Transactional
    @WrapUpResponseBody
    public void deleteFromRecycleBin(@RequestBody JSONArray flowCodes, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        if (flowCodes == null || flowCodes.isEmpty()) return;
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("flow", flowCodes.getString(0), request);
        projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "flow", flowCodes.getString(0), request);

            List<String> flowCodeList = flowCodes.toJavaList(String.class);
            if(flowCodeList.isEmpty()) return null;
            FlowInfo dbFlow = flowDefine.getFlowInfo(flowCodeList.get(0), 0);
            if(dbFlow==null) return null;
            FlowOptAuthUtil.assertAndLogApplication(applicationManager, dbFlow.getApplicationId(), request, true,
                "workflow", "delete", "永久删除页面：" + flowCodes.toJSONString());
            for (String id : flowCodeList) {
                workspaceSyncManager.commitArtifact(dbFlow.getApplicationId(),
                        WorkspaceSyncOperation.artifact("purge", "flow", id, null, null), SessionDataUtils.assertGetSessionUser(request));
            }
            return null;
        });
    }

    @Operation(summary = "复制流程")
    @PostMapping("/copy")
    @WrapUpResponseBody
    @Transactional
    public ResponseData copyWorkFlow(@RequestBody FlowCopyCommand params,
            @RequestParam(required = false) String parentId, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("flow", params == null ? null : params.getFlowCode(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "flow", params == null ? null : params.getFlowCode(), request);

            String flowCode = params.getFlowCode();
            FlowOptAuthUtil.assertAndLogFlow(flowDefine, flowCode, request, true, null,
                "workflow", "create", "复制流程：" + flowCode);
            FlowInfo copy = flowDefine.prepareFlowCopy(params);
            if (copy == null) {
                return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    I18nSupport.getMessage("error.604.flow_not_found"));
            }
            WorkspaceSyncOperation operation = WorkspaceSyncOperation.artifact("create", "flow", null, copy.getFlowName(), copy);
            operation.getNode().put("parentId", parentId);
            FlowInfo created = (FlowInfo) workspaceSyncManager.commitArtifact(copy.getApplicationId(), operation,
                    SessionDataUtils.assertGetSessionUser(request));
            JSONObject result = new JSONObject();
            result.put("flowCode", created.getFlowCode());
            return ResponseData.makeResponseData(result);
        });
    }

    @Operation(summary = "节点操作类别")
    @GetMapping("/optTypes")
    @WrapUpResponseBody
    public Map<String, String> listAllOptType(String applicationId, HttpServletRequest request) {
        FlowOptAuthUtil.assertApplication(applicationManager, applicationId, request, false);
        return flowDefinitionMetadataService.listAllOptType();
    }

    @Operation(summary = "节点类别")
    @GetMapping("/nodeTypes")
    @WrapUpResponseBody
    public Map<String, String> listAllNodeType(String applicationId, HttpServletRequest request) {
        FlowOptAuthUtil.assertApplication(applicationManager, applicationId, request, false);
        return flowDefinitionMetadataService.listAllNodeType();
    }

    @Operation(summary = "角色类型")
    @GetMapping("/roleTypes")
    @WrapUpResponseBody
    public Map<String, String> listRoleType(String applicationId, HttpServletRequest request) {
        FlowOptAuthUtil.assertApplication(applicationManager, applicationId, request, false);
        return flowDefinitionMetadataService.listRoleType();
    }

    @Operation(summary = "角色列表")
    @GetMapping("/roles")
    @WrapUpResponseBody
    public Map<String, Map<String, String>> listAllRole(String applicationId, HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, false);
        return flowDefinitionMetadataService.listAllRole(applicationInfo.getTopUnit());
    }

    @Operation(summary = "角色分类列表")
    @GetMapping("/roles/{roleType}")
    @WrapUpResponseBody
    public Map<String, String> listRoleByType(
            @PathVariable String roleType, String applicationId, HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, false);
        return flowDefinitionMetadataService.listRoleByType(roleType, applicationInfo.getTopUnit());
    }

    @Operation(summary = "内置流程机构表达式")
    @GetMapping("/insideUnitExp")
    @WrapUpResponseBody
    public Map<String, String> listInsideUnitExp(String applicationId, HttpServletRequest request) {
        FlowOptAuthUtil.assertApplication(applicationManager, applicationId, request, false);
        return flowDefinitionMetadataService.listInsideUnitExp();
    }

    @Operation(summary = "获取流程业务节点")
    @GetMapping("/flowNodes/{flowCode}")
    @WrapUpResponseBody
    public JSONArray getFlowNodes(@PathVariable String flowCode, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlow(flowDefine, flowCode, request, false, null);
        JSONObject flowJson = flowDefine.getFlowDefJson(flowCode, 0);
        if (flowJson == null) {
            return null;
        }
        JSONArray nodeList = flowJson.getJSONArray("nodeList");
        JSONArray nodes = new JSONArray();
        if (nodeList == null) {
            return nodes;
        }
        for (Object nodeObj : nodeList) {
            if (!(nodeObj instanceof JSONObject nodeJson)) {
                continue;
            }
            String nodeType = nodeJson.getString("nodeType");
            String nodeCode = nodeJson.getString("nodeCode");
            if (NodeInfo.NODE_TYPE_OPT.equals(nodeType) && StringUtils.isNotBlank(nodeCode)) {
                nodes.add(nodeJson);
            }
        }
        return nodes;
    }

    @Operation(summary = "检查表达式")
    @GetMapping("/checkFormula")
    @WrapUpResponseBody
    public Integer checkFormula(String applicationId, String formula, HttpServletRequest request) {
        FlowOptAuthUtil.assertApplication(applicationManager, applicationId, request, false);
        return VariableFormula.checkFormula(formula);
    }
}
