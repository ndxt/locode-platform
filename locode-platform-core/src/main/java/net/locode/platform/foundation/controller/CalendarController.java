package net.locode.platform.foundation.controller;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.foundation.po.WorkCalendar;
import net.locode.platform.foundation.service.WorkCalendarManager;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.RecordOperationLog;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.Date;
import java.util.List;

@Tag(name = "企业日历", description = "企业日历维护接口")
@Controller
@RequestMapping("/sys/calendar")
public class CalendarController extends BaseController {

    @Autowired
    private WorkCalendarManager workCalendarManager;

    @Operation(summary = "保存日期标记", description = "保存工作日标记，如果日期标记为'0'表示还原默认值，系统会删除对应的标记记录")
    @PostMapping("/save")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = "workCalendar.topUnit")
    @RecordOperationLog(content = "保存工作日标记", module = "calendar", method = "update", topUnit = "workCalendar.topUnit")
    public void saveWorkCalendar(
            @Parameter(description = "工作日历信息", required = true)
            @RequestBody WorkCalendar workCalendar) {
        workCalendarManager.mergeWorkDay(workCalendar);
    }

    @Operation(summary = "删除日期标记", description = "删除指定日期的工作日标记，还原为默认设置")
    @DeleteMapping("/{topUnit}/{sCurDate}")
    @WrapUpResponseBody
    @CertificateFilter(groupRole = ConstValueRepo.GROUP_ROLE_TENANT_ADMIN, topUnit = "topUnit")
    @RecordOperationLog(content = "删除工作日标记：{sCurDate}", module = "calendar", method = "delete", topUnit = "topUnit")
    public void deleteWorkDay(
            @Parameter(description = "租户代码", required = true, example = "tenant001")
            @PathVariable String topUnit,
            @Parameter(description = "日期字符串，格式：yyyy-MM-dd或yyyyMMdd", required = true, example = "2024-01-01")
            @PathVariable String sCurDate) {
        Date curDate = DatetimeOpt.smartPraseDate(sCurDate);
        if(curDate==null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.date_format_invalid"));
        }
        workCalendarManager.deleteWorkDay(topUnit, curDate);
    }

    @Operation(summary = "获取月份标记日期", description = "获取指定月份的所有标记日期，包括加班和调休")
    @GetMapping("/month/{topUnit}")
    @WrapUpResponseBody
    @CertificateFilter(topUnit = "topUnit")
    public List<WorkCalendar> findMarkDayByCurrMonth(
            @Parameter(description = "租户代码", required = true, example = "tenant001")
            @PathVariable String topUnit,
            @Parameter(description = "日期字符串，格式：yyyy-MM-dd或yyyyMMdd，默认为当前日期", required = true, example = "2024-01-15")
            @RequestParam String sCurDate) {
        Date curDate = DatetimeOpt.smartPraseDate(sCurDate);
        if (curDate == null) {
            curDate = DatetimeOpt.currentUtilDate();
        }
        Date startDate = DatetimeOpt.truncateToMonth(curDate);
        Date endDate = DatetimeOpt.seekEndOfMonth(curDate);
        return workCalendarManager.listWorkDays(topUnit, startDate, endDate);
    }
}
