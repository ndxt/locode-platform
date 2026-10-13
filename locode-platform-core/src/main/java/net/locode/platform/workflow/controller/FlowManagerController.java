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
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.commons.WorkflowExecutionContext;
import net.locode.platform.workflow.dto.FlowStateUpdateCommand;
import net.locode.platform.workflow.dto.FlowVersionUpgradeCommand;
import net.locode.platform.workflow.dto.UserTask;
import net.locode.platform.workflow.po.*;
import net.locode.platform.workflow.service.*;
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
    private FlowQueryService flowQueryService;

    @Autowired
    private FlowDiagramProjectionService flowDiagramProjectionService;

    @Autowired
    private FlowTimerControlService flowTimerControlService;

    @Autowired
    private FlowRuntimeQueryService flowRuntimeQueryService;

    @Autowired
    private FlowInstanceLifecycleService flowInstanceLifecycleService;

    @Autowired
    private FlowNodeMaintenanceService flowNodeMaintenanceService;

    @Autowired
    private FlowVersionMigrationService flowVersionMigrationService;

    @Autowired
    private FlowLogQueryService flowLogQueryService;

    @Autowired
    private FlowNodeDispatchService flowNodeDispatchService;

    @Autowired
    private FlowDefine flowDefine;

    @Autowired
    private ApplicationManager applicationManager;

    @Operation(summary = "流程实例检索查询")
    @GetMapping
    @WrapUpResponseBody
    public PageQueryResult<Object> listFlowInstances(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, false);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        WorkflowQueryCondition condition = WorkflowQueryCondition.fromMap(searchColumn);
        condition.applyTrustTenant(applicationInfo.getTopUnit(), applicationInfo.getApplicationId());
        JSONArray listObjects = flowQueryService.listFlowInstance(condition, pageDesc);
        return PageQueryResult.createJSONArrayResult(listObjects, pageDesc);
    }

    @Operation(summary = "获取流程实例详情")
    @GetMapping("/instance/{flowInstId}")
    @WrapUpResponseBody
    public Map<String, Object> getFlowInstance(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowInstance flowInst = FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        Map<String, Object> result = new HashMap<>();
        result.put("flowInst", flowInst);
        result.put("viewFlowInst", flowDiagramProjectionService.viewFlowInstance(flowInstId));
        result.put("stageList", flowRuntimeQueryService.listStageInstByFlowInstId(flowInstId));
        return result;
    }

    @Operation(summary = "获取流程实例节点列表")
    @GetMapping("/instance/{flowInstId}/nodeList")
    @WrapUpResponseBody
    public JSONArray listFlowInstNodes(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowInstance flowInst = FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return DictionaryMapUtils.objectsToJSONArray(flowInst.getTopUnit(),
            flowRuntimeQueryService.listFlowInstNodes(flowInstId));
    }

    @Operation(summary = "获取流程实例活动节点列表")
    @GetMapping("/instance/{flowInstId}/activeNodes")
    @WrapUpResponseBody
    public List<NodeInstance> listFlowActiveNodes(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowRuntimeQueryService.listFlowActiveNodes(flowInstId);
    }

    @Operation(summary = "获取流程阶段实例列表")
    @GetMapping("/instance/{flowInstId}/stages")
    @WrapUpResponseBody
    public List<FlowStage> listStageInstByFlowInstId(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowRuntimeQueryService.listStageInstByFlowInstId(flowInstId);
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
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "update", "更新流程实例业务信息：" + flowInstId);
        flowInstanceLifecycleService.updateFlowInstModuleInfoAndUser(flowInstId, flowOptName, flowOptTag, userCode, unitCode);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "更新流程所属机构")
    @PutMapping("/instance/{flowInstId}/unit/{unitCode}")
    @WrapUpResponseBody
    public ResponseData updateFlowInstUnit(
            @PathVariable String flowInstId,
            @PathVariable String unitCode,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "update", "更新流程所属机构：" + flowInstId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstanceLifecycleService.updateFlowInstUnit(flowInstId, unitCode, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "暂停流程实例")
    @PostMapping("/instance/{flowInstId}/suspend")
    @WrapUpResponseBody
    public ResponseData suspendInstance(@PathVariable String flowInstId, String stopDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "changeState", "暂停流程实例：" + flowInstId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstanceLifecycleService.suspendInstance(flowInstId, currentUser, stopDesc);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "激活流程实例")
    @PostMapping("/instance/{flowInstId}/activate")
    @WrapUpResponseBody
    public ResponseData activateInstance(@PathVariable String flowInstId, String stopDesc, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "changeState", "激活流程实例：" + flowInstId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstanceLifecycleService.activateInstance(flowInstId, currentUser, stopDesc);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "终止流程实例")
    @PostMapping("/instance/{flowInstId}/stop")
    @WrapUpResponseBody
    public ResponseData stopInstance(@PathVariable String flowInstId, String desc, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "changeState", "终止流程实例：" + flowInstId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstanceLifecycleService.stopInstance(flowInstId, currentUser, desc);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "强制修改流程状态")
    @PostMapping("/instance/state")
    @WrapUpResponseBody
    public ResponseData updateFlowState(@RequestBody FlowStateUpdateCommand command, HttpServletRequest request) {
        String flowInstId = command.getFlowInstId();
        List<String> flowInstIds = command.getFlowInstIds();
        String instState = command.getInstState();
        String desc = command.getDesc();
        if (StringUtils.isNotBlank(flowInstId)) {
            FlowInstance flowInst = FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
                "workflow", "changeState", "强制修改流程状态：" + flowInstId);
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            flowInstanceLifecycleService.updateFlowState(flowInstId, currentUser, instState, desc);
            return ResponseData.makeResponseData(flowInst.getFlowInstId());
        }
        if (flowInstIds != null && !flowInstIds.isEmpty()) {
            UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            for (String instId : flowInstIds) {
                FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, instId, request, true,
                    "workflow", "changeState", "强制修改流程状态：" + instId);
                flowInstanceLifecycleService.updateFlowState(instId, currentUser, instState, desc);
            }
            return ResponseData.makeResponseData(flowInstIds);
        }
        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
            I18nSupport.getMessage("workflow.611.flow_inst_id_required"));
    }

    @Operation(summary = "暂停节点")
    @PostMapping("/node/{nodeInstId}/suspend")
    @WrapUpResponseBody
    public ResponseData suspendNodeInstance(@PathVariable String nodeInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, true,
            "workflow", "changeState", "暂停节点：" + nodeInstId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
            flowInstanceLifecycleService.suspendNodeInstance(nodeInstId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "激活节点")
    @PostMapping("/node/{nodeInstId}/activate")
    @WrapUpResponseBody
    public ResponseData activateNodeInstance(@PathVariable String nodeInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, true,
            "workflow", "changeState", "激活节点：" + nodeInstId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstanceLifecycleService.activizeNodeInstance(nodeInstId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "修改节点状态")
    @PutMapping("/node/{nodeInstId}/state/{newState}")
    @WrapUpResponseBody
    public ResponseData updateNodeState(
            @PathVariable String nodeInstId,
            @PathVariable String newState,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, true,
            "workflow", "changeState", "修改节点状态：" + nodeInstId + " → " + newState);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowInstanceLifecycleService.updateNodeState(nodeInstId, newState, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "强制提交节点")
    @PostMapping("/node/{nodeInstId}/forceCommit")
    @WrapUpResponseBody
    public ResponseData forceCommit(@PathVariable String nodeInstId, HttpServletRequest request) {
        FlowInstance flowInst = FlowOptAuthUtil.assertAndLogFlowInstanceByNode(
            flowRuntimeQueryService, nodeInstId, request, true,
            "workflow", "forceCommit", "强制提交节点：" + nodeInstId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowNodeDispatchService.forceCommit(nodeInstId, WorkflowExecutionContext.builder()
            .topUnit(flowInst.getTopUnit())
            .applicationId(flowInst.getApplicationId())
            .moduleId(flowInst.getModuleId())
            .operator(currentUser)
            .locale(WebOptUtils.getCurrentLocale(request))
            .loginInfo(SessionDataUtils.getSessionLoginInfo(request))
            .requestIp(WebOptUtils.getRequestAddr(request))
            .build());
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "流程重启")
    @PostMapping("/instance/{flowInstId}/restart")
    @WrapUpResponseBody
    public ResponseData reStartFlow(
            @PathVariable String flowInstId,
            @RequestParam(required = false, defaultValue = "true") Boolean force,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "restart", "流程重启：" + flowInstId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowNodeDispatchService.reStartFlow(flowInstId, currentUser, force);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "分配节点任务")
    @PostMapping("/node/{nodeInstId}/assign")
    @WrapUpResponseBody
    public ResponseData assignNodeTask(
            @PathVariable String nodeInstId,
            @RequestBody UserTask userTask,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, true,
            "workflow", "update", "分配节点任务：" + nodeInstId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowNodeMaintenanceService.assignNodeTask(nodeInstId, userTask.getUserCode(), currentUser, userTask.getAuthDesc());
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "催办节点待办（A5-2：发 NotificationCenter 提醒并记操作日志，approve.urge.dailyLimit 可按日限次）")
    @PostMapping("/node/{nodeInstId}/urge")
    @WrapUpResponseBody
    public ResponseData urgeNodeTask(@PathVariable String nodeInstId, HttpServletRequest request) {
        // 催办是办理语义（发起人/相关人可催），应用成员级权限即可
        FlowOptAuthUtil.assertAndLogFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, false,
            "workflow", "urge", "催办节点待办：" + nodeInstId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowNodeMaintenanceService.urgeNodeTask(nodeInstId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "节点操作日志", description = "按时间倒序返回最近200条；更多记录通过系统日志分页接口查询")
    @GetMapping("/nodeLogs/{flowInstId}/{nodeInstId}")
    @WrapUpResponseBody
    public List<? extends OperationLog> listNodeLogs(
            @PathVariable String flowInstId,
            @PathVariable String nodeInstId,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowLogQueryService.listNodeActionLogs(flowInstId, nodeInstId);
    }

    @Operation(summary = "流程操作日志", description = "按时间倒序返回最近200条；更多记录通过系统日志分页接口查询")
    @GetMapping("/flowLogs/{flowInstId}")
    @WrapUpResponseBody
    public List<? extends OperationLog> listFlowLogs(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowInstance flowInst = FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowLogQueryService.listFlowActionLogs(flowInstId, flowInst.getTopUnit());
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
        FlowOptAuthUtil.assertApplication(applicationManager, applicationId, request, false);
        return flowLogQueryService.listUserActionLogs(userCode,
            DatetimeOpt.castObjectToDate(lastTime), pageDesc);
    }

    @Operation(summary = "流程预警日志")
    @GetMapping("/warnings/{flowInstId}")
    @WrapUpResponseBody
    public List<FlowWarning> listFlowWarningLogs(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstance(flowRuntimeQueryService, flowInstId, request, false);
        return flowRuntimeQueryService.listFlowWarningByInst(flowInstId, PageDesc.createNotPaging());
    }

    /**
     * 超时死信清单（R-C）：超时动作重试超限（warningType='D'）的记录，按租户分页。
     */
    @Operation(summary = "超时死信清单")
    @GetMapping("/deadLetters")
    @WrapUpResponseBody
    public PageQueryResult<FlowWarning> listDeadLetterWarnings(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, true);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(),
            flowRuntimeQueryService.listDeadLetterWarnings(applicationInfo.getTopUnit(), pageDesc), pageDesc);
    }

    /**
     * 死信人工重触发（R-C）：把节点计时状态置回 T（重新计时/重扫），旧 'R' 记录保留为轨迹；
     * 接受重试计数从历史 'R' 记录累加（宁可保守少重试）。
     */
    @Operation(summary = "重触发超时死信节点")
    @PostMapping("/node/{nodeInstId}/resetTimer")
    @WrapUpResponseBody
    public ResponseData resetNodeTimer(@PathVariable String nodeInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, true);
        flowNodeMaintenanceService.resetNodeTimerStatus(nodeInstId,
            SessionDataUtils.assertGetSessionUser(request));
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "获取流程实例详细信息")
    @GetMapping("/instances/detailed")
    @WrapUpResponseBody
    public PageQueryResult<Object> listFlowInstDetailed(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, false);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.put("topUnit", applicationInfo.getTopUnit());
        JSONArray listObjects = flowQueryService.listFlowInstDetailed(searchColumn, pageDesc);
        return PageQueryResult.createJSONArrayResult(listObjects, pageDesc);
    }

    @Operation(summary = "获取节点实例列表")
    @GetMapping("/nodeInstances")
    @WrapUpResponseBody
    public PageQueryResult<NodeInstance> listNodeInstance(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, false);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.put("topUnit", applicationInfo.getTopUnit());
        List<NodeInstance> nodeInstances = flowQueryService.listNodeInstance(searchColumn, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), nodeInstances, pageDesc);
    }

    @Operation(summary = "删除流程实例")
    @DeleteMapping("/instance/{flowInstId}")
    @WrapUpResponseBody
    public ResponseData deleteFlowInstById(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "delete", "删除流程实例：" + flowInstId);
        String userCode = SessionDataUtils.assertGetSessionUserCode(request);
        boolean deleted = flowInstanceLifecycleService.deleteFlowInstById(flowInstId, userCode);
        return ResponseData.makeResponseData(deleted);
    }

    @Operation(summary = "批量删除流程实例")
    @DeleteMapping("/instances")
    @WrapUpResponseBody
    public ResponseData batchDeleteFlowInst(@RequestBody JSONArray flowInstIds, HttpServletRequest request) {
        if (flowInstIds == null || flowInstIds.isEmpty()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("workflow.611.flow_inst_ids_required"));
        }
        for (int i = 0; i < flowInstIds.size(); i++) {
                FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstIds.getString(i), request, true,
                "workflow", "delete", "批量删除流程实例：" + flowInstIds.getString(i));
        }
        flowInstanceLifecycleService.deleteFlowInstByIds(flowInstIds.toJavaList(String.class));
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "暂停流程计时")
    @PostMapping("/instance/{flowInstId}/timer/suspend")
    @WrapUpResponseBody
    public ResponseData suspendFlowInstTimer(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "changeState", "暂停流程计时：" + flowInstId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowTimerControlService.suspendFlowInstTimer(flowInstId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "唤醒流程计时")
    @PostMapping("/instance/{flowInstId}/timer/activate")
    @WrapUpResponseBody
    public ResponseData activizeFlowInstTimer(@PathVariable String flowInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstance(flowRuntimeQueryService, flowInstId, request, true,
            "workflow", "changeState", "唤醒流程计时：" + flowInstId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowTimerControlService.activizeFlowInstTimer(flowInstId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "暂停节点计时")
    @PostMapping("/node/{nodeInstId}/timer/suspend")
    @WrapUpResponseBody
    public ResponseData suspendNodeInstTimer(@PathVariable String nodeInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, true,
            "workflow", "changeState", "暂停节点计时：" + nodeInstId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowTimerControlService.suspendNodeInstTimer(nodeInstId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "唤醒节点计时")
    @PostMapping("/node/{nodeInstId}/timer/activate")
    @WrapUpResponseBody
    public ResponseData activizeNodeInstTimer(@PathVariable String nodeInstId, HttpServletRequest request) {
        FlowOptAuthUtil.assertAndLogFlowInstanceByNode(flowRuntimeQueryService, nodeInstId, request, true,
            "workflow", "changeState", "唤醒节点计时：" + nodeInstId);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowTimerControlService.activizeNodeInstTimer(nodeInstId, currentUser);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "迁移流程版本")
    @PutMapping("/upgrade/{flowCode}")
    @WrapUpResponseBody
    public ResponseData upgradeFlowVersion(
            @PathVariable String flowCode,
            @RequestBody FlowVersionUpgradeCommand versionDesc,
            HttpServletRequest request) {
        FlowInfo flowInfo = FlowOptAuthUtil.assertFlow(flowDefine, flowCode, request, true, "流程定义不存在");
        OperationLogCenter.log(OperationLog.create()
            .module("workflow").method("update")
            .user(SessionDataUtils.getSessionUserCode(request))
            .topUnit(flowInfo.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("迁移流程版本：" + flowCode));
        int newVersion = versionDesc == null || versionDesc.getNewVersion() == null ? 0 : versionDesc.getNewVersion();
        int oldVersion = versionDesc == null || versionDesc.getOldVersion() == null ? 0 : versionDesc.getOldVersion();
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        flowVersionMigrationService.upgradeFlowVersion(flowCode, newVersion, oldVersion,
            flowInfo.getTopUnit(), currentUser);
        return ResponseData.makeSuccessResponse();
    }
}
