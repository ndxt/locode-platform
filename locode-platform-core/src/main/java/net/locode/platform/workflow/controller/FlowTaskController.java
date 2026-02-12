package net.locode.platform.workflow.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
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
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.dto.TaskMove;
import net.locode.platform.workflow.dto.UserTask;
import net.locode.platform.workflow.po.RoleRelegate;
import net.locode.platform.workflow.service.FlowTaskManager;
import org.apache.commons.lang3.StringUtils;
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
    private FlowTaskManager flowTaskManager;

    @Autowired
    private ApplicationManager applicationManager;

    private ApplicationInfo assertApplication(String applicationId, HttpServletRequest request) {
        if (StringUtils.isBlank(applicationId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "缺少 applicationId");
        }
        ApplicationInfo applicationInfo = applicationManager.getApplicationInfoById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "应用不存在");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId, currentUser.getUserCode());
        return applicationInfo;
    }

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

    @Operation(summary = "查询节点待办用户")
    @GetMapping("/nodeOperators/{nodeInstId}")
    @WrapUpResponseBody
    public List<UserTask> listNodeOperators(
            @PathVariable String nodeInstId,
            @RequestParam String applicationId,
            HttpServletRequest request) {
        assertApplicationTenant(applicationId, request);
        return flowTaskManager.listNodeOperators(nodeInstId);
    }

    @Operation(summary = "获取流程所有活动节点的任务列表")
    @GetMapping("/flowActiveNodeOperators/{flowInstId}")
    @WrapUpResponseBody
    public List<UserTask> listFlowActiveNodeOperators(
            @PathVariable String flowInstId,
            @RequestParam String applicationId,
            HttpServletRequest request) {
        assertApplicationTenant(applicationId, request);
        return flowTaskManager.listFlowActiveNodeOperators(flowInstId);
    }

    @Operation(summary = "查询用户全部待办")
    @GetMapping("/userTasks")
    @WrapUpResponseBody
    public PageQueryResult<UserTask> listUserAllTask(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = assertApplicationTenant(applicationId, request);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.putIfAbsent("topUnit", applicationInfo.getTopUnit());
        List<UserTask> userTasks = flowTaskManager.listUserAllTask(searchColumn, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), userTasks, pageDesc);
    }

    @Operation(summary = "查询用户静态待办")
    @GetMapping("/staticTasks")
    @WrapUpResponseBody
    public PageQueryResult<UserTask> listUserStaticTask(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = assertApplicationTenant(applicationId, request);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.putIfAbsent("topUnit", applicationInfo.getTopUnit());
        List<UserTask> userTasks = flowTaskManager.listUserStaticTask(searchColumn, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), userTasks, pageDesc);
    }

    @Operation(summary = "查询用户被授权待办")
    @GetMapping("/grantorTasks")
    @WrapUpResponseBody
    public PageQueryResult<UserTask> listUserGrantorTask(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = assertApplicationTenant(applicationId, request);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.putIfAbsent("topUnit", applicationInfo.getTopUnit());
        List<UserTask> userTasks = flowTaskManager.listUserGrantorTask(searchColumn, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), userTasks, pageDesc);
    }

    @Operation(summary = "查询用户动态待办")
    @GetMapping("/dynamicTasks")
    @WrapUpResponseBody
    public PageQueryResult<UserTask> listUserDynamicTask(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = assertApplicationTenant(applicationId, request);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.putIfAbsent("topUnit", applicationInfo.getTopUnit());
        List<UserTask> userTasks = flowTaskManager.listUserDynamicTask(searchColumn, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), userTasks, pageDesc);
    }

    @Operation(summary = "查询用户静态待办和授权待办")
    @GetMapping("/staticAndGrantorTasks")
    @WrapUpResponseBody
    public PageQueryResult<UserTask> listUserStaticAndGrantorTask(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = assertApplicationTenant(applicationId, request);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.putIfAbsent("topUnit", applicationInfo.getTopUnit());
        List<UserTask> userTasks = flowTaskManager.listUserStaticAndGrantorTask(searchColumn, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), userTasks, pageDesc);
    }

    @Operation(summary = "查询用户已办")
    @GetMapping("/completeTasks")
    @WrapUpResponseBody
    public PageQueryResult<UserTask> listCompleteTasks(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = assertApplicationTenant(applicationId, request);
        Map<String, Object> searchColumn = collectRequestParameters(request);
        searchColumn.putIfAbsent("topUnit", applicationInfo.getTopUnit());
        List<UserTask> userTasks = flowTaskManager.listUserCompleteTasks(searchColumn, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), userTasks, pageDesc);
    }

    @Operation(summary = "新增委托")
    @PostMapping("/relegate")
    @WrapUpResponseBody
    public ResponseData saveRelegate(@RequestBody RoleRelegate roleRelegate, HttpServletRequest request) {
        ApplicationInfo applicationInfo = assertApplication(roleRelegate.getApplicationId(), request);
        if (StringUtils.isBlank(roleRelegate.getTopUnit())) {
            roleRelegate.setTopUnit(applicationInfo.getTopUnit());
        }
        flowTaskManager.saveRelegate(roleRelegate);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "修改委托")
    @PutMapping("/relegate")
    @WrapUpResponseBody
    public ResponseData updateRelegate(@RequestBody RoleRelegate roleRelegate, HttpServletRequest request) {
        ApplicationInfo applicationInfo = assertApplication(roleRelegate.getApplicationId(), request);
        if (StringUtils.isBlank(roleRelegate.getTopUnit())) {
            roleRelegate.setTopUnit(applicationInfo.getTopUnit());
        }
        flowTaskManager.updateRelegate(roleRelegate);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "修改委托状态")
    @PutMapping("/relegate/valid")
    @WrapUpResponseBody
    public ResponseData changeRelegateValid(@RequestBody RoleRelegate roleRelegate, HttpServletRequest request) {
        ApplicationInfo applicationInfo = assertApplication(roleRelegate.getApplicationId(), request);
        if (StringUtils.isBlank(roleRelegate.getTopUnit())) {
            roleRelegate.setTopUnit(applicationInfo.getTopUnit());
        }
        flowTaskManager.changeRelegateValid(roleRelegate);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "按模块批量委托")
    @PostMapping("/relegate/batchByModule")
    @WrapUpResponseBody
    public ResponseData batchRelegateByModule(@RequestBody JSONObject jsonObject, HttpServletRequest request) {
        RoleRelegate roleRelegate = jsonObject.toJavaObject(RoleRelegate.class);
        ApplicationInfo applicationInfo = assertApplication(roleRelegate.getApplicationId(), request);
        if (StringUtils.isBlank(roleRelegate.getTopUnit())) {
            roleRelegate.setTopUnit(applicationInfo.getTopUnit());
        }
        String relateType = jsonObject.getString("relateType");
        JSONArray moduleIdArray = jsonObject.getJSONArray("moduleIds");
        List<String> moduleIds = moduleIdArray == null ? List.of() : moduleIdArray.toJavaList(String.class);
        flowTaskManager.batchRelegateByModule(roleRelegate, relateType, moduleIds);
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
        ApplicationInfo applicationInfo = assertApplicationTenant(applicationId, request);
        Map<String, Object> filterMap = collectRequestParameters(request);
        filterMap.put("grantor", grantor);
        filterMap.putIfAbsent("topUnit", applicationInfo.getTopUnit());
        JSONArray relegates = flowTaskManager.listRelegateListByUser(filterMap, pageDesc);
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
        ApplicationInfo applicationInfo = assertApplicationTenant(applicationId, request);
        Map<String, Object> filterMap = collectRequestParameters(request);
        filterMap.put("grantee", grantee);
        filterMap.putIfAbsent("topUnit", applicationInfo.getTopUnit());
        JSONArray relegates = flowTaskManager.listRelegateListByUser(filterMap, pageDesc);
        return PageQueryResult.createJSONArrayResult(relegates, pageDesc);
    }

    @Operation(summary = "委托列表查询")
    @GetMapping("/relegates")
    @WrapUpResponseBody
    public PageQueryResult<RoleRelegate> listRoleRelegates(
            @RequestParam String applicationId,
            PageDesc pageDesc,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = assertApplicationTenant(applicationId, request);
        Map<String, Object> filterMap = collectRequestParameters(request);
        filterMap.putIfAbsent("topUnit", applicationInfo.getTopUnit());
        List<RoleRelegate> relegates = flowTaskManager.listRoleRelegates(filterMap, pageDesc);
        return PageQueryResult.createResultMapDict(applicationInfo.getTopUnit(), relegates, pageDesc);
    }

    @Operation(summary = "删除委托")
    @DeleteMapping("/relegate/{relegateNo}")
    @WrapUpResponseBody
    public ResponseData deleteRelegate(
            @PathVariable String relegateNo,
            @RequestParam String applicationId,
            HttpServletRequest request) {
        assertApplication(applicationId, request);
        flowTaskManager.deleteRoleRelegate(relegateNo);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "任务转移")
    @PostMapping("/moveUserTaskTo")
    @WrapUpResponseBody
    public ResponseData moveUserTaskTo(@RequestBody TaskMove taskMove, HttpServletRequest request) {
        assertApplication(taskMove.getApplicationId(), request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        int count = flowTaskManager.moveUserTaskTo(taskMove, currentUser);
        return ResponseData.makeResponseData(count);
    }

    @Operation(summary = "任务转移(应用内)")
    @PostMapping("/moveUserTaskToByOs")
    @WrapUpResponseBody
    public ResponseData moveUserTaskToByOs(@RequestBody TaskMove taskMove, HttpServletRequest request) {
        assertApplication(taskMove.getApplicationId(), request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        int count = flowTaskManager.moveUserTaskToByOs(taskMove.getApplicationId(),
            taskMove.getFormUser(), taskMove.getToUser(), currentUser, taskMove.getMoveDesc());
        return ResponseData.makeResponseData(count);
    }

    @Operation(summary = "任务转移(选定节点)")
    @PostMapping("/moveSelectedUserTaskTo")
    @WrapUpResponseBody
    public ResponseData moveSelectedUserTaskTo(@RequestBody TaskMove taskMove, HttpServletRequest request) {
        assertApplication(taskMove.getApplicationId(), request);
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        int count = flowTaskManager.moveUserTaskTo(taskMove, currentUser);
        return ResponseData.makeResponseData(count);
    }
}
