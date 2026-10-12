package net.locode.platform.workflow.controller;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dto.BatchRelegateByModuleCommand;
import net.locode.platform.workflow.dto.TaskTransfer;
import net.locode.platform.workflow.dto.UserTask;
import net.locode.platform.workflow.po.RoleRelegate;
import net.locode.platform.workflow.service.FlowTaskQueryService;
import net.locode.platform.workflow.service.FlowTaskTransferService;
import net.locode.platform.workflow.service.RoleRelegateService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 用户待办查询、任务委托、任务转移
 */
@Tag(name = "流程任务接口", description = "用户待办查询、任务委托、任务转移")
@Controller
@RequestMapping("/flow/task")
public class FlowTaskController extends BaseController {

    @Autowired
    private FlowTaskQueryService flowTaskQueryService;

    @Autowired
    private RoleRelegateService roleRelegateService;

    @Autowired
    private FlowTaskTransferService flowTaskTransferService;

    @Autowired
    private ApplicationManager applicationManager;

    @Operation(summary = "查询节点待办用户")
    @GetMapping("/nodeOperators/{nodeInstId}")
    @WrapUpResponseBody
    public List<UserTask> listNodeOperators(
            @PathVariable String nodeInstId,
            @RequestParam String applicationId,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertApplication(applicationManager, applicationId, request, false);
        return flowTaskQueryService.listNodeOperators(nodeInstId);
    }

    @Operation(summary = "获取流程所有活动节点的任务列表")
    @GetMapping("/flowActiveNodeOperators/{flowInstId}")
    @WrapUpResponseBody
    public List<UserTask> listFlowActiveNodeOperators(
            @PathVariable String flowInstId,
            @RequestParam String applicationId,
            HttpServletRequest request) {
        FlowOptAuthUtil.assertApplication(applicationManager, applicationId, request, false);
        return flowTaskQueryService.listFlowActiveNodeOperators(flowInstId);
    }

