package net.locode.platform.workflow.controller;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.CreateFlowOptions;
import net.locode.platform.workflow.commons.SubmitOptOptions;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowDefine;
import net.locode.platform.workflow.service.FlowExecutionService;
import net.locode.platform.workflow.service.FlowNodeDispatchService;
import net.locode.platform.workflow.service.FlowOrganizeService;
import net.locode.platform.workflow.service.FlowInstanceLifecycleService;
import net.locode.platform.workflow.service.FlowNodeMaintenanceService;
import net.locode.platform.workflow.service.FlowRoutingService;
import net.locode.platform.workflow.service.FlowRuntimeQueryService;
import net.locode.platform.workflow.service.FlowTeamService;
import net.locode.platform.workflow.service.FlowVariableService;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 流程引擎接口，包括：创建流程、提交流程、修改流程变量、流程角色、流程组织
 */
@Tag(name = "流程引擎接口", description = "创建流程、提交流程、修改流程变量、流程角色、流程组织")
@Controller
@RequestMapping("/flow/engine")
public class FlowEngineController extends BaseController {

    @Autowired
    private FlowExecutionService flowExecutionService;

    @Autowired
    private FlowNodeDispatchService flowNodeDispatchService;

    @Autowired
    private FlowVariableService flowVariableService;

    @Autowired
    private FlowTeamService flowTeamService;

    @Autowired
    private FlowOrganizeService flowOrganizeService;

    @Autowired
    private FlowRuntimeQueryService flowRuntimeQueryService;

    @Autowired
    private FlowNodeMaintenanceService flowNodeMaintenanceService;

    @Autowired
    private FlowInstanceLifecycleService flowInstanceLifecycleService;

    @Autowired
    private FlowRoutingService flowRoutingService;

    @Autowired
    private FlowDefine flowDefine;

    @Operation(summary = "创建流程实例")
    @PostMapping("/createInstance")
    @WrapUpResponseBody
    public FlowInstance createFlowInstance(@RequestBody CreateFlowOptions options, HttpServletRequest request) {
        FlowInfo flowInfo = FlowOptAuthUtil.assertAndLogFlow(flowDefine, options.getFlowCode(),
            request, true, "流程定义不存在",
            "workflow", "create", "创建流程实例：" + options.getFlowCode());
        options.setClientLocale(WebOptUtils.getCurrentLocale(request));
        options.setSessionUser(SessionDataUtils.getSessionUser(request));
        options.setLoginInfo(SessionDataUtils.getSessionLoginInfo(request));
        options.setTopUnit(flowInfo.getTopUnit());
        return flowExecutionService.createInstance(options, WorkflowExecutionContext.builder()
            .topUnit(flowInfo.getTopUnit())
            .applicationId(flowInfo.getApplicationId())
            .operator(options.getSessionUser())
            .locale(options.getClientLocale())
            .loginInfo(options.getLoginInfo())
            .build());
    }

