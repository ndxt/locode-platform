package net.locode.platform.workflow.controller;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.CreateFlowOptions;
import net.locode.platform.workflow.commons.SubmitOptOptions;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowDefine;
import net.locode.platform.workflow.service.FlowEngine;
import net.locode.platform.workflow.service.FlowInstManager;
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
    private FlowEngine flowEngine;

    @Autowired
    private FlowInstManager flowInstManager;

    @Autowired
    private FlowDefine flowDefine;

    private FlowInstance assertFlowInstance(String flowInstId, HttpServletRequest request) {
        FlowInstance flowInst = flowEngine.getFlowInstById(flowInstId);
        if (flowInst == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "流程实例不存在");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertAdminOrDeveloper(flowInst.getTopUnit(), flowInst.getApplicationId(), currentUser.getUserCode());
        return flowInst;
    }

    private FlowInstance assertFlowInstanceTenant(String flowInstId, HttpServletRequest request) {
        FlowInstance flowInst = flowEngine.getFlowInstById(flowInstId);
        if (flowInst == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "流程实例不存在");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertTenantUser(flowInst.getTopUnit(), currentUser.getUserCode());
        return flowInst;
    }

    private FlowInstance assertFlowInstanceByNode(String nodeInstId, HttpServletRequest request) {
        NodeInstance nodeInst = flowEngine.getNodeInstById(nodeInstId);
        if (nodeInst == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "节点实例不存在");
        }
        return assertFlowInstance(nodeInst.getFlowInstId(), request);
    }

    private FlowInstance assertFlowInstanceByNodeTenant(String nodeInstId, HttpServletRequest request) {
        NodeInstance nodeInst = flowEngine.getNodeInstById(nodeInstId);
        if (nodeInst == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "节点实例不存在");
        }
        return assertFlowInstanceTenant(nodeInst.getFlowInstId(), request);
    }

    private FlowInfo assertFlowByCode(String flowCode, HttpServletRequest request) {
        FlowInfo flowInfo = flowDefine.getFlowInfo(flowCode, 0);
        if (flowInfo == null) {
            flowInfo = flowDefine.getLastVersionFlowInfo(flowCode);
        }
        if (flowInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "流程定义不存在");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertAdminOrDeveloper(flowInfo.getTopUnit(), flowInfo.getApplicationId(), currentUser.getUserCode());
        return flowInfo;
    }

    @Operation(summary = "创建流程实例")
    @PostMapping("/createInstance")
    @WrapUpResponseBody
    public FlowInstance createFlowInstance(@RequestBody CreateFlowOptions options, HttpServletRequest request) {
        FlowInfo flowInfo = assertFlowByCode(options.getFlowCode(), request);
        options.setClientLocale(WebOptUtils.getCurrentLocale(request));
        options.setSessionUser(SessionDataUtils.getSessionUser(request));
        if (StringUtils.isBlank(options.getTopUnit())) {
            options.setTopUnit(flowInfo.getTopUnit());
        }
        return flowEngine.createInstance(options);
    }

    @Operation(summary = "提交节点")
    @PostMapping("/submitOpt")
    @WrapUpResponseBody
    public List<String> submitOpt(@RequestBody SubmitOptOptions options, HttpServletRequest request) {
        if (StringUtils.isBlank(options.getNodeInstId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "缺少节点实例ID");
        }
        FlowInstance flowInst = assertFlowInstanceByNode(options.getNodeInstId(), request);
        options.setClientLocale(WebOptUtils.getCurrentLocale(request));
        options.setSessionUser(SessionDataUtils.getSessionUser(request));
        if (StringUtils.isBlank(options.getTopUnit())) {
            options.setTopUnit(flowInst.getTopUnit());
        }
        return flowEngine.submitOpt(options);
    }

    @Operation(summary = "预判下一步节点")
    @PostMapping("/viewNextNode")
    @WrapUpResponseBody
    public Set<NodeInfo> viewNextNode(@RequestBody SubmitOptOptions options, HttpServletRequest request) {
        if (StringUtils.isBlank(options.getNodeInstId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "缺少节点实例ID");
        }
        assertFlowInstanceByNodeTenant(options.getNodeInstId(), request);
        options.setClientLocale(WebOptUtils.getCurrentLocale(request));
        options.setSessionUser(SessionDataUtils.getSessionUser(request));
        return flowEngine.viewNextNode(options);
    }

    @Operation(summary = "查看下一节点可操作人员")
    @PostMapping("/viewNextNodeOperator")
    @WrapUpResponseBody
    public Set<String> viewNextNodeOperator(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String nextNodeId = jsonObject.getString("nextNodeId");
        SubmitOptOptions options = JSON.parseObject(jsonObject.getString("options"), SubmitOptOptions.class);
        if (options == null || StringUtils.isBlank(options.getNodeInstId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "缺少节点实例ID");
        }
        assertFlowInstanceByNodeTenant(options.getNodeInstId(), request);
        options.setClientLocale(WebOptUtils.getCurrentLocale(request));
        options.setSessionUser(SessionDataUtils.getSessionUser(request));
        return flowEngine.viewNextNodeOperator(nextNodeId, options);
    }

    @Operation(summary = "回退节点")
    @PostMapping("/rollBackNode")
    @WrapUpResponseBody
    public String rollBackNode(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String nodeInstId = jsonObject.getString("nodeInstId");
        assertFlowInstanceByNode(nodeInstId, request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        return flowEngine.rollBackNode(nodeInstId, currentUser);
    }

    @Operation(summary = "检查节点能否撤回")
    @GetMapping("/nodeCanBeReclaim/{nodeInstId}")
    @WrapUpResponseBody
    public boolean nodeCanBeReclaim(@PathVariable String nodeInstId, HttpServletRequest request) {
        assertFlowInstanceByNodeTenant(nodeInstId, request);
        return flowEngine.nodeCanBeReclaim(nodeInstId);
    }

    @Operation(summary = "撤回节点")
    @PostMapping("/reclaimNode/{nodeInstId}")
    @WrapUpResponseBody
    public NodeInstance reclaimNode(@PathVariable String nodeInstId, HttpServletRequest request) {
        assertFlowInstanceByNode(nodeInstId, request);
        String userCode = SessionDataUtils.assertGetSessionUserCode(request);
        return flowEngine.reclaimNode(nodeInstId, userCode);
    }

    @Operation(summary = "获取流程中可以创建的节点")
    @GetMapping("/nodeForCreate/{flowInstId}")
    @WrapUpResponseBody
    public Map<String, String> listFlowNodeForCreate(@PathVariable String flowInstId, HttpServletRequest request) {
        assertFlowInstanceTenant(flowInstId, request);
        return flowEngine.listFlowNodeForCreate(flowInstId);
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
        assertFlowInstance(flowInstId, request);
        String createUser = SessionDataUtils.assertGetSessionUserCode(request);
        return flowEngine.createIsolatedNodeInst(flowInstId, curNodeInstId, nodeCode, createUser, userCode, unitCode);
    }

    @Operation(summary = "复制多实例节点")
    @PostMapping("/duplicateMultiNode")
    @WrapUpResponseBody
    public NodeInstance duplicateMultiNodeInst(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String flowInstId = jsonObject.getString("flowInstId");
        String nodeCode = jsonObject.getString("nodeCode");
        String userCode = jsonObject.getString("userCode");
        String unitCode = jsonObject.getString("unitCode");
        assertFlowInstance(flowInstId, request);
        String createUser = SessionDataUtils.assertGetSessionUserCode(request);
        return flowEngine.duplicateMultiNodeInst(flowInstId, nodeCode, createUser, userCode, unitCode);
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
        assertFlowInstance(flowInstId, request);
        String createUser = SessionDataUtils.assertGetSessionUserCode(request);
        return flowEngine.createPrepNodeInst(flowInstId, curNodeInstId, nodeCode, createUser, userCode, unitCode);
    }

    @Operation(summary = "更新节点参数")
    @PostMapping("/updateNodeParam")
    @WrapUpResponseBody
    public ResponseData updateNodeInstanceParam(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String nodeInstId = jsonObject.getString("nodeInstId");
        String nodeParam = jsonObject.getString("nodeParam");
        assertFlowInstanceByNode(nodeInstId, request);
        flowEngine.updateNodeInstanceParam(nodeInstId, nodeParam);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "锁定节点任务")
    @PostMapping("/lockTask")
    @WrapUpResponseBody
    public ResponseData lockNodeTask(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String nodeInstId = jsonObject.getString("nodeInstId");
        String userCode = jsonObject.getString("userCode");
        assertFlowInstanceByNode(nodeInstId, request);
        flowEngine.lockNodeTask(nodeInstId, userCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "设置流程父节点")
    @PostMapping("/updateParentNode")
    @WrapUpResponseBody
    public ResponseData updateFlowInstParentNode(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String flowInstId = jsonObject.getString("flowInstId");
        String parentFlowInstId = jsonObject.getString("parentFlowInstId");
        String parentNodeInstId = jsonObject.getString("parentNodeInstId");
        assertFlowInstance(flowInstId, request);
        flowEngine.updateFlowInstParentNode(flowInstId, parentFlowInstId, parentNodeInstId);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "关闭其他分支节点")
    @PostMapping("/disableOtherBranch")
    @WrapUpResponseBody
    public ResponseData disableOtherBranchNodes(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String nodeInstId = jsonObject.getString("nodeInstId");
        String optUserCode = jsonObject.getString("optUserCode");
        assertFlowInstanceByNode(nodeInstId, request);
        flowEngine.disableOtherBranchNodes(nodeInstId, optUserCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "查询指定节点实例列表")
    @GetMapping("/nodeInstances/{flowInstId}/{nodeCode}")
    @WrapUpResponseBody
    public List<NodeInstance> listNodeInstanceByNodeCode(
            @PathVariable String flowInstId,
            @PathVariable String nodeCode,
            HttpServletRequest request) {
        assertFlowInstanceTenant(flowInstId, request);
        return flowEngine.listNodeInstanceByNodeCode(flowInstId, nodeCode);
    }

    @Operation(summary = "获取节点阶段信息")
    @GetMapping("/nodeStage/{nodeInstId}")
    @WrapUpResponseBody
    public FlowStage getFlowStageByNodeInstId(@PathVariable String nodeInstId, HttpServletRequest request) {
        assertFlowInstanceByNodeTenant(nodeInstId, request);
        return flowEngine.getFlowStageByNodeInstId(nodeInstId);
    }

    @Operation(summary = "保存流程变量")
    @PostMapping("/flowVariable")
    @WrapUpResponseBody
    public ResponseData saveFlowVariable(@RequestBody FlowVariable flowVariable, HttpServletRequest request) {
        assertFlowInstance(flowVariable.getFlowInstId(), request);
        Object value = flowVariable.getVarValue();
        if (FlowVariable.FLOW_VARIABLE_TYPE_COLLECTION.equals(flowVariable.getVarType())
            && StringUtils.isNotBlank(flowVariable.getVarValue())) {
            value = JSON.parseArray(flowVariable.getVarValue(), String.class);
        }
        flowInstManager.saveFlowVariable(flowVariable.getFlowInstId(), flowVariable.getVarName(), value);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "保存节点变量")
    @PostMapping("/nodeVariable")
    @WrapUpResponseBody
    public ResponseData saveFlowNodeVariable(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String nodeInstId = jsonObject.getString("nodeInstId");
        String varName = jsonObject.getString("varName");
        Object varValue = jsonObject.get("varValue");
        assertFlowInstanceByNode(nodeInstId, request);
        flowInstManager.saveFlowNodeVariable(nodeInstId, varName, varValue);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除流程变量")
    @DeleteMapping("/flowVariable")
    @WrapUpResponseBody
    public ResponseData deleteFlowVariable(@RequestBody FlowVariable flowVariable, HttpServletRequest request) {
        assertFlowInstance(flowVariable.getFlowInstId(), request);
        flowInstManager.deleteFlowVariable(flowVariable.getFlowInstId(), flowVariable.getRunToken(), flowVariable.getVarName());
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "查询流程变量")
    @GetMapping("/flowVariables/{flowInstId}")
    @WrapUpResponseBody
    public List<FlowVariable> listFlowVariables(@PathVariable String flowInstId, HttpServletRequest request) {
        assertFlowInstanceTenant(flowInstId, request);
        return flowInstManager.listFlowVariables(flowInstId);
    }

    @Operation(summary = "按变量名查询流程变量")
    @GetMapping("/flowVariables/{flowInstId}/{varName}")
    @WrapUpResponseBody
    public List<FlowVariable> viewFlowVariablesByVarname(
            @PathVariable String flowInstId, @PathVariable String varName, HttpServletRequest request) {
        assertFlowInstanceTenant(flowInstId, request);
        return flowInstManager.viewFlowVariablesByVarName(flowInstId, varName);
    }

    @Operation(summary = "查询节点变量")
    @GetMapping("/nodeVariable/{flowInstId}/{runToken}/{varName}")
    @WrapUpResponseBody
    public FlowVariable viewNodeVariable(
            @PathVariable String flowInstId,
            @PathVariable String runToken,
            @PathVariable String varName,
            HttpServletRequest request) {
        assertFlowInstanceTenant(flowInstId, request);
        return flowInstManager.viewNodeVariable(flowInstId, runToken, varName);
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
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "缺少 userCodes");
        }
        List<String> userCodes = userCodeArray.toJavaList(String.class);
        assertFlowInstance(flowInstId, request);
        flowInstManager.assignFlowWorkTeam(flowInstId, roleCode, runToken, userCodes);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "新增单个办件角色成员")
    @PostMapping("/workTeam/single")
    @WrapUpResponseBody
    public ResponseData addFlowWorkTeam(@RequestBody FlowWorkTeam flowWorkTeam, HttpServletRequest request) {
        assertFlowInstance(flowWorkTeam.getFlowInstId(), request);
        flowInstManager.assignFlowWorkTeam(flowWorkTeam.getFlowInstId(), flowWorkTeam.getRoleCode(),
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
        assertFlowInstance(flowInstId, request);
        flowInstManager.deleteFlowWorkTeam(flowInstId, roleCode);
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
        assertFlowInstance(flowInstId, request);
        flowInstManager.deleteFlowWorkTeam(flowInstId, roleCode, userCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "查看办件角色成员")
    @GetMapping("/workTeam/{flowInstId}")
    @WrapUpResponseBody
    public List<FlowWorkTeam> viewFlowWorkTeam(@PathVariable String flowInstId, HttpServletRequest request) {
        assertFlowInstanceTenant(flowInstId, request);
        return flowInstManager.viewFlowWorkTeam(flowInstId);
    }

    @Operation(summary = "查看办件角色成员(按角色)")
    @GetMapping("/workTeam/{flowInstId}/{roleCode}/users")
    @WrapUpResponseBody
    public List<FlowWorkTeam> viewFlowWorkTeamByRole(
            @PathVariable String flowInstId,
            @PathVariable String roleCode,
            HttpServletRequest request) {
        assertFlowInstanceTenant(flowInstId, request);
        return flowInstManager.viewFlowWorkTeam(flowInstId, roleCode);
    }

    @Operation(summary = "新增多个流程机构")
    @PostMapping("/organize")
    @WrapUpResponseBody
    public ResponseData assignFlowOrganize(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String flowInstId = jsonObject.getString("flowInstId");
        String roleCode = jsonObject.getString("roleCode");
        JSONArray unitCodeArray = jsonObject.getJSONArray("unitCodes");
        if (unitCodeArray == null || unitCodeArray.isEmpty()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "缺少 unitCodes");
        }
        List<String> unitCodes = unitCodeArray.toJavaList(String.class);
        assertFlowInstance(flowInstId, request);
        flowInstManager.assignFlowOrganize(flowInstId, roleCode, unitCodes);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "新增单个流程机构")
    @PostMapping("/organize/single")
    @WrapUpResponseBody
    public ResponseData addFlowOrganize(@RequestBody FlowOrganize organize, HttpServletRequest request) {
        assertFlowInstance(organize.getFlowInstId(), request);
        flowInstManager.assignFlowOrganize(organize.getFlowInstId(), organize.getRoleCode(), organize.getUnitCode());
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "删除流程机构")
    @DeleteMapping("/organize/{flowInstId}/{roleCode}")
    @WrapUpResponseBody
    public ResponseData deleteFlowOrganize(
            @PathVariable String flowInstId,
            @PathVariable String roleCode,
            HttpServletRequest request) {
        assertFlowInstance(flowInstId, request);
        flowInstManager.deleteFlowOrganize(flowInstId, roleCode);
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
        assertFlowInstance(flowInstId, request);
        flowInstManager.deleteFlowOrganize(flowInstId, roleCode, unitCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "查看流程机构")
    @GetMapping("/organize/{flowInstId}")
    @WrapUpResponseBody
    public Map<String, List<String>> viewFlowOrganize(@PathVariable String flowInstId, HttpServletRequest request) {
        assertFlowInstanceTenant(flowInstId, request);
        return flowInstManager.viewFlowOrganize(flowInstId);
    }

    @Operation(summary = "查看流程机构(按角色)")
    @GetMapping("/organize/{flowInstId}/{roleCode}/units")
    @WrapUpResponseBody
    public List<FlowOrganize> viewFlowOrganizeByRole(
            @PathVariable String flowInstId,
            @PathVariable String roleCode,
            HttpServletRequest request) {
        assertFlowInstanceTenant(flowInstId, request);
        return flowInstManager.viewFlowOrganizeList(flowInstId, roleCode);
    }

}