    @Operation(summary = "查询用户全部待办")
    @GetMapping("/userTasks")
    @WrapUpResponseBody
    public PageQueryResult<UserTask> listUserAllTask(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, false);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.put("topUnit", applicationInfo.getTopUnit());
        searchColumn.put("applicationId", applicationInfo.getApplicationId());
        searchColumn.put("userCode", SessionDataUtils.assertGetSessionUserCode(request));
        List<UserTask> userTasks = flowTaskQueryService.listUserAllTask(searchColumn, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), userTasks, pageDesc);
    }

    @Operation(summary = "查询用户静态待办")
    @GetMapping("/staticTasks")
    @WrapUpResponseBody
    public PageQueryResult<UserTask> listUserStaticTask(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, false);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.put("topUnit", applicationInfo.getTopUnit());
        List<UserTask> userTasks = flowTaskQueryService.listUserStaticTask(searchColumn, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), userTasks, pageDesc);
    }

    @Operation(summary = "查询用户被授权待办")
    @GetMapping("/grantorTasks")
    @WrapUpResponseBody
    public PageQueryResult<UserTask> listUserGrantorTask(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, false);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.put("topUnit", applicationInfo.getTopUnit());
        List<UserTask> userTasks = flowTaskQueryService.listUserGrantorTask(searchColumn, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), userTasks, pageDesc);
    }

    @Operation(summary = "查询用户动态待办")
    @GetMapping("/dynamicTasks")
    @WrapUpResponseBody
    public PageQueryResult<UserTask> listUserDynamicTask(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, false);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.put("topUnit", applicationInfo.getTopUnit());
        List<UserTask> userTasks = flowTaskQueryService.listUserDynamicTask(searchColumn, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), userTasks, pageDesc);
    }

    @Operation(summary = "查询用户静态待办和授权待办")
    @GetMapping("/staticAndGrantorTasks")
    @WrapUpResponseBody
    public PageQueryResult<UserTask> listUserStaticAndGrantorTask(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, false);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.put("topUnit", applicationInfo.getTopUnit());
        List<UserTask> userTasks = flowTaskQueryService.listUserStaticAndGrantorTask(searchColumn, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), userTasks, pageDesc);
    }

    @Operation(summary = "查询用户已办")
    @GetMapping("/completeTasks")
    @WrapUpResponseBody
    public PageQueryResult<UserTask> listCompleteTasks(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, false);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.put("topUnit", applicationInfo.getTopUnit());
        List<UserTask> userTasks = flowTaskQueryService.listUserCompleteTasks(searchColumn, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), userTasks, pageDesc);
    }

    @Operation(summary = "新增委托")
    @PostMapping("/relegate")
    @WrapUpResponseBody
    public ResponseData saveRelegate(@RequestBody RoleRelegate roleRelegate, HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, roleRelegate.getApplicationId(), request, true);
        roleRelegate.setTopUnit(applicationInfo.getTopUnit());
        roleRelegateService.saveRelegate(roleRelegate);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "修改委托")
    @PutMapping("/relegate")
    @WrapUpResponseBody
    public ResponseData updateRelegate(@RequestBody RoleRelegate roleRelegate, HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, roleRelegate.getApplicationId(), request, true);
        roleRelegate.setTopUnit(applicationInfo.getTopUnit());
        roleRelegateService.updateRelegate(roleRelegate);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "修改委托状态")
    @PutMapping("/relegate/valid")
    @WrapUpResponseBody
    public ResponseData changeRelegateValid(@RequestBody RoleRelegate roleRelegate, HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, roleRelegate.getApplicationId(), request, true);
        roleRelegate.setTopUnit(applicationInfo.getTopUnit());
        roleRelegateService.changeRelegateValid(roleRelegate);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "按模块批量委托")
    @PostMapping("/relegate/batchByModule")
    @WrapUpResponseBody
    public ResponseData batchRelegateByModule(@RequestBody BatchRelegateByModuleCommand command, HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, command.getApplicationId(), request, true);
        command.setTopUnit(applicationInfo.getTopUnit());
        List<String> moduleIds = command.getModuleIds() == null ? List.of() : command.getModuleIds();
        roleRelegateService.batchRelegateByModule(command, command.getRelateType(), moduleIds);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "获取委托人委托列表")
    @GetMapping("/relegate/grantor/{grantor}")
    @WrapUpResponseBody
    public PageQueryResult<Object> listRelegateListByGrantor(
            @PathVariable String grantor,
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, false);
        Map<String, Object> filterMap = collectRequestParameters(request);
        filterMap.put("grantor", grantor);
        filterMap.put("topUnit", applicationInfo.getTopUnit());
        JSONArray relegates = roleRelegateService.listRelegateListByUser(filterMap, pageDesc);
        return PageQueryResult.createJSONArrayResult(relegates, pageDesc);
    }

    @Operation(summary = "获取被委托人委托列表")
    @GetMapping("/relegate/grantee/{grantee}")
    @WrapUpResponseBody
    public PageQueryResult<Object> listRelegateListByGrantee(
            @PathVariable String grantee,
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, false);
        Map<String, Object> filterMap = collectRequestParameters(request);
        filterMap.put("grantee", grantee);
        filterMap.put("topUnit", applicationInfo.getTopUnit());
        JSONArray relegates = roleRelegateService.listRelegateListByUser(filterMap, pageDesc);
        return PageQueryResult.createJSONArrayResult(relegates, pageDesc);
    }

    @Operation(summary = "委托列表查询")
    @GetMapping("/relegates")
    @WrapUpResponseBody
    public PageQueryResult<RoleRelegate> listRoleRelegates(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, false);
        Map<String, Object> filterMap = collectRequestParameters(request);
        filterMap.put("topUnit", applicationInfo.getTopUnit());
        List<RoleRelegate> relegates = roleRelegateService.listRoleRelegates(filterMap, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), relegates, pageDesc);
    }

    @Operation(summary = "删除委托")
    @DeleteMapping("/relegate/{relegateNo}")
    @WrapUpResponseBody
    public ResponseData deleteRelegate(
            @PathVariable String relegateNo,
            @RequestParam String applicationId,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = FlowOptAuthUtil.assertApplication(
            applicationManager, applicationId, request, true);
        roleRelegateService.deleteRoleRelegate(applicationInfo.getTopUnit(), relegateNo);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "任务转移")
    @PostMapping("/moveUserTaskTo")
    @WrapUpResponseBody
    public ResponseData moveUserTaskTo(@RequestBody TaskTransfer taskMove, HttpServletRequest request) {
        FlowOptAuthUtil.assertApplication(applicationManager, taskMove.getApplicationId(), request, true);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        int count = flowTaskTransferService.moveUserTaskTo(taskMove, currentUser);
        return ResponseData.makeResponseData(count);
    }

    @Operation(summary = "任务转移(应用内)")
    @PostMapping("/moveUserTaskToByApp")
    @WrapUpResponseBody
    public ResponseData moveUserTaskToByApp(@RequestBody TaskTransfer taskMove, HttpServletRequest request) {
        FlowOptAuthUtil.assertApplication(applicationManager, taskMove.getApplicationId(), request, true);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        int count = flowTaskTransferService.moveUserTaskToByApp(taskMove.getApplicationId(),
            taskMove.getFromUser(), taskMove.getToUser(), currentUser, taskMove.getMoveDesc());
        return ResponseData.makeResponseData(count);
    }

    @Operation(summary = "任务转移(选定节点)")
    @PostMapping("/moveSelectedUserTaskTo")
    @WrapUpResponseBody
    public ResponseData moveSelectedUserTaskTo(@RequestBody TaskTransfer taskMove, HttpServletRequest request) {
        FlowOptAuthUtil.assertApplication(applicationManager, taskMove.getApplicationId(), request, true);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        int count = flowTaskTransferService.moveUserTaskTo(taskMove, currentUser);
        return ResponseData.makeResponseData(count);
    }
}