    @Operation(summary = "提交节点")
    @PostMapping("/submitOpt")
    @WrapUpResponseBody
    public List<String> submitOpt(@RequestBody SubmitOptOptions options, HttpServletRequest request) {
        if (StringUtils.isBlank(options.getNodeInstId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.node_inst_id_required"));
        }
        FlowInstance flowInst = FlowOptAuthUtil.assertAndLogFlowInstanceByNode(
            flowRuntimeQueryService, options.getNodeInstId(), request, true,
            "workflow", "submit", "提交节点：" + options.getNodeInstId());
        options.setClientLocale(WebOptUtils.getCurrentLocale(request));
        options.setSessionUser(SessionDataUtils.getSessionUser(request));
        options.setLoginInfo(SessionDataUtils.getSessionLoginInfo(request));
        options.setTopUnit(flowInst.getTopUnit());
        return flowExecutionService.submitOpt(options, WorkflowExecutionContext.builder()
            .topUnit(flowInst.getTopUnit())
            .applicationId(flowInst.getApplicationId())
            .operator(options.getSessionUser())
            .locale(options.getClientLocale())
            .loginInfo(options.getLoginInfo())
            .build());
    }

    @Operation(summary = "预判下一步节点")
    @PostMapping("/viewNextNode")
    @WrapUpResponseBody
    public Set<NodeInfo> viewNextNode(@RequestBody SubmitOptOptions options, HttpServletRequest request) {
        if (StringUtils.isBlank(options.getNodeInstId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.node_inst_id_required"));
        }
        FlowOptAuthUtil.assertFlowInstanceByNode(flowRuntimeQueryService, options.getNodeInstId(), request, false);
        options.setClientLocale(WebOptUtils.getCurrentLocale(request));
        options.setSessionUser(SessionDataUtils.getSessionUser(request));
        options.setLoginInfo(SessionDataUtils.getSessionLoginInfo(request));
        return flowRoutingService.viewNextNode(options);
    }

    @Operation(summary = "查看下一节点可操作人员")
    @PostMapping("/viewNextNodeOperator")
    @WrapUpResponseBody
    public Set<String> viewNextNodeOperator(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String nextNodeId = jsonObject.getString("nextNodeId");
        SubmitOptOptions options = JSON.parseObject(jsonObject.getString("options"), SubmitOptOptions.class);
        if (options == null || StringUtils.isBlank(options.getNodeInstId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.node_inst_id_required"));
        }
        FlowOptAuthUtil.assertFlowInstanceByNode(flowRuntimeQueryService, options.getNodeInstId(), request, false);
        options.setClientLocale(WebOptUtils.getCurrentLocale(request));
        options.setSessionUser(SessionDataUtils.getSessionUser(request));
        options.setLoginInfo(SessionDataUtils.getSessionLoginInfo(request));
        return flowRoutingService.viewNextNodeOperator(nextNodeId, options);
    }

    @Operation(summary = "回退节点")
    @PostMapping("/rollBackNode")
    @WrapUpResponseBody
    public String rollBackNode(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String nodeInstId = jsonObject.getString("nodeInstId");
        FlowOptAuthUtil.assertAndLogFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, true,
            "workflow", "rollBack", "回退节点：" + nodeInstId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        return flowNodeDispatchService.rollBackNode(nodeInstId, currentUser);
    }

    @Operation(summary = "检查节点能否撤回")
    @GetMapping("/nodeCanBeReclaim/{nodeInstId}")
    @WrapUpResponseBody
    public boolean nodeCanBeReclaim(@PathVariable String nodeInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, false);
        return flowNodeDispatchService.nodeCanBeReclaim(nodeInstId);
    }

    @Operation(summary = "撤回节点")
    @PostMapping("/reclaimNode/{nodeInstId}")
    @WrapUpResponseBody
    public NodeInstance reclaimNode(@PathVariable String nodeInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, true,
            "workflow", "reclaim", "撤回节点：" + nodeInstId);
        String userCode = SessionDataUtils.assertGetSessionUserCode(request);
        return flowNodeDispatchService.reclaimNode(nodeInstId, userCode);
    }

    @Operation(summary = "获取流程中可以创建的节点")
    @GetMapping("/nodeForCreate/{flowInstId}")
    @WrapUpResponseBody
    public Map<String, String> listFlowNodeForCreate(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowRuntimeQueryService.listFlowNodeForCreate(flowInstId);
    }

    @Operation(summary = "创建游离节点")
    @PostMapping("/isolatedNode")
    @WrapUpResponseBody
    public NodeInstance createIsolatedNodeInst(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String flowInstId = jsonObject.getString("flowInstId");
        String curNodeInstId = jsonObject.getString("curNodeInstId");
        String nodeCode = jsonObject.getString("nodeCode");
        String userCode = jsonObject.getString("userCode");
        String unitCode = jsonObject.getString("unitCode");
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "create", "创建游离节点，流程实例：" + flowInstId);
        String createUser = SessionDataUtils.assertGetSessionUserCode(request);
        return flowNodeDispatchService.createIsolatedNodeInst(flowInstId, curNodeInstId, nodeCode, createUser, userCode, unitCode);
    }

