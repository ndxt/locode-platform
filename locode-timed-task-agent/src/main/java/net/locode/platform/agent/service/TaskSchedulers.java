package net.locode.platform.agent.service;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.quartz.QuartzJobUtils;
import jakarta.annotation.PostConstruct;
import net.locode.platform.agent.config.AgentConfig;
import net.locode.platform.dde.dao.OptApiInfoDao;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.OperationLogWriter;
import org.apache.commons.codec.binary.Hex;
import org.apache.commons.lang3.StringUtils;
import org.quartz.CronTrigger;
import org.quartz.Scheduler;
import org.quartz.SchedulerException;
import org.quartz.TriggerKey;
import org.quartz.impl.matchers.GroupMatcher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.quartz.SchedulerFactoryBean;
import org.springframework.stereotype.Service;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArraySet;

/**
 * @author zhf
 */
@Service
public class TaskSchedulers {

    protected static final Logger logger = LoggerFactory.getLogger(TaskSchedulers.class);
    private final OptApiInfoDao optApiInfoDao;
    private final Scheduler scheduler;
    private final OperationLogWriter operationLogWriter;
    private static String staticTaskMd5= "";
    private static final ConcurrentHashMap<String, Object> queryParams
            = new ConcurrentHashMap<>(2);

    @Autowired
    public TaskSchedulers(@Autowired OptApiInfoDao optApiInfoDao,
                          @Autowired SchedulerFactoryBean schedulerFactoryBean, @Autowired OperationLogWriter operationLogWriter,
                          @Autowired AgentConfig agentConfig) {
        this.optApiInfoDao = optApiInfoDao;
        this.scheduler = schedulerFactoryBean.getScheduler();
        this.operationLogWriter = operationLogWriter;
        queryParams.put("taskType", ConstantValue.TASK_TYPE_TIMER);
        queryParams.put("optStatus", "N"); // normal
        queryParams.put("deleted", false);
        if (agentConfig.getIncludeApps() != null && agentConfig.getIncludeApps().length > 0) {
            queryParams.put("applicationId_in", agentConfig.getIncludeApps());
        }
        if (agentConfig.getIncludeModules() != null && agentConfig.getIncludeModules().length > 0) {
            queryParams.put("moduleId_in", agentConfig.getIncludeModules());
        }
        if (agentConfig.getExcludeApps() != null && agentConfig.getExcludeApps().length > 0) {
            queryParams.put("applicationId_ni", agentConfig.getExcludeApps());
        }
        if (agentConfig.getExcludeModules() != null && agentConfig.getExcludeModules().length > 0) {
            queryParams.put("moduleId_ni", agentConfig.getExcludeModules());
        }
    }

