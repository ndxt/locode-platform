package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.dde.po.CallApiLog;
import net.locode.platform.dde.po.CallApiLogDetail;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.CallApiLogManager;
import net.locode.platform.dde.service.OptApiInfoManager;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Tag(name = "API运行日志管理接口", description = "接口运行日志的查看和删除接口")
@Controller
@RequestMapping("/dde/log")
public class CallApiLogController extends BaseController {

    @Autowired
    private CallApiLogManager callApiLogManager;

    @Autowired
    protected ApplicationManager applicationManager;

    @Autowired
    protected OptApiInfoManager optApiInfoManager;

    @Operation(summary = "删除任务日志")
    @DeleteMapping("/{logId}")
    @WrapUpResponseBody
    public void deleteOptLog(
            @Parameter(description = "日志ID", required = true) @PathVariable String logId,
            HttpServletRequest request) {
        CallApiLog callApiLog = callApiLogManager.getLogWithDetail(logId);
        if(callApiLog == null) return;
        SecurityMetadata.assertAdminOrDeveloper(callApiLog.getTopUnit(),
                callApiLog.getApplicationId(),
                SessionDataUtils.assertGetSessionUserCode(request));
        callApiLogManager.deleteApiLogById(logId);
    }

    @Operation(summary = "查询任务日志列表",
            description = "runDuringTime_ge、runDuringTime_le 分别筛选执行时长的下限和上限，单位毫秒，包含边界。")
    @GetMapping
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public PageQueryResult<Map<String, Object>> listOptLogs(
            @Parameter(description = "租户代码", required = true) @RequestParam String topUnit,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        Map<String, Object> parameters = collectRequestParameters(request);
        parameters.put("topUnit", topUnit);
        List<Map<String, Object>> callApiLogs = callApiLogManager.listOptLogs(parameters, pageDesc);
        return PageQueryResult.createResult(callApiLogs, pageDesc);
    }

    @Operation(summary = "查询单条任务日志")
    @GetMapping("/{logId}")
    @WrapUpResponseBody
    public CallApiLog getOptLog(
            @Parameter(description = "日志ID", required = true) @PathVariable String logId,
            HttpServletRequest request) {
        CallApiLog callApiLog = callApiLogManager.getLogWithDetail(logId);
        if(callApiLog == null) return null;
        SecurityMetadata.assertTenantUser(callApiLog.getTopUnit(), SessionDataUtils.assertGetSessionUserCode(request));
        return callApiLog;
    }

    @Operation(summary = "按执行关联ID查询任务日志",
            description = "runId 为异步调用接口返回的执行ID，也是工作流 correlationId、定时作业 jobRunId 的关联键；"
                    + "日志在执行结束后才写入 ES，异步任务执行中查询返回一条占位记录（state=pending），"
                    + "前端轮询到真实日志（state 非 pending）即表示执行完成。")
    @GetMapping("/run/{runId}")
    @WrapUpResponseBody
    public List<Map<String, Object>> listOptLogsByRunId(
            @Parameter(description = "执行关联ID", required = true) @PathVariable String runId,
            HttpServletRequest request) {
        List<Map<String, Object>> logs = callApiLogManager.listLogByRunId(runId);
        if (logs.isEmpty()) {
            // 日志在执行结束才写 ES：查不到时返回占位提示，任务不存在与执行中两种情况均可能
            Map<String, Object> hint = new HashMap<>();
            hint.put("runId", runId);
            hint.put("state", "pending");
            hint.put("otherMessage", getI18nMessage("dde.612.run_log_not_found_or_running", request));
            logs.add(hint);
            return logs;
        }
        SecurityMetadata.assertTenantUser(StringBaseOpt.objectToString(logs.get(0).get("topUnit")),
                SessionDataUtils.assertGetSessionUserCode(request));
        return logs;
    }

    @Operation(summary = "查询任务日志明细")
    @GetMapping("/{logId}/details")
    @WrapUpResponseBody
    public List<CallApiLogDetail> getTaskLogDetails(
            @Parameter(description = "日志ID", required = true) @PathVariable String logId,
            HttpServletRequest request) {
        CallApiLog callApiLog = callApiLogManager.getLogWithDetail(logId);
        if(callApiLog == null) return null;
        SecurityMetadata.assertTenantUser(callApiLog.getTopUnit(), SessionDataUtils.assertGetSessionUserCode(request));
        return callApiLogManager.listLogDetails(logId);
    }

