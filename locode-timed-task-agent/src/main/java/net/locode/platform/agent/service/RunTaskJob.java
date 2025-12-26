package net.locode.platform.agent.service;

import com.centit.support.quartz.AbstractQuartzJob;
import net.locode.platform.dde.engine.RunOptApi;
import net.locode.platform.dde.po.OptApiInfo;
import org.quartz.JobDataMap;
import org.quartz.JobExecutionContext;
import org.quartz.TriggerUtils;
import org.quartz.impl.triggers.CronTriggerImpl;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;

/**
 * @author zhf
 */
//@DisallowConcurrentExecution
public class RunTaskJob extends AbstractQuartzJob {
    private static final ConcurrentHashMap<String, Boolean> runningTask = new ConcurrentHashMap<>(128);

    public RunTaskJob() {
    }

    @Override
    protected void loadExecutionContext(JobExecutionContext context) {

    }

    @Override
    protected boolean runRealJob(JobExecutionContext context) {
        JobDataMap paramMap = context.getMergedJobDataMap();
        OptApiInfo apiInfo = (OptApiInfo) paramMap.get("taskExchange");

        Boolean isRunning = runningTask.put(apiInfo.getOptApiId(), true);
        if (isRunning != null && isRunning) {
            logger.info("任务：{} 仍在执行中忽略这个执行周期", apiInfo.getOptApiId());
            return true;
        }
        try {
            RunOptApi runOptApi = ContextUtils.getBean(RunOptApi.class);
            logger.info("execute scheduled tasks,taskName:{},taskID：{},cron expression：{},execute time:{}",
                    apiInfo.getOptName(), apiInfo.getOptApiId(), apiInfo.getTaskCron(),
                    getDate(apiInfo.getTaskCron()));
            runOptApi.callApiFromAgent(apiInfo.getOptApiId());
        } catch (RuntimeException e){
            logger.error(e.getMessage(), e);
        }
        finally {
            runningTask.put(apiInfo.getOptApiId(), false);
        }

        return true;
    }

    private static String getDate(String cron){
        try {
            CronTriggerImpl cronTrigger = new CronTriggerImpl();
            cronTrigger.setCronExpression(cron);
            List<Date> dates = TriggerUtils.computeFireTimes(cronTrigger, null, 1);
            SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss");
            return sdf.format(dates.get(0));
        } catch (ParseException e) {
            logger.error(e.getMessage(), e);
        }
        return null;
    }
}