    @Operation(summary = "复制多实例节点")
    @PostMapping("/duplicateMultiNode")
    @WrapUpResponseBody
    public NodeInstance duplicateMultiNodeInst(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String flowInstId = jsonObject.getString("flowInstId");
        String nodeCode = jsonObject.getString("nodeCode");
        String userCode = jsonObject.getString("userCode");
        String unitCode = jsonObject.getString("unitCode");
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "create", "复制多实例节点，流程实例：" + flowInstId);
        String createUser = SessionDataUtils.assertGetSessionUserCode(request);
        return flowNodeDispatchService.duplicateMultiNodeInst(flowInstId, nodeCode, createUser, userCode, unitCode);
    }

    @Operation(summary = "创建前置节点")
    @PostMapping("/prepNode")
    @WrapUpResponseBody
    public NodeInstance createPrepNodeInst(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String flowInstId = jsonObject.getString("flowInstId");
        String curNodeInstId = jsonObject.getString("curNodeInstId");
        String nodeCode = jsonObject.getString("nodeCode");
        String userCode = jsonObject.getString("userCode");
        String unitCode = jsonObject.getString("unitCode");
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "create", "创建前置节点，流程实例：" + flowInstId);
        String createUser = SessionDataUtils.assertGetSessionUserCode(request);
        return flowNodeDispatchService.createPrepNodeInst(flowInstId, curNodeInstId, nodeCode, createUser, userCode, unitCode);
    }

    @Operation(summary = "更新节点参数")
    @PostMapping("/updateNodeParam")
    @WrapUpResponseBody
    public ResponseData updateNodeInstanceParam(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String nodeInstId = jsonObject.getString("nodeInstId");
        String nodeParam = jsonObject.getString("nodeParam");
        FlowOptAuthUtil.assertAndLogFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, true,
            "workflow", "update", "更新节点参数：" + nodeInstId);
        flowNodeMaintenanceService.updateNodeInstanceParam(nodeInstId, nodeParam);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "锁定节点任务")
    @PostMapping("/lockTask")
    @WrapUpResponseBody
    public ResponseData lockNodeTask(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String nodeInstId = jsonObject.getString("nodeInstId");
        String userCode = jsonObject.getString("userCode");
        FlowOptAuthUtil.assertAndLogFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, true,
            "workflow", "update", "锁定节点任务：" + nodeInstId);
        flowNodeMaintenanceService.lockNodeTask(nodeInstId, userCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "设置流程父节点")
    @PostMapping("/updateParentNode")
    @WrapUpResponseBody
    public ResponseData updateFlowInstParentNode(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String flowInstId = jsonObject.getString("flowInstId");
        String parentFlowInstId = jsonObject.getString("parentFlowInstId");
        String parentNodeInstId = jsonObject.getString("parentNodeInstId");
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "update", "设置流程父节点，流程实例：" + flowInstId);
        flowInstanceLifecycleService.updateFlowInstParentNode(flowInstId, parentFlowInstId, parentNodeInstId);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "关闭其他分支节点")
    @PostMapping("/disableOtherBranch")
    @WrapUpResponseBody
    public ResponseData disableOtherBranchNodes(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String nodeInstId = jsonObject.getString("nodeInstId");
        String optUserCode = jsonObject.getString("optUserCode");
        FlowOptAuthUtil.assertAndLogFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, true,
            "workflow", "update", "关闭其他分支节点：" + nodeInstId);
        flowNodeDispatchService.disableOtherBranchNodes(nodeInstId, optUserCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "查询指定节点实例列表")
    @GetMapping("/nodeInstances/{flowInstId}/{nodeCode}")
    @WrapUpResponseBody
    public List<NodeInstance> listNodeInstanceByNodeCode(
            @PathVariable String flowInstId,
            @PathVariable String nodeCode,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowRuntimeQueryService.listNodeInstanceByNodeCode(flowInstId, nodeCode);
    }

    @Operation(summary = "获取节点阶段信息")
    @GetMapping("/nodeStage/{nodeInstId}")
    @WrapUpResponseBody
    public FlowStage getFlowStageByNodeInstId(@PathVariable String nodeInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, false);
        return flowRuntimeQueryService.getFlowStageByNodeInstId(nodeInstId);
    }

    @Operation(summary = "保存流程变量")
    @PostMapping("/flowVariable")
    @WrapUpResponseBody
    public ResponseData saveFlowVariable(@RequestBody FlowVariable flowVariable, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowVariable.getFlowInstId(), request, true,
            "workflow", "update", "保存流程变量，流程实例：" + flowVariable.getFlowInstId());
        Object value = flowVariable.getVarValue();
        if (FlowVariable.FLOW_VARIABLE_TYPE_COLLECTION.equals(flowVariable.getVarType())
            && StringUtils.isNotBlank(flowVariable.getVarValue())) {
            value = JSON.parseArray(flowVariable.getVarValue(), String.class);
        }
        flowVariableService.saveFlowVariable(flowVariable.getFlowInstId(), flowVariable.getVarName(), value);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "保存节点变量")
    @PostMapping("/nodeVariable")
    @WrapUpResponseBody
    public ResponseData saveFlowNodeVariable(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String nodeInstId = jsonObject.getString("nodeInstId");
        String varName = jsonObject.getString("varName");
        Object varValue = jsonObject.get("varValue");
        FlowOptAuthUtil.assertAndLogFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, true,
            "workflow", "update", "保存节点变量：" + nodeInstId);
        flowVariableService.saveFlowNodeVariable(nodeInstId, varName, varValue);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除流程变量")
    @DeleteMapping("/flowVariable")
    @WrapUpResponseBody
    public ResponseData deleteFlowVariable(@RequestBody FlowVariable flowVariable, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowVariable.getFlowInstId(), request, true,
            "workflow", "delete", "删除流程变量，流程实例：" + flowVariable.getFlowInstId());
        flowVariableService.deleteFlowVariable(flowVariable.getFlowInstId(), flowVariable.getRunToken(), flowVariable.getVarName());
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "查询流程变量")
    @GetMapping("/flowVariables/{flowInstId}")
    @WrapUpResponseBody
    public List<FlowVariable> listFlowVariables(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowVariableService.listFlowVariables(flowInstId);
    }

    @Operation(summary = "按变量名查询流程变量")
    @GetMapping("/flowVariables/{flowInstId}/{varName}")
    @WrapUpResponseBody
    public List<FlowVariable> viewFlowVariablesByVarname(
            @PathVariable String flowInstId, @PathVariable String varName, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowVariableService.viewFlowVariablesByVarName(flowInstId, varName);
    }

    @Operation(summary = "查询节点变量")
    @GetMapping("/nodeVariable/{flowInstId}/{runToken}/{varName}")
    @WrapUpResponseBody
    public FlowVariable viewNodeVariable(
            @PathVariable String flowInstId,
            @PathVariable String runToken,
            @PathVariable String varName,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowVariableService.viewNodeVariable(flowInstId, runToken, varName);
    }

    @Operation(summary = "新增多个办件角色成员")
    @PostMapping("/workTeam")
    @WrapUpResponseBody
    public ResponseData assignFlowWorkTeam(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String flowInstId = jsonObject.getString("flowInstId");
        String roleCode = jsonObject.getString("roleCode");
        String runToken = jsonObject.getString("runToken");
        JSONArray userCodeArray = jsonObject.getJSONArray("userCodes");
        if (userCodeArray == null || userCodeArray.isEmpty()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.user_codes_required"));
        }
        List<String> userCodes = userCodeArray.toJavaList(String.class);
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "update", "分配办件角色，流程实例：" + flowInstId);
        flowTeamService.assignFlowWorkTeam(flowInstId, roleCode, runToken, userCodes);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "新增单个办件角色成员")
    @PostMapping("/workTeam/single")
    @WrapUpResponseBody
    public ResponseData addFlowWorkTeam(@RequestBody FlowWorkTeam flowWorkTeam, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowWorkTeam.getFlowInstId(), request, true,
            "workflow", "create", "新增办件角色成员，流程实例：" + flowWorkTeam.getFlowInstId());
        flowTeamService.assignFlowWorkTeam(flowWorkTeam.getFlowInstId(), flowWorkTeam.getRoleCode(),
            flowWorkTeam.getRunToken(), List.of(flowWorkTeam.getUserCode()));
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除办件角色成员")
    @DeleteMapping("/workTeam/{flowInstId}/{roleCode}")
    @WrapUpResponseBody
    public ResponseData deleteFlowWorkTeam(
            @PathVariable String flowInstId,
            @PathVariable String roleCode,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "delete", "删除办件角色，流程实例：" + flowInstId);
        flowTeamService.deleteFlowWorkTeam(flowInstId, roleCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除办件角色成员(指定用户)")
    @DeleteMapping("/workTeam/{flowInstId}/{roleCode}/{userCode}")
    @WrapUpResponseBody
    public ResponseData deleteFlowWorkTeamUser(
            @PathVariable String flowInstId,
            @PathVariable String roleCode,
            @PathVariable String userCode,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "delete", "删除办件角色成员，流程实例：" + flowInstId);
        flowTeamService.deleteFlowWorkTeam(flowInstId, roleCode, userCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "查看办件角色成员")
    @GetMapping("/workTeam/{flowInstId}")
    @WrapUpResponseBody
    public List<FlowWorkTeam> viewFlowWorkTeam(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowTeamService.viewFlowWorkTeam(flowInstId);
    }

    @Operation(summary = "查看办件角色成员(按角色)")
    @GetMapping("/workTeam/{flowInstId}/{roleCode}/users")
    @WrapUpResponseBody
    public List<FlowWorkTeam> viewFlowWorkTeamByRole(
            @PathVariable String flowInstId,
            @PathVariable String roleCode,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowTeamService.viewFlowWorkTeam(flowInstId, roleCode);
    }

    @Operation(summary = "新增多个流程机构")
    @PostMapping("/organize")
    @WrapUpResponseBody
    public ResponseData assignFlowOrganize(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String flowInstId = jsonObject.getString("flowInstId");
        String roleCode = jsonObject.getString("roleCode");
        JSONArray unitCodeArray = jsonObject.getJSONArray("unitCodes");
        if (unitCodeArray == null || unitCodeArray.isEmpty()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.unit_codes_required"));
        }
        List<String> unitCodes = unitCodeArray.toJavaList(String.class);
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "update", "分配流程机构，流程实例：" + flowInstId);
        flowOrganizeService.assignFlowOrganize(flowInstId, roleCode, unitCodes);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "新增单个流程机构")
    @PostMapping("/organize/single")
    @WrapUpResponseBody
    public ResponseData addFlowOrganize(@RequestBody FlowOrganize organize, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, organize.getFlowInstId(), request, true,
            "workflow", "create", "新增流程机构，流程实例：" + organize.getFlowInstId());
        flowOrganizeService.assignFlowOrganize(organize.getFlowInstId(), organize.getRoleCode(), organize.getUnitCode());
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除流程机构")
    @DeleteMapping("/organize/{flowInstId}/{roleCode}")
    @WrapUpResponseBody
    public ResponseData deleteFlowOrganize(
            @PathVariable String flowInstId,
            @PathVariable String roleCode,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "delete", "删除流程机构，流程实例：" + flowInstId);
        flowOrganizeService.deleteFlowOrganize(flowInstId, roleCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除流程机构(指定机构)")
    @DeleteMapping("/organize/{flowInstId}/{roleCode}/{unitCode}")
    @WrapUpResponseBody
    public ResponseData deleteFlowOrganizeUnit(
            @PathVariable String flowInstId,
            @PathVariable String roleCode,
            @PathVariable String unitCode,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "delete", "删除流程机构成员，流程实例：" + flowInstId);
        flowOrganizeService.deleteFlowOrganize(flowInstId, roleCode, unitCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "查看流程机构")
    @GetMapping("/organize/{flowInstId}")
    @WrapUpResponseBody
    public Map<String, List<String>> viewFlowOrganize(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowOrganizeService.viewFlowOrganize(flowInstId);
    }

    @Operation(summary = "查看流程机构(按角色)")
    @GetMapping("/organize/{flowInstId}/{roleCode}/units")
    @WrapUpResponseBody
    public List<FlowOrganize> viewFlowOrganizeByRole(
            @PathVariable String flowInstId,
            @PathVariable String roleCode,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowOrganizeService.viewFlowOrganizeList(flowInstId, roleCode);
    }

}