    @Operation(summary = "按任务统计 API 调用日志")
    @GetMapping("/stats/api")
    @WrapUpResponseBody
    public JSONArray statApiCallSumByTask(
            @Parameter(description = "API 接口 ID") String optApiId,
            @Parameter(description = "统计范围：month/week/day") String statType,
            HttpServletRequest request) {
        OptApiInfo apiInfo = optApiInfoManager.getOptApiInfo(optApiId);
        if(apiInfo == null) return null;
        SecurityMetadata.assertAdminOrDeveloper(apiInfo.getTopUnit(), apiInfo.getApplicationId(),
                SessionDataUtils.assertGetSessionUserCode(request));

        Date currentDate = DatetimeOpt.currentUtilDate();
        if (Strings.CI.equals(statType, "month")) {
            return callApiLogManager.statApiCallSumByApi(optApiId,
                    DatetimeOpt.truncateToDay(DatetimeOpt.addMonths(currentDate, -1)), currentDate);
        }
        if (Strings.CI.equals(statType, "week")) {
            return callApiLogManager.statApiCallSumByApi(optApiId,
                    DatetimeOpt.truncateToDay(DatetimeOpt.addDays(currentDate, -7)), currentDate);
        }
        return callApiLogManager.statApiCallSumByApi(optApiId,
                DatetimeOpt.addDays(currentDate, -1), currentDate);
    }

