package net.locode.platform.foundation.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.foundation.po.WorkCalendar;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository
public class WorkCalendarDao extends BaseDaoImpl<WorkCalendar, String> {
   // public static final Log log = LogFactory.getLog(WorkDayDao.class);

    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("workDay", "EQUAL");
        filterField.put("dayType", "EQUAL");
        filterField.put("workTimeType", "EQUAL");
        filterField.put("startDate", "WORK_DAY >= :startDate");
        filterField.put("endDate", "WORK_DAY <= :endDate");
        return filterField;
    }

    public WorkCalendar getWorkDay(String topUnit, Date currDate){
        List<WorkCalendar> workDays = super.listObjectsByFilter(
            "where WORK_DAY = ? and (TOP_UNIT = 'system' or TOP_UNIT = ?)",
            new Object[]{WorkCalendar.toWorkDayId(currDate), topUnit});
        if(workDays.size() < 1){
            return null;
        }
        if(workDays.size() == 1){
            return workDays.get(0);
        }
        for(WorkCalendar wd : workDays){
            if(StringUtils.equals(topUnit, wd.getTopUnit())){
                return wd;
            }
        }
        return null;
    }

    public List<WorkCalendar> listWorkDays(String topUnit, Date startDate, Date endDate) {
        List<WorkCalendar> workDays =  super.listObjectsByFilter(
            "where WORK_DAY >= ? and WORK_DAY <= ? and (TOP_UNIT = 'system' or TOP_UNIT = ?) order by WORK_DAY",
            new Object[]{WorkCalendar.toWorkDayId(startDate), WorkCalendar.toWorkDayId(endDate), topUnit});

        Map<String, WorkCalendar> dayMaps = new HashMap<>();
        for(WorkCalendar wd : workDays){
            if(StringUtils.equals(topUnit, wd.getTopUnit()) || !dayMaps.containsKey(wd.getWorkDay())){
                dayMaps.put(wd.getWorkDay(), wd);
            }
        }
        return CollectionsOpt.cloneList(dayMaps.values());
    }

}
