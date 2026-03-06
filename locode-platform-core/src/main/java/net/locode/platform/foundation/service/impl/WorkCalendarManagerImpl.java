package net.locode.platform.foundation.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.DateTimeSpan;
import net.locode.platform.foundation.dao.WorkCalendarDao;
import net.locode.platform.foundation.po.WorkCalendar;
import net.locode.platform.foundation.service.WorkCalendarManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;

@Service
@Transactional
public class WorkCalendarManagerImpl implements WorkCalendarManager {

    //private static Logger logger = LoggerFactory.getLogger(WorkCalendarManagerImpl.class);

    @Autowired
    private WorkCalendarDao workCalendarDao;


    @Override
    public void mergeWorkDay(WorkCalendar workDay) {
        workDay.setWorkDay(WorkCalendar.toWorkDayId(workDay.getWorkDay()));
        if (WorkCalendar.WORK_DAY_TYPE_IGNORE.equals(workDay.getDayType())) {//还原日期默认标记
            this.deleteWorkDay(workDay.getTopUnit(), workDay.getWorkDate());
        } else {//新增或更新日期标记
            WorkCalendar dbWorkDay = this.workCalendarDao.getWorkDay(workDay.getTopUnit(), workDay.getWorkDate());
            if (dbWorkDay != null && StringUtils.equals(workDay.getTopUnit(), dbWorkDay.getTopUnit())) {
                dbWorkDay.copyNotNullProperty(workDay);
                this.workCalendarDao.updateObject(workDay);
            } else {
                this.workCalendarDao.saveNewObject(workDay);
            }
        }
    }

    @Override
    public void deleteWorkDay(String topUnit, Date currDate) {
        workCalendarDao.deleteObject(new WorkCalendar(topUnit, currDate));
    }

    @Override
    public WorkCalendar getWorkDay(String topUnit, Date currDate) {
        return workCalendarDao.getWorkDay(topUnit, currDate);
    }

    @Override
    public List<WorkCalendar> listWorkDays(String topUnit, Date startDate, Date endDate) {
        return workCalendarDao.listWorkDays(topUnit, startDate, endDate);
    }

    @Override
    public boolean isWorkDay(String topUnit, Date currDate){
        WorkCalendar day = this.workCalendarDao.getWorkDay(topUnit, currDate);

        if (day != null) {
            if (WorkCalendar.WORK_DAY_TYPE_SHIFT.equals(day.getDayType())) {//B:周末调休成工作时间
                return true;
            } else if (WorkCalendar.WORK_DAY_TYPE_HOLIDAY.equals(day.getDayType())) {//A: 调休
                return false;
            }
        }
        return DatetimeOpt.getDayOfWeek(currDate) > 0 && DatetimeOpt.getDayOfWeek(currDate) < 6;
    }

    @Override
    public int calcHolidays(String topUnit, Date startDate, Date endDate) {

        int holidays = DatetimeOpt.calcWeekendDays(startDate, endDate);//获取指定范围内周末的天数
        List<WorkCalendar> list = workCalendarDao.listWorkDays(topUnit, startDate, endDate);
        if (null != list) {
            for (WorkCalendar workDay : list) {
                Date workDate = WorkCalendar.toWorkDayDate(workDay.getWorkDay());
                if (WorkCalendar.WORK_DAY_TYPE_HOLIDAY.equals(workDay.getDayType())
                    && DatetimeOpt.getDayOfWeek(workDate) > 0
                    && DatetimeOpt.getDayOfWeek(workDate) < 6) {
                    holidays++;
                } else if (WorkCalendar.WORK_DAY_TYPE_SHIFT.equals(workDay.getDayType())
                    && (DatetimeOpt.getDayOfWeek(workDate) == 0
                    || DatetimeOpt.getDayOfWeek(workDate) == 6)) {
                    holidays--;
                }
            }
        }
        return holidays;
    }

    @Override
    public int calcWorkDays(String topUnit, Date startDate, Date endDate) {
        int spanDays = DatetimeOpt.calcSpanDays(startDate, endDate);
        int holidays = this.calcHolidays(topUnit, startDate, endDate);
        return spanDays - holidays;
    }

    @Override
    public Date calcWorkingDeadline(String topUnit, Date startDate, DateTimeSpan timeLimit){
        Date deadLine = new Date( startDate.getTime() + timeLimit.longValue());
        Date beginDate = startDate;
        if(beginDate.before(deadLine)) { // timeLimit 为正
            while (beginDate.before(deadLine)) {
                int n = calcHolidays(topUnit, beginDate, deadLine);
                if (n == 0) break;
                beginDate = DatetimeOpt.addDays(deadLine, 1);
                deadLine = DatetimeOpt.addDays(deadLine, n);
            }
        } else { // timeLimit 为 负
            while (beginDate.after(deadLine)) {
                int n = calcHolidays(topUnit, deadLine, beginDate);
                if (n == 0) break;
                beginDate = DatetimeOpt.addDays(deadLine, -1);
                deadLine = DatetimeOpt.addDays(deadLine, -n);
            }
        }
        return deadLine;
    }

    @Override
    public List<WorkCalendar> rangeHolidays(String topUnit, Date startDate, Date endDate) {
        List<WorkCalendar> list = workCalendarDao.listWorkDays(topUnit, startDate, endDate);
        int i= 0;
        int l = list==null?0:list.size();
        List<WorkCalendar> workDays = new ArrayList<>(16);
        for(Date s = startDate; DatetimeOpt.compareTwoDate(s, endDate)<1; s = DatetimeOpt.addDays(s,1)){
            boolean specil = false;
            if(i < l) {
                int c = DatetimeOpt.compareTwoDate(s, list.get(i).getWorkDate());
                if(c==0){
                    if(WorkCalendar.WORK_DAY_TYPE_HOLIDAY.equals(list.get(i).getDayType())){
                        workDays.add(list.get(i));
                    }
                    specil = true;
                    i++;
                }
            }

            if(!specil){
                int day = DatetimeOpt.getDayOfWeek(s);
                if(day == 0 || day == 6){
                    WorkCalendar workDay = new WorkCalendar();
                    workDay.setWorkDay(WorkCalendar.toWorkDayId(s));
                    workDay.setDayType(WorkCalendar.WORK_DAY_TYPE_WEEKEND);
                    workDays.add(workDay);
                }
            }
        }
        return workDays;
    }

    @Override
    public List<WorkCalendar> rangeWorkDays(String topUnit, Date startDate, Date endDate) {
        List<WorkCalendar> list = workCalendarDao.listWorkDays(topUnit, startDate, endDate);
        int i= 0;
        int l = list==null?0:list.size();
        List<WorkCalendar> workDays = new ArrayList<>(32);
        for(Date s = startDate; DatetimeOpt.compareTwoDate(s, endDate)<1; s = DatetimeOpt.addDays(s,1)){
            boolean specil = false;
            if(i < l) {
                int c = DatetimeOpt.compareTwoDate(s, list.get(i).getWorkDate());
                if(c==0){
                    if(WorkCalendar.WORK_DAY_TYPE_SHIFT.equals(list.get(i).getDayType())){
                        workDays.add(list.get(i));
                    }
                    specil = true;
                    i++;
                }
            }

            if(!specil){
                int day = DatetimeOpt.getDayOfWeek(s);
                if(day != 0 && day != 6){
                    WorkCalendar workDay = new WorkCalendar();
                    workDay.setWorkDay(WorkCalendar.toWorkDayId(s));
                    workDay.setDayType(WorkCalendar.WORK_DAY_TYPE_WORKDAY);
                    workDays.add(workDay);
                }
            }
        }
        return workDays;
    }

}