    @Operation(summary = "按应用统计 API 调用日志")
    @GetMapping("/stats/app")
    @WrapUpResponseBody
    public JSONArray statApiCallSumByApplication(
            @Parameter(description = "应用 ID") String applicationId,
            @Parameter(description = "统计范围：month/week/day") String statType, HttpServletRequest request) {
        if (applicationId == null)  return null;
        ApplicationInfo applicationInfo = applicationManager.getAppRunningInfoById(applicationId);
        if(applicationInfo==null) return null;
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId,
                SessionDataUtils.assertGetSessionUserCode(request));
        Date currentDate = DatetimeOpt.currentUtilDate();
        if (Strings.CI.equals(statType, "month")) {
            return callApiLogManager.statApiCallSumByApplication(applicationId,
                    DatetimeOpt.truncateToDay(DatetimeOpt.addMonths(currentDate, -1)), currentDate);
        }
        if (Strings.CI.equals(statType, "week")) {
            return callApiLogManager.statApiCallSumByApplication(applicationId,
                    DatetimeOpt.truncateToDay(DatetimeOpt.addDays(currentDate, -7)), currentDate);
        }
        return callApiLogManager.statApiCallSumByApplication(applicationId,
                DatetimeOpt.addDays(currentDate, -1), currentDate);
    }

    @Operation(summary = "按租户统计 API 调用日志")
    @GetMapping("/stats/tenant")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public JSONArray statApiCallSumByTopUnit(
            @Parameter(description = "租户代码", required = true) @RequestParam String topUnit,
            @Parameter(description = "统计范围：month/week/day") String statType) {
        Date currentDate = DatetimeOpt.currentUtilDate();
        if (Strings.CI.equals(statType, "month")) {
            return callApiLogManager.statApiCallSumByTopUnit(topUnit,
                    DatetimeOpt.truncateToDay(DatetimeOpt.addMonths(currentDate, -1)), currentDate);
        }
        if (Strings.CI.equals(statType, "week")) {
            return callApiLogManager.statApiCallSumByTopUnit(topUnit,
                    DatetimeOpt.truncateToDay(DatetimeOpt.addDays(currentDate, -7)), currentDate);
        }
        return callApiLogManager.statApiCallSumByTopUnit(topUnit,
                DatetimeOpt.addDays(currentDate, -1), currentDate);
    }

    @Operation(summary = "统计 API 响应时间和成功率")
    @GetMapping("/stats/efficiency")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public JSONObject statApiEfficiency(
            @Parameter(description = "API 接口 ID") String optApiId,
            @Parameter(description = "统计范围：month/week/day") String statType,
            HttpServletRequest request) {
        OptApiInfo apiInfo = optApiInfoManager.getOptApiInfo(optApiId);
        if (apiInfo == null)  return null;
        SecurityMetadata.assertAdminOrDeveloper(apiInfo.getTopUnit(), apiInfo.getApplicationId(),
                SessionDataUtils.assertGetSessionUserCode(request));
        Date currentDate = DatetimeOpt.currentUtilDate();
        if (Strings.CI.equals(statType, "month")) {
            return callApiLogManager.statApiEfficiency(optApiId,
                    DatetimeOpt.truncateToDay(DatetimeOpt.addMonths(currentDate, -1)), currentDate);
        }
        if (Strings.CI.equals(statType, "week")) {
            return callApiLogManager.statApiEfficiency(optApiId,
                    DatetimeOpt.truncateToDay(DatetimeOpt.addDays(currentDate, -7)), currentDate);
        }
        return callApiLogManager.statApiEfficiency(optApiId,
                DatetimeOpt.addDays(currentDate, -1), currentDate);
    }

    @Operation(summary = "查询应用日志统计信息")
    @GetMapping("/stats/app-summary")
    @WrapUpResponseBody
    public JSONObject statApplication(
            @Parameter(description = "应用 ID") String applicationId, HttpServletRequest request) {
        if (applicationId == null)  return null;
        ApplicationInfo applicationInfo = applicationManager.getAppRunningInfoById(applicationId);
        if(applicationInfo==null) return null;
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId,
                SessionDataUtils.assertGetSessionUserCode(request));
        return callApiLogManager.statApplicationInfo(applicationId);
    }

    @Operation(summary = "查询应用最活跃 API")
    @GetMapping("/stats/top-active")
    @WrapUpResponseBody
    public JSONArray statTopActive(
            @Parameter(description = "应用 ID") String applicationId,
            @Parameter(description = "返回数量，最小为 5") @RequestParam(required = false) Integer topSize,
            @Parameter(description = "统计范围：month/week/day") String statType, HttpServletRequest request) {
        if (applicationId == null)  return null;
        ApplicationInfo applicationInfo = applicationManager.getAppRunningInfoById(applicationId);
        if(applicationInfo==null) return null;
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId,
                SessionDataUtils.assertGetSessionUserCode(request));
        if (topSize == null || topSize < 5) {
            topSize = 5;
        }
        Date currentDate = DatetimeOpt.currentUtilDate();
        if (Strings.CI.equals(statType, "month")) {
            return callApiLogManager.statTopActive(applicationId, topSize,
                    DatetimeOpt.truncateToDay(DatetimeOpt.addMonths(currentDate, -1)), currentDate);
        }
        if (Strings.CI.equals(statType, "week")) {
            return callApiLogManager.statTopActive(applicationId, topSize,
                    DatetimeOpt.truncateToDay(DatetimeOpt.addDays(currentDate, -7)), currentDate);
        }
        return callApiLogManager.statTopActive(applicationId, topSize,
                DatetimeOpt.addDays(currentDate, -1), currentDate);
    }

    @Operation(summary = "查询应用失败最多的 API")
    @GetMapping("/stats/top-failed")
    @WrapUpResponseBody
    public JSONArray statTopFailed(
            @Parameter(description = "应用 ID") String applicationId,
            @Parameter(description = "返回数量，最小为 5") @RequestParam(required = false) Integer topSize,
            @Parameter(description = "统计范围：month/week/day") String statType, HttpServletRequest request) {
        if (applicationId == null)  return null;
        ApplicationInfo applicationInfo = applicationManager.getAppRunningInfoById(applicationId);
        if(applicationInfo==null) return null;
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId,
                SessionDataUtils.assertGetSessionUserCode(request));

        if (topSize == null || topSize < 5) {
            topSize = 5;
        }
        Date currentDate = DatetimeOpt.currentUtilDate();
        if (Strings.CI.equals(statType, "month")) {
            return callApiLogManager.statTopFailed(applicationId, topSize,
                    DatetimeOpt.truncateToDay(DatetimeOpt.addMonths(currentDate, -1)), currentDate);
        }
        if (Strings.CI.equals(statType, "week")) {
            return callApiLogManager.statTopFailed(applicationId, topSize,
                    DatetimeOpt.truncateToDay(DatetimeOpt.addDays(currentDate, -7)), currentDate);
        }
        return callApiLogManager.statTopFailed(applicationId, topSize,
                DatetimeOpt.addDays(currentDate, -1), currentDate);
    }

}
