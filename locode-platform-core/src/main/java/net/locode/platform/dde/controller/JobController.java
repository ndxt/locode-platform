package net.locode.platform.dde.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.engine.BusinessDateResolver;
import net.locode.platform.dde.engine.JobTriggerType;
import net.locode.platform.dde.engine.JobConfig;
import net.locode.platform.dde.engine.JobRunState;
import net.locode.platform.dde.po.JobRun;
import net.locode.platform.dde.po.OptApiInfo;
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
    private OptApiInfoDao optApiInfoDao;

    @Autowired
    private BusinessDateResolver businessDateResolver;

    @Operation(summary = "查询作业运行实例列表")
    @GetMapping("/runs")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit", groupRole = ConstValueRepo.GROUP_ROLE_ANY_TEAM_MEMBER)
    public PageQueryResult<JobRun> listRuns(
            @Parameter(description = "租户代码", required = true) @RequestParam String topUnit,
            @Parameter(description = "分页信息") PageDesc pageDesc,
            HttpServletRequest request) {
        Map<String, Object> parameters = collectRequestParameters(request);
        parameters.put("topUnit", topUnit);
        List<JobRun> runs = jobRunManager.listJobRuns(parameters, pageDesc);
        return PageQueryResult.createResult(runs, pageDesc);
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
        return run;
    }

    @Operation(summary = "手动提交作业（立即运行）")
    @PostMapping("/submit")
    @WrapUpResponseBody
    public JobRun submit(@RequestBody JSONObject body, HttpServletRequest request) {
        String optApiId = body.getString("optApiId");
        Date businessDate = parseDate(body.get("businessDate"));
        OptApiInfo api = optApiInfoDao.getObjectById(optApiId);
        if (api == null || !api.canRunAsNormal()) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "作业不存在或已禁用: " + optApiId);
        }
        SecurityMetadata.assertAdminOrDeveloper(api.getTopUnit(), api.getApplicationId(),
            SessionDataUtils.assertGetSessionUserCode(request));
        if (businessDate == null) {
            businessDate = businessDateResolver.resolve(JobConfig.fromExtProps(api.getExtProps()), new Date());
        }
        // 创建 MANUAL PENDING，由 agent 轮询消费
        return jobRunManager.createJobRun(null, optApiId, api.getTopUnit(), api.getApplicationId(),
            businessDate, JobTriggerType.MANUAL.name(), null, 0, null, null);
    }

    @Operation(summary = "补数据（按业务日期区间逐日创建）")
    @PostMapping("/backfill")
    @WrapUpResponseBody
    public int backfill(@RequestBody JSONObject body, HttpServletRequest request) {
        String optApiId = body.getString("optApiId");
        Date startDate = parseDate(body.get("startDate"));
        Date endDate = parseDate(body.get("endDate"));
        OptApiInfo api = optApiInfoDao.getObjectById(optApiId);
        if (api == null || !api.canRunAsNormal()) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION, "作业不存在或已禁用: " + optApiId);
        }
        SecurityMetadata.assertAdminOrDeveloper(api.getTopUnit(), api.getApplicationId(),
            SessionDataUtils.assertGetSessionUserCode(request));
        if (startDate == null || endDate == null) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT, "补数据需要 startDate 和 endDate");
        }
        Date day = businessDateResolver.truncateToDay(startDate);
        Date end = businessDateResolver.truncateToDay(endDate);
        if (day.after(end)) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT, "startDate 不能晚于 endDate");
        }
        int count = 0;
        while (!day.after(end)) {
            jobRunManager.createJobRun(null, optApiId, api.getTopUnit(), api.getApplicationId(),
                day, JobTriggerType.BACKFILL.name(), null, 0, null, null);
            day = businessDateResolver.addDays(day, 1);
            count++;
        }
        return count;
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
        if (orig.getJobState() == null || !JobRunState.valueOf(orig.getJobState()).isTerminal()) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                "只有终态作业实例允许重跑: " + runId);
        }
        if (jobRunManager.hasActive(orig.getOptApiId())) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                "作业已有运行中/待执行实例: " + orig.getOptApiId());
        }
        // 基于原实例创建新 MANUAL PENDING（同 optApiId/businessDate，retryAttempt=0）
        return jobRunManager.createJobRun(null, orig.getOptApiId(), orig.getTopUnit(), orig.getApplicationId(),
            orig.getBusinessDate(), JobTriggerType.MANUAL.name(), null, 0, null,
            "rerun|" + UuidOpt.getUuidAsString22());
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
        jobRunManager.markCancelled(runId);
    }

    private static Date parseDate(Object value) {
        if (value == null) {
            return null;
        }
        return DatetimeOpt.castObjectToDate(value);
    }
}
