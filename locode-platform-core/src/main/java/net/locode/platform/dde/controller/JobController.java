package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.BusinessDateResolver;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.service.JobOrchestrationService;
import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.Date;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;

/**
 * 数据中台作业管理接口：作业运行实例的查询、手动触发（立即运行）、补数据、重跑、取消。
 *
 * <p>控制面：本接口只创建 PENDING JobRun（写平台库），由 agent 的 {@code JobRunPoller} 轮询消费执行。
 * CRON 定时触发不经本接口（agent Quartz 直接创建 PENDING）。</p>
 */
@Tag(name = "数据中台作业管理接口", description = "作业运行实例的查询、手动触发、补数据、重跑、取消")
@Controller
@RequestMapping("/dde/job")
public class JobController extends BaseController {

    @Autowired
    private JobRunManager jobRunManager;

    @Autowired
    private JobOrchestrationService jobOrchestrationService;

    @Operation(summary = "查询作业运行实例列表")
    @GetMapping("/runs")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public PageQueryResult<JobRun> listRuns(
            @Parameter(description = "租户代码", required = true) @RequestParam String topUnit,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        JobOrchestrationService.QuerySpec spec = new JobOrchestrationService.QuerySpec(
            request.getParameter("runId"), request.getParameter("optApiId"),
                DatetimeOpt.castObjectToDate(request.getParameter("businessDate")),
            splitCsv(request.getParameter("jobState")), splitCsv(request.getParameter("triggerType")),
            Boolean.parseBoolean(request.getParameter("includeProgress")));
        JobOrchestrationService.QueryResult result = jobOrchestrationService.queryRuns(
            topUnit, null, spec, pageDesc);
        if (result.exactNotFound()) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "作业实例不存在");
        }
        return PageQueryResult.createResult(result.runs(), pageDesc);
    }

    @Operation(summary = "查询作业运行实例详情")
    @GetMapping("/runs/{runId}")
    @WrapUpResponseBody
    public JobRun getRun(@PathVariable String runId, HttpServletRequest request) {
        JobRun run = jobRunManager.getJobRun(runId);
        if (run == null) {
            return null;
        }
        SecurityMetadata.assertAdminOrDeveloper(run.getTopUnit(), run.getApplicationId(),
            SessionDataUtils.assertGetSessionUserCode(request));
        // 走服务层 queryRuns 精确路径：progress 按规则截断，统一 scope/裁剪逻辑，避免与列表查询旁路差异。
        JobOrchestrationService.QueryResult result = jobOrchestrationService.queryRuns(
            run.getTopUnit(), run.getApplicationId(),
            new JobOrchestrationService.QuerySpec(runId, null, null, java.util.Collections.emptyList(),
                java.util.Collections.emptyList(), true),
            new PageDesc(1, 1));
        return result.runs().isEmpty() ? null : result.runs().get(0);
    }

    @Operation(summary = "手动提交作业（立即运行）")
    @PostMapping("/submit")
    @WrapUpResponseBody
    public JobRun submit(@RequestBody JSONObject body, HttpServletRequest request) {
        String optApiId = body.getString("optApiId");
        Date businessDate = DatetimeOpt.castObjectToDate(body.get("businessDate"));
        OptApiInfo api = jobOrchestrationService.requireRunnableApi(optApiId, null, null);
        SecurityMetadata.assertAdminOrDeveloper(api.getTopUnit(), api.getApplicationId(),
            SessionDataUtils.assertGetSessionUserCode(request));
        JobOrchestrationService.Submission submission = jobOrchestrationService.submitPending(
            optApiId, api.getTopUnit(), api.getApplicationId(), null,
            new JobOrchestrationService.SubmitSpec(businessDate, "MANUAL",
                body.getJSONObject("variables"), body.getString("requestKey")));
        return submission.run();
    }

    @Operation(summary = "补数据（按业务日期区间逐日创建）")
    @PostMapping("/backfill")
    @WrapUpResponseBody
    public int backfill(@RequestBody JSONObject body, HttpServletRequest request) {
        String optApiId = body.getString("optApiId");
        Date startDate = DatetimeOpt.castObjectToDate(body.get("startDate"));
        Date endDate = DatetimeOpt.castObjectToDate(body.get("endDate"));
        OptApiInfo api = jobOrchestrationService.requireRunnableApi(optApiId, null, null);
        SecurityMetadata.assertAdminOrDeveloper(api.getTopUnit(), api.getApplicationId(),
            SessionDataUtils.assertGetSessionUserCode(request));
        return jobOrchestrationService.submitBackfill(optApiId, api.getTopUnit(), api.getApplicationId(),
            startDate, endDate);
    }

    @Operation(summary = "重跑作业实例")
    @PostMapping("/runs/{runId}/rerun")
    @WrapUpResponseBody
    public JobRun rerun(@PathVariable String runId, HttpServletRequest request) {
        JobRun orig = jobRunManager.getJobRun(runId);
        if (orig == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "作业实例不存在: " + runId);
        }
        SecurityMetadata.assertAdminOrDeveloper(orig.getTopUnit(), orig.getApplicationId(),
            SessionDataUtils.assertGetSessionUserCode(request));
        return jobOrchestrationService.rerun(runId, orig.getTopUnit(), orig.getApplicationId());
    }

    @Operation(summary = "取消作业实例")
    @PostMapping("/runs/{runId}/cancel")
    @WrapUpResponseBody
    public void cancel(@PathVariable String runId, HttpServletRequest request) {
        JobRun run = jobRunManager.getJobRun(runId);
        if (run == null) {
            return;
        }
        SecurityMetadata.assertAdminOrDeveloper(run.getTopUnit(), run.getApplicationId(),
            SessionDataUtils.assertGetSessionUserCode(request));
        jobOrchestrationService.cancel(runId, run.getTopUnit(), run.getApplicationId());
    }

    private static List<String> splitCsv(String value) {
        if (value == null || value.isBlank()) {
            return Collections.emptyList();
        }
        List<String> values = new ArrayList<>();
        for (String item : value.split(",")) {
            if (!item.isBlank() && !values.contains(item.trim())) {
                values.add(item.trim());
            }
        }
        return values;
    }
}
