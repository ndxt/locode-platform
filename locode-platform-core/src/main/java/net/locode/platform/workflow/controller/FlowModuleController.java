package net.locode.platform.workflow.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.framework.common.ArtifactIdentity;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.FlowOrganizeDefine;
import net.locode.platform.workflow.po.FlowRoleDefine;
import net.locode.platform.workflow.po.FlowStageDefine;
import net.locode.platform.workflow.po.FlowVariableDefine;
import net.locode.platform.workflow.service.FlowModuleManager;
import net.locode.platform.workflow.service.FlowModuleContextManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.List;

@Tag(name = "流程模块管理", description = "模块阶段、模块变量、模块机构、模块角色")
@Controller
@RequestMapping("/flow/module")
public class FlowModuleController extends BaseController {
    @Autowired private ProjectWriteGateManager projectWriteGateManager;
    @Autowired private ProjectWriteTargetResolver projectWriteTargetResolver;
    @Autowired private FlowModuleContextManager flowModuleContextManager;

    @Operation(summary = "读取原生流程模块有效上下文与内容指纹")
    @GetMapping("/context/{moduleId}")
    @WrapUpResponseBody
    public JSONObject readModuleContext(@PathVariable String moduleId, @RequestParam String applicationId,
                                        HttpServletRequest request) {
        String targetModuleId = ArtifactIdentity.normalize(moduleId);
        String targetApplicationId = ArtifactIdentity.normalize(applicationId);
        assertContextScope(targetModuleId, targetApplicationId, request, false);
        return flowModuleContextManager.readModuleContext(targetModuleId);
    }

