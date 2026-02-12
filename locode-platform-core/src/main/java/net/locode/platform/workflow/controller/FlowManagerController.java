package net.locode.platform.workflow.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dto.UserTask;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.FlowDefine;
import net.locode.platform.workflow.service.FlowEngine;
import net.locode.platform.workflow.service.FlowInstManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 流程管理接口，包括：状态管理（暂停、恢复），计时管理，流程状态查看，流程任务调试
 */
@Tag(name = "流程管理接口", description = "流程实例管理与状态维护")
@Controller
@RequestMapping("/flow/manager")
public class FlowManagerController extends BaseController {

    @Autowired
    private FlowInstManager flowInstManager;

    @Autowired
    private FlowEngine flowEngine;

    @Autowired
    private FlowDefine flowDefine;

    @Autowired
    private ApplicationManager applicationManager;

    private ApplicationInfo assertApplicationTenant(String applicationId, HttpServletRequest request) {
        if (StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "缺少 applicationId");
        }
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "应用不存在");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertTenantUser(applicationInfo.getTopUnit(), currentUser.getUserCode());
        return applicationInfo;
    }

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

    private FlowInfo assertFlow(String flowCode, HttpServletRequest request) {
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

    @Operation(summary = "流程实例检索查询")
    @GetMapping
    @WrapUpResponseBody
    public PageQueryResult<Object> listFlowInstances(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = assertApplicationTenant(applicationId, request);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.putIfAbsent("topUnit", applicationInfo.getTopUnit());
        JSONArray listObjects = flowInstManager.listFlowInstance(searchColumn, pageDesc);
        return PageQueryResult.createJSONArrayResult(listObjects, pageDesc);
    }

    @Operation(summary = "获取流程实例详情")
    @GetMapping("/instance/{flowInstId}")
    @WrapUpResponseBody
    public Map<String, Object> getFlowInstance(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowInstance flowInst = assertFlowInstanceTenant(flowInstId, request);
        Map<String, Object> result = new HashMap<>();
        result.put("flowInst", flowInst);
        result.put("viewFlowInst", flowInstManager.viewFlowInstance(flowInstId));
        result.put("stageList", flowInstManager.listStageInstByFlowInstId(flowInstId));
        return result;
    }

    @Operation(summary = "查看流程实例节点图")
    @GetMapping("/instance/{flowInstId}/nodes")
    @WrapUpResponseBody
    public String viewFlowNodeInstance(@PathVariable String flowInstId, HttpServletRequest request) {
        assertFlowInstanceTenant(flowInstId, request);
        return flowInstManager.viewFlowNodeInstance(flowInstId);
    }

    @Operation(summary = "获取流程实例节点列表")
    @GetMapping("/instance/{flowInstId}/nodeList")
    @WrapUpResponseBody
    public List<NodeInstance> listFlowInstNodes(@PathVariable String flowInstId, HttpServletRequest request) {
        assertFlowInstanceTenant(flowInstId, request);
        return flowInstManager.listFlowInstNodes(flowInstId);
    }

    @Operation(summary = "获取流程实例活动节点列表")
    @GetMapping("/instance/{flowInstId}/activeNodes")
    @WrapUpResponseBody
    public List<NodeInstance> listFlowActiveNodes(@PathVariable String flowInstId, HttpServletRequest request) {
        assertFlowInstanceTenant(flowInstId, request);
        return flowInstManager.listFlowActiveNodes(flowInstId);
    }

    @Operation(summary = "获取流程阶段实例列表")
    @GetMapping("/instance/{flowInstId}/stages")
    @WrapUpResponseBody
    public List<FlowStage> listStageInstByFlowInstId(@PathVariable String flowInstId, HttpServletRequest request) {
        assertFlowInstanceTenant(flowInstId, request);
        return flowInstManager.listStageInstByFlowInstId(flowInstId);
    }

    @Operation(summary = "更新流程实例业务信息")
    @PostMapping("/instance")
    @WrapUpResponseBody
    public ResponseData updateFlowInst(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String flowInstId = jsonObject.getString("flowInstId");
        String flowOptName = jsonObject.getString("flowOptName");
        String flowOptTag = jsonObject.getString("flowOptTag");
        String userCode = jsonObject.getString("userCode");
        String unitCode = jsonObject.getString("unitCode");
        assertFlowInstance(flowInstId, request);
        flowInstManager.updateFlowInstModuleInfoAndUser(flowInstId, flowOptName, flowOptTag, userCode, unitCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "更新流程所属机构")
    @PutMapping("/instance/{flowInstId}/unit/{unitCode}")
    @WrapUpResponseBody
    public ResponseData updateFlowInstUnit(
            @PathVariable String flowInstId,
            @PathVariable String unitCode,
            HttpServletRequest request) {
        FlowInstance flowInst = assertFlowInstance(flowInstId, request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstManager.updateFlowInstUnit(flowInstId, unitCode, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "暂停流程实例")
    @PostMapping("/instance/{flowInstId}/suspend")
    @WrapUpResponseBody
    public ResponseData suspendInstance(@PathVariable String flowInstId, String stopDesc, HttpServletRequest request) {
        assertFlowInstance(flowInstId, request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstManager.suspendInstance(flowInstId, currentUser, stopDesc);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "激活流程实例")
    @PostMapping("/instance/{flowInstId}/activate")
    @WrapUpResponseBody
    public ResponseData activateInstance(@PathVariable String flowInstId, String stopDesc, HttpServletRequest request) {
        assertFlowInstance(flowInstId, request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstManager.activateInstance(flowInstId, currentUser, stopDesc);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "终止流程实例")
    @PostMapping("/instance/{flowInstId}/stop")
    @WrapUpResponseBody
    public ResponseData stopInstance(@PathVariable String flowInstId, String desc, HttpServletRequest request) {
        assertFlowInstance(flowInstId, request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstManager.stopInstance(flowInstId, currentUser, desc);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "强制修改流程状态")
    @PostMapping("/instance/state")
    @WrapUpResponseBody
    public ResponseData updateFlowState(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        String flowInstId = jsonObject.getString("flowInstId");
        JSONArray flowInstIds = jsonObject.getJSONArray("flowInstIds");
        String instState = jsonObject.getString("instState");
        String desc = jsonObject.getString("desc");
        if (StringUtils.isNotBlank(flowInstId)) {
            FlowInstance flowInst = assertFlowInstance(flowInstId, request);
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            flowInstManager.updateFlowState(flowInstId, currentUser, instState, desc);
            return ResponseData.makeResponseData(flowInst.getFlowInstId());
        }
        if (flowInstIds != null && !flowInstIds.isEmpty()) {
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            for (int i = 0; i < flowInstIds.size(); i++) {
                String instId = flowInstIds.getString(i);
                assertFlowInstance(instId, request);
                flowInstManager.updateFlowState(instId, currentUser, instState, desc);
            }
            return ResponseData.makeResponseData(flowInstIds);
        }
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "缺少流程实例ID");
    }

    @Operation(summary = "暂停节点")
    @PostMapping("/node/{nodeInstId}/suspend")
    @WrapUpResponseBody
    public ResponseData suspendNodeInstance(@PathVariable String nodeInstId, HttpServletRequest request) {
        assertFlowInstanceByNode(nodeInstId, request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstManager.suspendNodeInstance(nodeInstId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "激活节点")
    @PostMapping("/node/{nodeInstId}/activate")
    @WrapUpResponseBody
    public ResponseData activateNodeInstance(@PathVariable String nodeInstId, HttpServletRequest request) {
        assertFlowInstanceByNode(nodeInstId, request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstManager.activizeNodeInstance(nodeInstId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "修改节点状态")
    @PutMapping("/node/{nodeInstId}/state/{newState}")
    @WrapUpResponseBody
    public ResponseData updateNodeState(
            @PathVariable String nodeInstId,
            @PathVariable String newState,
            HttpServletRequest request) {
        assertFlowInstanceByNode(nodeInstId, request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstManager.updateNodeState(nodeInstId, newState, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "强制提交节点")
    @PostMapping("/node/{nodeInstId}/forceCommit")
    @WrapUpResponseBody
    public ResponseData forceCommit(@PathVariable String nodeInstId, HttpServletRequest request) {
        assertFlowInstanceByNode(nodeInstId, request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowEngine.forceCommit(nodeInstId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "流程重启")
    @PostMapping("/instance/{flowInstId}/restart")
    @WrapUpResponseBody
    public ResponseData reStartFlow(
            @PathVariable String flowInstId,
            @RequestParam(required = false, defaultValue = "true") Boolean force,
            HttpServletRequest request) {
        FlowInstance flowInst = assertFlowInstance(flowInstId, request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowEngine.reStartFlow(flowInstId, currentUser, force);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "分配节点任务")
    @PostMapping("/node/{nodeInstId}/assign")
    @WrapUpResponseBody
    public ResponseData assignNodeTask(
            @PathVariable String nodeInstId,
            @RequestBody UserTask userTask,
            HttpServletRequest request) {
        assertFlowInstanceByNode(nodeInstId, request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstManager.assignNodeTask(nodeInstId, userTask.getUserCode(), currentUser, userTask.getAuthDesc());
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "节点操作日志")
    @GetMapping("/nodeLogs/{flowInstId}/{nodeInstId}")
    @WrapUpResponseBody
    public List<? extends OperationLog> listNodeLogs(
            @PathVariable String flowInstId,
            @PathVariable String nodeInstId,
            HttpServletRequest request) {
        assertFlowInstanceTenant(flowInstId, request);
        return flowInstManager.listNodeActionLogs(flowInstId, nodeInstId);
    }

    @Operation(summary = "流程操作日志")
    @GetMapping("/flowLogs/{flowInstId}")
    @WrapUpResponseBody
    public List<? extends OperationLog> listFlowLogs(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowInstance flowInst = assertFlowInstanceTenant(flowInstId, request);
        return flowInstManager.listFlowActionLogs(flowInstId, flowInst.getTopUnit());
    }

    @Operation(summary = "用户操作日志")
    @GetMapping("/userLogs/{userCode}")
    @WrapUpResponseBody
    public List<? extends OperationLog> listUserLogs(
            @PathVariable String userCode,
            String lastTime,
            PageDesc pageDesc,
            @RequestParam String applicationId,
            HttpServletRequest request) {
        assertApplicationTenant(applicationId, request);
        return flowInstManager.listUserActionLogs(userCode,
            DatetimeOpt.castObjectToDate(lastTime), pageDesc);
    }

    @Operation(summary = "流程预警日志")
    @GetMapping("/warnings/{flowInstId}")
    @WrapUpResponseBody
    public List<FlowWarning> listFlowWarningLogs(@PathVariable String flowInstId, HttpServletRequest request) {
        assertFlowInstanceTenant(flowInstId, request);
        return flowEngine.listFlowWarningByInst(flowInstId, PageDesc.createNotPaging());
    }

    @Operation(summary = "获取流程实例详细信息")
    @GetMapping("/instances/detailed")
    @WrapUpResponseBody
    public PageQueryResult<Object> listFlowInstDetailed(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = assertApplicationTenant(applicationId, request);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.putIfAbsent("topUnit", applicationInfo.getTopUnit());
        JSONArray listObjects = flowInstManager.listFlowInstDetailed(searchColumn, pageDesc);
        return PageQueryResult.createJSONArrayResult(listObjects, pageDesc);
    }

    @Operation(summary = "获取节点实例列表")
    @GetMapping("/nodeInstances")
    @WrapUpResponseBody
    public PageQueryResult<NodeInstance> listNodeInstance(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = assertApplicationTenant(applicationId, request);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.putIfAbsent("topUnit", applicationInfo.getTopUnit());
        List<NodeInstance> nodeInstances = flowInstManager.listNodeInstance(searchColumn, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), nodeInstances, pageDesc);
    }

    @Operation(summary = "删除流程实例")
    @DeleteMapping("/instance/{flowInstId}")
    @WrapUpResponseBody
    public ResponseData deleteFlowInstById(@PathVariable String flowInstId, HttpServletRequest request) {
        assertFlowInstance(flowInstId, request);
        String userCode = SessionDataUtils.assertGetSessionUserCode(request);
        boolean deleted = flowInstManager.deleteFlowInstById(flowInstId, userCode);
        return ResponseData.makeResponseData(deleted);
    }

    @Operation(summary = "批量删除流程实例")
    @DeleteMapping("/instances")
    @WrapUpResponseBody
    public ResponseData batchDeleteFlowInst(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        JSONArray ids = jsonObject.getJSONArray("flowInstIds");
        if (ids == null || ids.isEmpty()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "缺少 flowInstIds");
        }
        for (int i = 0; i < ids.size(); i++) {
            assertFlowInstance(ids.getString(i), request);
        }
        flowInstManager.deleteFlowInstByIds(ids.toJavaList(String.class));
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "暂停流程计时")
    @PostMapping("/instance/{flowInstId}/timer/suspend")
    @WrapUpResponseBody
    public ResponseData suspendFlowInstTimer(@PathVariable String flowInstId, HttpServletRequest request) {
        assertFlowInstance(flowInstId, request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstManager.suspendFlowInstTimer(flowInstId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "唤醒流程计时")
    @PostMapping("/instance/{flowInstId}/timer/activate")
    @WrapUpResponseBody
    public ResponseData activizeFlowInstTimer(@PathVariable String flowInstId, HttpServletRequest request) {
        assertFlowInstance(flowInstId, request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstManager.activizeFlowInstTimer(flowInstId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "暂停节点计时")
    @PostMapping("/node/{nodeInstId}/timer/suspend")
    @WrapUpResponseBody
    public ResponseData suspendNodeInstTimer(@PathVariable String nodeInstId, HttpServletRequest request) {
        assertFlowInstanceByNode(nodeInstId, request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstManager.suspendNodeInstTimer(nodeInstId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "唤醒节点计时")
    @PostMapping("/node/{nodeInstId}/timer/activate")
    @WrapUpResponseBody
    public ResponseData activizeNodeInstTimer(@PathVariable String nodeInstId, HttpServletRequest request) {
        assertFlowInstanceByNode(nodeInstId, request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstManager.activizeNodeInstTimer(nodeInstId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "迁移流程版本")
    @PutMapping("/upgrade/{flowCode}")
    @WrapUpResponseBody
    public ResponseData upgradeFlowVersion(
            @PathVariable String flowCode,
            @RequestBody JSONObject versionDesc,
            HttpServletRequest request) {
        FlowInfo flowInfo = assertFlow(flowCode, request);
        int newVersion = versionDesc == null ? 0 : versionDesc.getIntValue("newVersion");
        int oldVersion = versionDesc == null ? 0 : versionDesc.getIntValue("oldVersion");
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstManager.upgradeFlowVersion(flowCode, newVersion, oldVersion,
            flowInfo.getTopUnit(), currentUser);
        return ResponseData.makeSuccessResponse();
    }
}
