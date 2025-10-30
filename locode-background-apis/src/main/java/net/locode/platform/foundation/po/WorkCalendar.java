package net.locode.platform.foundation.po;

import com.centit.support.algorithm.DatetimeOpt;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_work_calendar")
@Schema(title = "工作日历", description="工作日历 设置")
public class WorkCalendar implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "Work_Day")
    @Schema(title = "工作日期", description = "YYYYMMDD")
    private String workDay;

    /**
     * 0: 未做标记（永远不会有，作为删除标记）
     * A：工作日放假
     * B：周末调班
     * C：正常上班（按道理不需要） 和system租户配置冲突时需要
     * D: 正常休息（按道理不需要） 和system租户配置冲突时需要
     */
    public static String WORK_DAY_TYPE_IGNORE = "0";
    public static String WORK_DAY_TYPE_HOLIDAY = "A";
    public static String WORK_DAY_TYPE_SHIFT = "B";
    public static String WORK_DAY_TYPE_WORKDAY = "C";
    public static String WORK_DAY_TYPE_WEEKEND = "D";
    @Column(name = "Day_Type")
    @Schema(title = "A:工作日放假，B:周末调休成工作时间 C 正常上班 D正常休假", description = "A:工作日放假，B:周末调休成工作时间 C 正常上班 D正常休假")
    private String dayType;

    @Column(name = "Work_Time_Type")
    @Schema(title = "工作时间范围类别", description = "用于工厂，暂时未启用")
    private String workTimeType;

    @Column(name = "Work_Day_Desc")
    @Schema(title = "工作日描述")
    private String workDayDesc;

    @Column(name = "TOP_UNIT")
    @Schema(title = "所属租户")
    private String topUnit;


    public static String toWorkDayId(String sDate){
        return DatetimeOpt.convertDateToString(
                DatetimeOpt.smartPraseDate(sDate), "yyyyMMdd");
    }

    public static String toWorkDayId(Date date){
        return DatetimeOpt.convertDateToString(date, "yyyyMMdd");
    }

    public static Date toWorkDayDate(String date){
        return DatetimeOpt.convertStringToDate(date, "yyyyMMdd");
    }

    public WorkCalendar() {
    }

    public WorkCalendar(String topUnit, Date currDate) {
        this.topUnit = topUnit;
        this.workDay = WorkCalendar.toWorkDayId(currDate);
    }

    public Date getWorkDate(){
        return toWorkDayDate(this.getWorkDay());
    }

    public void setWorkDate(Date currDate){
        this.workDay = WorkCalendar.toWorkDayId(currDate);
    }

    public void setWorkDay(String date){
        String workDayId = WorkCalendar.toWorkDayId(date);
        if(workDayId != null) {
            this.workDay = workDayId;
        }
    }

    public WorkCalendar copyNotNullProperty(WorkCalendar other) {
        if (other.getWorkDay() != null) {
            this.setWorkDay(other.getWorkDay());
        }
        if (other.getTopUnit() != null) {
            this.topUnit = other.getTopUnit();
        }

        if (other.getDayType() != null) {
            this.dayType = other.getDayType();
        }

        if (other.getWorkTimeType() != null) {
            this.workTimeType = other.getWorkTimeType();
        }

        if (other.getWorkDayDesc() != null) {
            this.workDayDesc = other.getWorkDayDesc();
        }

        return this;
    }
}
