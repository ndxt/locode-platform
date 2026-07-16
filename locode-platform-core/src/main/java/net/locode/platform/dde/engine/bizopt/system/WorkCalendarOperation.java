package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSON;
import com.centit.support.common.DateTimeSpan;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.foundation.po.WorkCalendar;
import net.locode.platform.foundation.service.WorkCalendarManager;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.Date;
import java.util.List;

/**
 * type: workCalendar
     * 工作日计算组件
 * 支持工作日判断、计算和查询
 * @author codefan@sina.com
 */
@Service("workCalendarOperation")
public class WorkCalendarOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(WorkCalendarOperation.class);

    @Autowired
    private WorkCalendarManager workCalendarManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * 工作日操作
     * calcType: "计算类型：isWorkDay | calcHolidays | calcWorkDays | calcWorkingDeadline | rangeHolidays | rangeWorkDays",
     * startDate: "开始日期（必填）",
     * endDate: "结束日期（calcHolidays、calcWorkDays、rangeHolidays、rangeWorkDays时必填）",
     * timeLimit: "时间期限，格式如'5D'表示5天（calcWorkingDeadline时必填）"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 根据calcType返回不同类型的结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        String calcType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "calcType", "unknown");
        if(!Strings.CS.equalsAny(calcType, "isWorkDay", "calcHolidays", "calcWorkDays",
                "calcWorkingDeadline", "rangeHolidays", "rangeWorkDays")) {
            return ResponseData.makeErrorMessage(
                ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.703.invalid_calc_type", new Object[]{calcType}, dataOptContext.getLocale()));
        }

        Date startDate = OptNodeParamUtil.getDateParam(bizOptNode, varTrans, "startDate", null);
        if(startDate == null) {
            return ResponseData.makeErrorMessage(
                ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.711.invalid_date", new Object[]{"startDate"}, dataOptContext.getLocale()));
        }
        String topUnit = dataOptContext.fetchTopUnit();
        return switch (calcType) {
            case "isWorkDay" -> handleIsWorkDay(bizModel, bizOptNode, topUnit, startDate);
            case "calcWorkingDeadline" -> handleCalcWorkingDeadline(bizModel, bizOptNode, varTrans,
                    topUnit, startDate, dataOptContext);
            case "calcHolidays" -> handleCalcHolidays(bizModel, bizOptNode, varTrans,
                    topUnit, startDate, dataOptContext);
            case "calcWorkDays" -> handleCalcWorkDays(bizModel, bizOptNode, varTrans,
                    topUnit, startDate, dataOptContext);
            case "rangeHolidays" -> handleRangeHolidays(bizModel, bizOptNode, varTrans,
                    topUnit, startDate, dataOptContext);
            case "rangeWorkDays" -> handleRangeWorkDays(bizModel, bizOptNode, varTrans,
                    topUnit, startDate, dataOptContext);
            default -> ResponseData.makeErrorMessage(
                ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.703.invalid_calc_type", new Object[]{calcType}, dataOptContext.getLocale()));
        };
    }

    private ResponseData handleIsWorkDay(BizModel bizModel, OptNode bizOptNode,
                                         String topUnit, Date currDate) {
        boolean isWorkDay = workCalendarManager.isWorkDay(topUnit, currDate);
        bizModel.putDataSet(bizOptNode.getId(), isWorkDay);

        logger.debug("Check work day: date={}, isWorkDay={}", currDate, isWorkDay);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleCalcWorkingDeadline(BizModel bizModel, OptNode bizOptNode,
                                                    BizModelJSONTransform varTrans,
                                                    String topUnit, Date startDate,
                                                    DataOptContext dataOptContext) {
        String timeLimit = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "timeLimit", null);
        if(StringUtils.isBlank(timeLimit)) {
            return ResponseData.makeErrorMessage(
                ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new Object[]{"timeLimit"}, dataOptContext.getLocale()));
        }

        Date deadlineDate = workCalendarManager.calcWorkingDeadline(topUnit, startDate,
                new DateTimeSpan(timeLimit));
        bizModel.putDataSet(bizOptNode.getId(), deadlineDate);

        logger.debug("Calculate working deadline: startDate={}, timeLimit={}, deadline={}",
                startDate, timeLimit, deadlineDate);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleCalcHolidays(BizModel bizModel, OptNode bizOptNode,
                                            BizModelJSONTransform varTrans,
                                            String topUnit, Date startDate,
                                            DataOptContext dataOptContext) {
        Date endDate = OptNodeParamUtil.getDateParam(bizOptNode, varTrans, "endDate", null);
        if(endDate == null) {
            return ResponseData.makeErrorMessage(
                    ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new Object[]{"endDate"}, dataOptContext.getLocale()));
        }

        int holidays = workCalendarManager.calcHolidays(topUnit, startDate, endDate);
        bizModel.putDataSet(bizOptNode.getId(), holidays);

        logger.debug("Calculate holidays: startDate={}, endDate={}, count={}",
                startDate, endDate, holidays);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleCalcWorkDays(BizModel bizModel, OptNode bizOptNode,
                                            BizModelJSONTransform varTrans,
                                            String topUnit, Date startDate,
                                            DataOptContext dataOptContext) {
        Date endDate = OptNodeParamUtil.getDateParam(bizOptNode, varTrans, "endDate", null);
        if(endDate == null) {
            return ResponseData.makeErrorMessage(
                    ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new Object[]{"endDate"}, dataOptContext.getLocale()));
        }

        int workdays = workCalendarManager.calcWorkDays(topUnit, startDate, endDate);
        bizModel.putDataSet(bizOptNode.getId(), workdays);

        logger.debug("Calculate work days: startDate={}, endDate={}, count={}",
                startDate, endDate, workdays);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private ResponseData handleRangeHolidays(BizModel bizModel, OptNode bizOptNode,
                                             BizModelJSONTransform varTrans,
                                             String topUnit, Date startDate,
                                             DataOptContext dataOptContext) {
        Date endDate = OptNodeParamUtil.getDateParam(bizOptNode, varTrans, "endDate", null);
        if(endDate == null) {
            return ResponseData.makeErrorMessage(
                    ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new Object[]{"endDate"}, dataOptContext.getLocale()));
        }

        List<WorkCalendar> workdays = workCalendarManager.rangeHolidays(topUnit, startDate, endDate);
        bizModel.putDataSet(bizOptNode.getId(), JSON.toJSON(workdays));

        logger.debug("Range holidays: startDate={}, endDate={}, count={}",
                startDate, endDate, workdays.size());
        return BizOptUtil.createResponseSuccessData(workdays.size());
    }

    private ResponseData handleRangeWorkDays(BizModel bizModel, OptNode bizOptNode,
                                             BizModelJSONTransform varTrans,
                                             String topUnit, Date startDate,
                                             DataOptContext dataOptContext) {
        Date endDate = OptNodeParamUtil.getDateParam(bizOptNode, varTrans, "endDate", null);
        if(endDate == null) {
            return ResponseData.makeErrorMessage(
                    ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new Object[]{"endDate"}, dataOptContext.getLocale()));
        }

        List<WorkCalendar> workdays = workCalendarManager.rangeWorkDays(topUnit, startDate, endDate);
        bizModel.putDataSet(bizOptNode.getId(), JSON.toJSON(workdays));

        logger.debug("Range work days: startDate={}, endDate={}, count={}",
                startDate, endDate, workdays.size());
        return BizOptUtil.createResponseSuccessData(workdays.size());
    }

}