    @Operation(summary = "预览或增改选定流程模块上下文条目")
    @PostMapping("/context/{moduleId}")
    @WrapUpResponseBody
    @Transactional
    public JSONObject updateModuleContext(@PathVariable String moduleId, @RequestParam String applicationId,
                                          @RequestBody JSONObject input, HttpServletRequest request) {
        String targetModuleId = ArtifactIdentity.normalize(moduleId);
        String targetApplicationId = ArtifactIdentity.normalize(applicationId);
        if (!Boolean.TRUE.equals(input.getBoolean("confirmWrite"))) {
            assertContextScope(targetModuleId, targetApplicationId, request, true);
            return flowModuleContextManager.updateModuleContext(targetModuleId, input, SessionDataUtils.assertGetSessionUser(request).getUserCode());
        }
        UserInfo user = SessionDataUtils.assertGetSessionUser(request);
        return projectWriteGateManager.execute(targetApplicationId, ProjectWriteTargetResolver.expectedGeneration(request),
            user, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
                assertContextScope(targetModuleId, targetApplicationId, request, true);
                return flowModuleContextManager.updateModuleContext(targetModuleId, input, user.getUserCode());
            });
    }

    @Operation(summary = "读取原生流程角色类别、租户职务岗位与机构任职候选")
    @GetMapping("/assignment-context/{moduleId}")
    @WrapUpResponseBody
    public JSONObject readAssignmentContext(@PathVariable String moduleId, @RequestParam String applicationId,
                                             @RequestParam(required = false) String unitCode,
                                             @RequestParam(required = false) String roleType,
                                             @RequestParam(required = false) String roleCode,
                                             HttpServletRequest request) {
        String targetModuleId = ArtifactIdentity.normalize(moduleId);
        String targetApplicationId = ArtifactIdentity.normalize(applicationId);
        assertContextScope(targetModuleId, targetApplicationId, request, false);
        return flowModuleContextManager.readAssignmentContext(targetModuleId, unitCode, roleType, roleCode);
    }

    @Operation(summary = "预览或增改当前租户固定职务岗位字典的用户条目")
    @PostMapping("/organization-dictionary/{moduleId}")
    @WrapUpResponseBody
    @Transactional
    public JSONObject updateOrganizationDictionary(@PathVariable String moduleId, @RequestParam String applicationId,
                                                    @RequestBody JSONObject input, HttpServletRequest request) {
        String targetModuleId = ArtifactIdentity.normalize(moduleId);
        String targetApplicationId = ArtifactIdentity.normalize(applicationId);
        if (!Boolean.TRUE.equals(input.getBoolean("confirmWrite"))) {
            assertOrganizationDictionaryScope(targetModuleId, targetApplicationId, request);
            return flowModuleContextManager.updateOrganizationDictionary(targetModuleId, input);
        }
        return projectWriteGateManager.executeResourceConfiguration(targetApplicationId,
            ProjectWriteTargetResolver.expectedGeneration(request), SessionDataUtils.assertGetSessionUser(request), () -> {
                assertOrganizationDictionaryScope(targetModuleId, targetApplicationId, request);
                return flowModuleContextManager.updateOrganizationDictionary(targetModuleId, input);
            });
    }

    private void assertOrganizationDictionaryScope(String moduleId, String applicationId, HttpServletRequest request) {
        assertContextScope(moduleId, applicationId, request, false);
        var application = FlowOptAuthUtil.assertApplication(applicationManager, applicationId, request, false);
        SecurityMetadata.assertResourceAdmin(application.getTopUnit(), SessionDataUtils.assertGetSessionUser(request).getUserCode());
        projectWriteTargetResolver.assertResourceScope(applicationId, "module", moduleId, request);
    }

    private void assertContextScope(String moduleId, String applicationId, HttpServletRequest request, boolean write) {
        var module = FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, write);
        if (!module.getApplicationId().equals(applicationId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.flow_context_invalid", "applicationId"));
        }
        if (write) projectWriteTargetResolver.assertResourceScope(applicationId, "module", moduleId, request);
    }


    @Autowired
    private FlowModuleManager flowModuleManager;

    @Autowired
    private ModuleManager moduleManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Operation(summary = "获取模块角色定义列表")
    @GetMapping("/roles/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<FlowRoleDefine> listFlowRoleDefines(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        List<FlowRoleDefine> roles = flowModuleManager.listFlowRoleDefines(moduleId);
        return PageQueryResult.createResult(page(roles, pageDesc), pageDesc);
    }

    @Operation(summary = "获取模块角色定义列表(含通用模块)")
    @GetMapping("/roles/map/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<FlowRoleDefine> listFlowRoleDefinesForMap(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        List<FlowRoleDefine> roles = flowModuleManager.listFlowRoleDefinesForMap(moduleId);
        return PageQueryResult.createResult(page(roles, pageDesc), pageDesc);
    }

    @Operation(summary = "新增流程角色定义")
    @PostMapping("/role")
    @WrapUpResponseBody
    @Transactional
    public FlowRoleDefine saveFlowRoleDefine(@RequestBody FlowRoleDefine roleDefine, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", roleDefine.getModuleId(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", roleDefine.getModuleId(), request);
            FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, roleDefine.getModuleId(), request, true,
                "workflow", "create", "创建流程角色定义：" + roleDefine.getRoleCode());
            flowModuleManager.saveFlowRoleDefine(roleDefine);
            projectWriteGateManager.markChanged(writeApplicationId);
            return roleDefine;

        });
    }

    @Operation(summary = "更新流程角色定义")
    @PutMapping("/role")
    @WrapUpResponseBody
    @Transactional
    public ResponseData updateFlowRoleDefine(@RequestBody FlowRoleDefine roleDefine, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", roleDefine.getModuleId(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", roleDefine.getModuleId(), request);
            FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, roleDefine.getModuleId(), request, true,
                "workflow", "update", "修改流程角色定义：" + roleDefine.getRoleCode());
            flowModuleManager.updateFlowRoleDefine(roleDefine);
            projectWriteGateManager.markChanged(writeApplicationId);
            return ResponseData.makeSuccessResponse();

        });
    }

    @Operation(summary = "删除流程角色定义")
    @DeleteMapping("/role/{moduleId}/{roleCode}")
    @WrapUpResponseBody
    @Transactional
    public ResponseData deleteFlowRoleDefine(
            @PathVariable String moduleId,
            @PathVariable String roleCode,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", moduleId, request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", moduleId, request);
            FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, moduleId, request, true,
                "workflow", "delete", "删除流程角色定义：" + roleCode);
            flowModuleManager.deleteFlowRoleDefine(moduleId, roleCode);
            projectWriteGateManager.markChanged(writeApplicationId);
            return ResponseData.makeSuccessResponse();

        });
    }

    @Operation(summary = "获取模块变量定义列表")
    @GetMapping("/variables/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<FlowVariableDefine> listFlowVariableDefines(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        List<FlowVariableDefine> variables = flowModuleManager.listFlowVariableDefines(moduleId);
        return PageQueryResult.createResult(page(variables, pageDesc), pageDesc);
    }

    @Operation(summary = "获取模块变量定义列表(含通用模块)")
    @GetMapping("/variables/map/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<FlowVariableDefine> listFlowVariableDefinesForMap(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        List<FlowVariableDefine> variables = flowModuleManager.listFlowVariableDefinesForMap(moduleId);
        return PageQueryResult.createResult(page(variables, pageDesc), pageDesc);
    }

    @Operation(summary = "新增流程变量定义")
    @PostMapping("/variable")
    @WrapUpResponseBody
    @Transactional
    public FlowVariableDefine saveFlowVariableDefine(@RequestBody FlowVariableDefine variableDefine, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", variableDefine.getModuleId(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", variableDefine.getModuleId(), request);
            FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, variableDefine.getModuleId(), request, true,
                "workflow", "create", "创建流程变量定义：" + variableDefine.getVarName());
            flowModuleManager.saveFlowVariableDefine(variableDefine);
            projectWriteGateManager.markChanged(writeApplicationId);
            return variableDefine;

        });
    }

    @Operation(summary = "更新流程变量定义")
    @PutMapping("/variable")
    @WrapUpResponseBody
    @Transactional
    public ResponseData updateFlowVariableDefine(@RequestBody FlowVariableDefine variableDefine, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", variableDefine.getModuleId(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", variableDefine.getModuleId(), request);
            FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, variableDefine.getModuleId(), request, true,
                "workflow", "update", "修改流程变量定义：" + variableDefine.getVarName());
            flowModuleManager.updateFlowVariableDefine(variableDefine);
            projectWriteGateManager.markChanged(writeApplicationId);
            return ResponseData.makeSuccessResponse();

        });
    }

    @Operation(summary = "删除流程变量定义")
    @DeleteMapping("/variable/{moduleId}/{varName}")
    @WrapUpResponseBody
    @Transactional
    public ResponseData deleteFlowVariableDefine(
            @PathVariable String moduleId,
            @PathVariable String varName,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", moduleId, request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", moduleId, request);
            FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, moduleId, request, true,
                "workflow", "delete", "删除流程变量定义：" + varName);
            flowModuleManager.deleteFlowVariableDefine(moduleId, varName);
            projectWriteGateManager.markChanged(writeApplicationId);
            return ResponseData.makeSuccessResponse();

        });
    }

    @Operation(summary = "获取模块阶段定义列表")
    @GetMapping("/stages/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<FlowStageDefine> listFlowStageDefines(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        List<FlowStageDefine> stages = flowModuleManager.listFlowStageDefines(moduleId);
        return PageQueryResult.createResult(page(stages, pageDesc), pageDesc);
    }

    @Operation(summary = "获取模块阶段定义列表(含通用模块)")
    @GetMapping("/stages/map/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<FlowStageDefine> listFlowStageDefinesForMap(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        List<FlowStageDefine> stages = flowModuleManager.listFlowStageDefinesForMap(moduleId);
        return PageQueryResult.createResult(page(stages, pageDesc), pageDesc);
    }

    @Operation(summary = "新增流程阶段定义")
    @PostMapping("/stage")
    @WrapUpResponseBody
    @Transactional
    public FlowStageDefine saveFlowStageDefine(@RequestBody FlowStageDefine stageDefine, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", stageDefine.getModuleId(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", stageDefine.getModuleId(), request);
            FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, stageDefine.getModuleId(), request, true,
                "workflow", "create", "创建流程阶段定义：" + stageDefine.getStageCode());
            flowModuleManager.saveFlowStageDefine(stageDefine);
            projectWriteGateManager.markChanged(writeApplicationId);
            return stageDefine;

        });
    }

    @Operation(summary = "更新流程阶段定义")
    @PutMapping("/stage")
    @WrapUpResponseBody
    @Transactional
    public ResponseData updateFlowStageDefine(@RequestBody FlowStageDefine stageDefine, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", stageDefine.getModuleId(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", stageDefine.getModuleId(), request);
            FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, stageDefine.getModuleId(), request, true,
                "workflow", "update", "修改流程阶段定义：" + stageDefine.getStageCode());
            flowModuleManager.updateFlowStageDefine(stageDefine);
            projectWriteGateManager.markChanged(writeApplicationId);
            return ResponseData.makeSuccessResponse();

        });
    }

    @Operation(summary = "删除流程阶段定义")
    @DeleteMapping("/stage/{moduleId}/{stageCode}")
    @WrapUpResponseBody
    @Transactional
    public ResponseData deleteFlowStageDefine(
            @PathVariable String moduleId,
            @PathVariable String stageCode,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", moduleId, request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", moduleId, request);
            FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, moduleId, request, true,
                "workflow", "delete", "删除流程阶段定义：" + stageCode);
            flowModuleManager.deleteFlowStageDefineById(moduleId, stageCode);
            projectWriteGateManager.markChanged(writeApplicationId);
            return ResponseData.makeSuccessResponse();

        });
    }

    @Operation(summary = "获取模块机构定义列表")
    @GetMapping("/organizes/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<FlowOrganizeDefine> listFlowOrganizeDefines(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        List<FlowOrganizeDefine> organizes = flowModuleManager.listFlowOrganizeDefines(moduleId);
        return PageQueryResult.createResult(page(organizes, pageDesc), pageDesc);
    }

    @Operation(summary = "获取模块机构定义列表(含通用模块)")
    @GetMapping("/organizes/map/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<FlowOrganizeDefine> listFlowOrganizeDefinesForMap(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        List<FlowOrganizeDefine> organizes = flowModuleManager.listFlowOrganizeDefinesForMap(moduleId);
        return PageQueryResult.createResult(page(organizes, pageDesc), pageDesc);
    }

    @Operation(summary = "新增流程机构定义")
    @PostMapping("/organize")
    @WrapUpResponseBody
    @Transactional
    public FlowOrganizeDefine saveFlowOrganizeDefine(@RequestBody FlowOrganizeDefine organizeDefine, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", organizeDefine.getModuleId(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", organizeDefine.getModuleId(), request);
            FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, organizeDefine.getModuleId(), request, true,
                "workflow", "create", "创建流程机构定义：" + organizeDefine.getRoleCode());
            flowModuleManager.saveFlowOrganizeDefine(organizeDefine);
            projectWriteGateManager.markChanged(writeApplicationId);
            return organizeDefine;

        });
    }

    @Operation(summary = "更新流程机构定义")
    @PutMapping("/organize")
    @WrapUpResponseBody
    @Transactional
    public ResponseData updateFlowOrganizeDefine(@RequestBody FlowOrganizeDefine organizeDefine, HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", organizeDefine.getModuleId(), request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", organizeDefine.getModuleId(), request);
            FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, organizeDefine.getModuleId(), request, true,
                "workflow", "update", "修改流程机构定义：" + organizeDefine.getRoleCode());
            flowModuleManager.updateFlowOrganizeDefine(organizeDefine);
            projectWriteGateManager.markChanged(writeApplicationId);
            return ResponseData.makeSuccessResponse();

        });
    }

    @Operation(summary = "删除流程机构定义")
    @DeleteMapping("/organize/{moduleId}/{roleCode}")
    @WrapUpResponseBody
    @Transactional
    public ResponseData deleteFlowOrganizeDefine(
            @PathVariable String moduleId,
            @PathVariable String roleCode,
            HttpServletRequest request) {
        String writeExpectedGeneration = ProjectWriteTargetResolver.expectedGeneration(request);
        UserInfo writeUser = SessionDataUtils.assertGetSessionUser(request);
        String writeApplicationId = projectWriteTargetResolver.resourceApplication("module", moduleId, request);
        return projectWriteGateManager.execute(writeApplicationId, writeExpectedGeneration, writeUser, ProjectWriteGateManager.WriteMode.CONTENT, () -> {
            projectWriteTargetResolver.assertResourceScope(writeApplicationId, "module", moduleId, request);
            FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, moduleId, request, true,
                "workflow", "delete", "删除流程机构定义：" + roleCode);
            flowModuleManager.deleteFlowOrganizeDefineById(moduleId, roleCode);
            projectWriteGateManager.markChanged(writeApplicationId);
            return ResponseData.makeSuccessResponse();

        });
    }

    private <T> List<T> page(List<T> records, PageDesc pageDesc) {
        List<T> source = records == null ? List.of() : records;
        if (pageDesc == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.page_desc_required"));
        }
        if (pageDesc.getPageNo() < 1 || pageDesc.getPageSize() < 1 || pageDesc.getPageSize() > 1000) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.page_params_invalid"));
        }
        pageDesc.setTotalRows(source.size());
        int pageSize = pageDesc.getPageSize();
        int start = Math.max(0, pageDesc.getRowStart());
        if (start >= source.size()) {
            return new ArrayList<>();
        }
        int end = Math.min(source.size(), start + pageSize);
        return new ArrayList<>(source.subList(start, end));
    }
}
