package net.locode.platform.workflow.controller;

import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ModuleManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.workflow.po.FlowOrganizeDefine;
import net.locode.platform.workflow.po.FlowRoleDefine;
import net.locode.platform.workflow.po.FlowStageDefine;
import net.locode.platform.workflow.po.FlowVariableDefine;
import net.locode.platform.workflow.service.FlowModuleManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.List;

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
    public ResponseData saveFlowRoleDefine(@RequestBody FlowRoleDefine roleDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, roleDefine.getModuleId(), request, true,
            "workflow", "create", "创建流程角色定义：" + roleDefine.getRoleCode());
        flowModuleManager.saveFlowRoleDefine(roleDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "更新流程角色定义")
    @PutMapping("/role")
    @WrapUpResponseBody
    public ResponseData updateFlowRoleDefine(@RequestBody FlowRoleDefine roleDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, roleDefine.getModuleId(), request, true,
            "workflow", "update", "修改流程角色定义：" + roleDefine.getRoleCode());
        flowModuleManager.updateFlowRoleDefine(roleDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除流程角色定义")
    @DeleteMapping("/role/{moduleId}/{roleCode}")
    @WrapUpResponseBody
    public ResponseData deleteFlowRoleDefine(
            @PathVariable String moduleId,
            @PathVariable String roleCode,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, moduleId, request, true,
            "workflow", "delete", "删除流程角色定义：" + roleCode);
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
    public ResponseData saveFlowVariableDefine(@RequestBody FlowVariableDefine variableDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, variableDefine.getModuleId(), request, true,
            "workflow", "create", "创建流程变量定义：" + variableDefine.getVarName());
        flowModuleManager.saveFlowVariableDefine(variableDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "更新流程变量定义")
    @PutMapping("/variable")
    @WrapUpResponseBody
    public ResponseData updateFlowVariableDefine(@RequestBody FlowVariableDefine variableDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, variableDefine.getModuleId(), request, true,
            "workflow", "update", "修改流程变量定义：" + variableDefine.getVarName());
        flowModuleManager.updateFlowVariableDefine(variableDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除流程变量定义")
    @DeleteMapping("/variable/{moduleId}/{varName}")
    @WrapUpResponseBody
    public ResponseData deleteFlowVariableDefine(
            @PathVariable String moduleId,
            @PathVariable String varName,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, moduleId, request, true,
            "workflow", "delete", "删除流程变量定义：" + varName);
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
    public ResponseData saveFlowStageDefine(@RequestBody FlowStageDefine stageDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, stageDefine.getModuleId(), request, true,
            "workflow", "create", "创建流程阶段定义：" + stageDefine.getStageCode());
        flowModuleManager.saveFlowStageDefine(stageDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "更新流程阶段定义")
    @PutMapping("/stage")
    @WrapUpResponseBody
    public ResponseData updateFlowStageDefine(@RequestBody FlowStageDefine stageDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, stageDefine.getModuleId(), request, true,
            "workflow", "update", "修改流程阶段定义：" + stageDefine.getStageCode());
        flowModuleManager.updateFlowStageDefine(stageDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除流程阶段定义")
    @DeleteMapping("/stage/{moduleId}/{stageCode}")
    @WrapUpResponseBody
    public ResponseData deleteFlowStageDefine(
            @PathVariable String moduleId,
            @PathVariable String stageCode,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, moduleId, request, true,
            "workflow", "delete", "删除流程阶段定义：" + stageCode);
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
    public ResponseData saveFlowOrganizeDefine(@RequestBody FlowOrganizeDefine organizeDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, organizeDefine.getModuleId(), request, true,
            "workflow", "create", "创建流程机构定义：" + organizeDefine.getRoleCode());
        flowModuleManager.saveFlowOrganizeDefine(organizeDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "更新流程机构定义")
    @PutMapping("/organize")
    @WrapUpResponseBody
    public ResponseData updateFlowOrganizeDefine(@RequestBody FlowOrganizeDefine organizeDefine, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, organizeDefine.getModuleId(), request, true,
            "workflow", "update", "修改流程机构定义：" + organizeDefine.getRoleCode());
        flowModuleManager.updateFlowOrganizeDefine(organizeDefine);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除流程机构定义")
    @DeleteMapping("/organize/{moduleId}/{roleCode}")
    @WrapUpResponseBody
    public ResponseData deleteFlowOrganizeDefine(
            @PathVariable String moduleId,
            @PathVariable String roleCode,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogModule(moduleManager, applicationManager, moduleId, request, true,
            "workflow", "delete", "删除流程机构定义：" + roleCode);
        flowModuleManager.deleteFlowOrganizeDefineById(moduleId, roleCode);
        return ResponseData.makeSuccessResponse();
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