    private void refreshTask() {
        List<OptApiInfo> list = optApiInfoDao.listObjectsByProperties(queryParams);
        if(list==null || list.isEmpty()){
            staticTaskMd5= "";
            try {
                Set<TriggerKey> triggerKeys = new CopyOnWriteArraySet<>(scheduler.getTriggerKeys(GroupMatcher.anyTriggerGroup()));
                if(!triggerKeys.isEmpty()){
                    for (TriggerKey tKey : triggerKeys) {
                        QuartzJobUtils.deleteJob(scheduler, tKey.getName(), tKey.getGroup());
                    }
                }
            } catch (SchedulerException e){
                logger.error("clear trigger keys error", e);
                OperationLogCenter.log(OperationLog.create().level(OperationLog.LEVEL_ERROR)
                     .topUnit(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT).application("timed-task-agent")
                    .module("refreshTask").user("scheduler")
                    .method("clearTriggerKeys").content("get trigger keys error"));
            }
            return;
        }

        if (isEqualMd5(list)) {
            return;
        }
        Set<TriggerKey> triggerKeys;
        try {
            triggerKeys = new CopyOnWriteArraySet<>(scheduler.getTriggerKeys(GroupMatcher.anyTriggerGroup()));
        } catch (SchedulerException e){
            logger.error("get trigger keys error", e);
            OperationLogCenter.log(OperationLog.create().level(OperationLog.LEVEL_ERROR)
                .topUnit(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT).application("timed-task-agent")
                    .module("refreshTask").user("scheduler")
                .method("getTriggerKeys").content("get trigger keys error"));
            return;
        }

        for (OptApiInfo apiInfo : list) {
            if (StringUtils.isBlank(apiInfo.getTaskCron())) {
                continue;
            }
            int i = 0;
            for (TriggerKey tKey : triggerKeys) {
                if (tKey.getName().equals(apiInfo.getOptApiId())) {
                    i++;
                    try {
                        CronTrigger quartzTrigger = (CronTrigger) scheduler.getTrigger(tKey);
                        if (!(quartzTrigger.getCronExpression().equals(apiInfo.getTaskCron()))) {
                            QuartzJobUtils.createOrReplaceCronJob(scheduler, apiInfo.getOptApiId(),
                                    apiInfo.getModuleId(), "task", apiInfo.getTaskCron(),
                                CollectionsOpt.createHashMap("taskExchange", apiInfo));
                        }
                    } catch (SchedulerException e){
                        logger.error("replace CronJob {} error", apiInfo.getOptApiId(), e);
                        OperationLogCenter.log(OperationLog.create().level(OperationLog.LEVEL_ERROR)
                            .topUnit(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT).application("timed-task-agent")
                                .module("refreshTask").user("scheduler")
                            .method("replaceCronJob").content("get trigger keys error")
                            .newObject(apiInfo));
                    }
                    break;
                }
            }
            if (i == 0) {
                try {
                    QuartzJobUtils.createOrReplaceCronJob(scheduler, apiInfo.getOptApiId(),
                            apiInfo.getModuleId(), "task", apiInfo.getTaskCron(),
                        CollectionsOpt.createHashMap("taskExchange", apiInfo));
                } catch (SchedulerException e){
                        logger.error("create CronJob " + apiInfo.getOptApiId() + " error", e);
                        OperationLogCenter.log(OperationLog.create().level(OperationLog.LEVEL_ERROR)
                            .topUnit(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT).application("timed-task-agent")
                                .module("refreshTask").user("scheduler")
                            .method("createCronJob").content("get trigger keys error")
                            .newObject(apiInfo));
                }
            }
        }
        for (TriggerKey tKey : triggerKeys) {
            boolean found = false;
            for (OptApiInfo ll : list) {
                TriggerKey triggerKey = TriggerKey.triggerKey(ll.getOptApiId(), ll.getModuleId());
                if (tKey.equals(triggerKey)) {
                    found = true;
                    break;
                }
            }
            if (!found) {
                try {
                    QuartzJobUtils.deleteJob(scheduler, tKey.getName(), tKey.getGroup());
                } catch (SchedulerException e){
                    logger.error("delete CronJob {} error", tKey.getName(), e);
                    OperationLogCenter.log(OperationLog.create().level(OperationLog.LEVEL_ERROR)
                        .topUnit(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT).application("timed-task-agent")
                            .module("refreshTask").user("scheduler")
                        .method("deleteCronJob").content("get trigger keys error")
                        .newObject(tKey));
                }
            }
        }
    }

    @PostConstruct
    public void init() throws SchedulerException {
        OperationLogCenter.registerOperationLogWriter(operationLogWriter);
        QuartzJobUtils.registerJobType("task", RunTaskJob.class);
        scheduler.start();
    }

    /**
     * 2 minute
     */
    @Scheduled(fixedDelay = 1000 * 120)
    public void work() {
        refreshTask();
    }

    private boolean isEqualMd5(List<OptApiInfo> list) {
        boolean result = false;
        StringBuilder stringBuffer = new StringBuilder(10000);
        list.sort(Comparator.comparing(OptApiInfo::getOptApiId));
        for (OptApiInfo i : list) {
            stringBuffer.append(i.getOptApiId()).append(i.getTaskCron());
        }
        String taskMd5 = "";
        try {
            MessageDigest md5 = MessageDigest.getInstance("MD5");
            byte[] buffer = new byte[8192];
            int length;
            InputStream is = new ByteArrayInputStream(stringBuffer.toString().getBytes());
            while ((length = is.read(buffer)) != -1) {
                md5.update(buffer, 0, length);
            }
            taskMd5 = new String(Hex.encodeHex(md5.digest()));
        } catch (NoSuchAlgorithmException | IOException e) {
            logger.error(e.getMessage(), e);
            //e.printStackTrace();
        }
        if (taskMd5.equals(staticTaskMd5)) {
            result = true;
        } else {
            staticTaskMd5 = taskMd5;
        }
        return result;
    }

}
