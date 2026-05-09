package net.locode.platform.workflow.controller;

import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.workflow.po.FlowOrganizeDefine;
import net.locode.platform.workflow.po.FlowRoleDefine;
import net.locode.platform.workflow.po.FlowStageDefine;
import net.locode.platform.workflow.po.FlowVariableDefine;
import net.locode.platform.workflow.service.FlowModuleManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 流程模块管理，模块阶段、模块变量、模块机构、模块角色
 */
@Tag(name = "流程模块管理", description = "模块阶段、模块变量、模块机构、模块角色")
@Controller
@RequestMapping("/flow/module")
public class FlowModuleController extends BaseController {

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
        if (roles != null) {
            pageDesc.setTotalRows(roles.size());
        }
        return PageQueryResult.createResult(roles, pageDesc);
    }

    @Operation(summary = "获取模块角色定义列表(含通用模块)")
    @GetMapping("/roles/map/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<FlowRoleDefine> listFlowRoleDefinesForMap(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        List<FlowRoleDefine> roles = flowModuleManager.listFlowRoleDefinesForMap(moduleId);
        if (roles != null) {
            pageDesc.setTotalRows(roles.size());
        }
        return PageQueryResult.createResult(roles, pageDesc);
    }

    @Operation(summary = "新增流程角色定义")
    @PostMapping("/role")
    @WrapUpResponseBody
    @RecordOperationLog(content = "创建流程角色定义：{roleDefine.roleCode}", module = "workflow", method = "create")
    public ResponseData saveFlowRoleDefine(@RequestBody FlowRoleDefine roleDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, roleDefine.getModuleId(), request, true);
        flowModuleManager.saveFlowRoleDefine(roleDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "更新流程角色定义")
    @PutMapping("/role")
    @WrapUpResponseBody
    @RecordOperationLog(content = "修改流程角色定义：{roleDefine.roleCode}", module = "workflow", method = "update")
    public ResponseData updateFlowRoleDefine(@RequestBody FlowRoleDefine roleDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, roleDefine.getModuleId(), request, true);
        flowModuleManager.updateFlowRoleDefine(roleDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除流程角色定义")
    @DeleteMapping("/role/{moduleId}/{roleCode}")
    @WrapUpResponseBody
    @RecordOperationLog(content = "删除流程角色定义：{roleCode}", module = "workflow", method = "delete")
    public ResponseData deleteFlowRoleDefine(
            @PathVariable String moduleId,
            @PathVariable String roleCode,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, true);
        flowModuleManager.deleteFlowRoleDefine(moduleId, roleCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "获取模块变量定义列表")
    @GetMapping("/variables/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<FlowVariableDefine> listFlowVariableDefines(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        List<FlowVariableDefine> variables = flowModuleManager.listFlowVariableDefines(moduleId);
        if (variables != null) {
            pageDesc.setTotalRows(variables.size());
        }
        return PageQueryResult.createResult(variables, pageDesc);
    }

    @Operation(summary = "获取模块变量定义列表(含通用模块)")
    @GetMapping("/variables/map/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<FlowVariableDefine> listFlowVariableDefinesForMap(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        List<FlowVariableDefine> variables = flowModuleManager.listFlowVariableDefinesForMap(moduleId);
        if (variables != null) {
            pageDesc.setTotalRows(variables.size());
        }
        return PageQueryResult.createResult(variables, pageDesc);
    }

    @Operation(summary = "新增流程变量定义")
    @PostMapping("/variable")
    @WrapUpResponseBody
    @RecordOperationLog(content = "创建流程变量定义：{variableDefine.varName}", module = "workflow", method = "create")
    public ResponseData saveFlowVariableDefine(@RequestBody FlowVariableDefine variableDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, variableDefine.getModuleId(), request, true);
        flowModuleManager.saveFlowVariableDefine(variableDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "更新流程变量定义")
    @PutMapping("/variable")
    @WrapUpResponseBody
    @RecordOperationLog(content = "修改流程变量定义：{variableDefine.varName}", module = "workflow", method = "update")
    public ResponseData updateFlowVariableDefine(@RequestBody FlowVariableDefine variableDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, variableDefine.getModuleId(), request, true);
        flowModuleManager.updateFlowVariableDefine(variableDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除流程变量定义")
    @DeleteMapping("/variable/{moduleId}/{varName}")
    @WrapUpResponseBody
    @RecordOperationLog(content = "删除流程变量定义：{varName}", module = "workflow", method = "delete")
    public ResponseData deleteFlowVariableDefine(
            @PathVariable String moduleId,
            @PathVariable String varName,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, true);
        flowModuleManager.deleteFlowVariableDefine(moduleId, varName);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "获取模块阶段定义列表")
    @GetMapping("/stages/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<FlowStageDefine> listFlowStageDefines(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        List<FlowStageDefine> stages = flowModuleManager.listFlowStageDefines(moduleId);
        if (stages != null) {
            pageDesc.setTotalRows(stages.size());
        }
        return PageQueryResult.createResult(stages, pageDesc);
    }

    @Operation(summary = "获取模块阶段定义列表(含通用模块)")
    @GetMapping("/stages/map/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<FlowStageDefine> listFlowStageDefinesForMap(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        List<FlowStageDefine> stages = flowModuleManager.listFlowStageDefinesForMap(moduleId);
        if (stages != null) {
            pageDesc.setTotalRows(stages.size());
        }
        return PageQueryResult.createResult(stages, pageDesc);
    }

    @Operation(summary = "新增流程阶段定义")
    @PostMapping("/stage")
    @WrapUpResponseBody
    @RecordOperationLog(content = "创建流程阶段定义：{stageDefine.stageCode}", module = "workflow", method = "create")
    public ResponseData saveFlowStageDefine(@RequestBody FlowStageDefine stageDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, stageDefine.getModuleId(), request, true);
        flowModuleManager.saveFlowStageDefine(stageDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "更新流程阶段定义")
    @PutMapping("/stage")
    @WrapUpResponseBody
    @RecordOperationLog(content = "修改流程阶段定义：{stageDefine.stageCode}", module = "workflow", method = "update")
    public ResponseData updateFlowStageDefine(@RequestBody FlowStageDefine stageDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, stageDefine.getModuleId(), request, true);
        flowModuleManager.updateFlowStageDefine(stageDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除流程阶段定义")
    @DeleteMapping("/stage/{moduleId}/{stageCode}")
    @WrapUpResponseBody
    @RecordOperationLog(content = "删除流程阶段定义：{stageCode}", module = "workflow", method = "delete")
    public ResponseData deleteFlowStageDefine(
            @PathVariable String moduleId,
            @PathVariable String stageCode,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, true);
        flowModuleManager.deleteFlowStageDefineById(moduleId, stageCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "获取模块机构定义列表")
    @GetMapping("/organizes/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<FlowOrganizeDefine> listFlowOrganizeDefines(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        List<FlowOrganizeDefine> organizes = flowModuleManager.listFlowOrganizeDefines(moduleId);
        if (organizes != null) {
            pageDesc.setTotalRows(organizes.size());
        }
        return PageQueryResult.createResult(organizes, pageDesc);
    }

    @Operation(summary = "获取模块机构定义列表(含通用模块)")
    @GetMapping("/organizes/map/{moduleId}")
    @WrapUpResponseBody
    public PageQueryResult<FlowOrganizeDefine> listFlowOrganizeDefinesForMap(
            @PathVariable String moduleId, PageDesc pageDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, false);
        List<FlowOrganizeDefine> organizes = flowModuleManager.listFlowOrganizeDefinesForMap(moduleId);
        if (organizes != null) {
            pageDesc.setTotalRows(organizes.size());
        }
        return PageQueryResult.createResult(organizes, pageDesc);
    }

    @Operation(summary = "新增流程机构定义")
    @PostMapping("/organize")
    @WrapUpResponseBody
    @RecordOperationLog(content = "创建流程机构定义：{organizeDefine.roleCode}", module = "workflow", method = "create")
    public ResponseData saveFlowOrganizeDefine(@RequestBody FlowOrganizeDefine organizeDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, organizeDefine.getModuleId(), request, true);
        flowModuleManager.saveFlowOrganizeDefine(organizeDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "更新流程机构定义")
    @PutMapping("/organize")
    @WrapUpResponseBody
    @RecordOperationLog(content = "修改流程机构定义：{organizeDefine.roleCode}", module = "workflow", method = "update")
    public ResponseData updateFlowOrganizeDefine(@RequestBody FlowOrganizeDefine organizeDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, organizeDefine.getModuleId(), request, true);
        flowModuleManager.updateFlowOrganizeDefine(organizeDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除流程机构定义")
    @DeleteMapping("/organize/{moduleId}/{roleCode}")
    @WrapUpResponseBody
    @RecordOperationLog(content = "删除流程机构定义：{roleCode}", module = "workflow", method = "delete")
    public ResponseData deleteFlowOrganizeDefine(
            @PathVariable String moduleId,
            @PathVariable String roleCode,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertModule(moduleManager, applicationManager, moduleId, request, true);
        flowModuleManager.deleteFlowOrganizeDefineById(moduleId, roleCode);
        return ResponseData.makeSuccessResponse();
    }
}
