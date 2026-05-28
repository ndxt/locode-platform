package net.locode.platform.config;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.json.JSONOpt;
import com.centit.support.quartz.JavaBeanJob;
import com.centit.support.quartz.QuartzJobUtils;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.OperationLogWriter;
import net.locode.platform.framework.notification.MessageSender;
import net.locode.platform.framework.notification.NotificationCenter;
import net.locode.platform.system.service.CachedDataSupplier;
import net.locode.platform.workflow.service.impl.FlowTimedTaskImpl;
import org.apache.commons.lang3.StringUtils;
import org.quartz.Scheduler;
import org.quartz.SchedulerException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.ApplicationListener;
import org.springframework.context.event.ContextRefreshedEvent;
import org.springframework.scheduling.quartz.SchedulerFactoryBean;
import org.springframework.stereotype.Component;

import java.io.File;
import java.util.Random;

/**
 * Created by codefan on 17-7-6.
 */
@Component
public class ServiceBeanPostProcessor implements ApplicationListener<ContextRefreshedEvent>
{
    private final Logger logger = LoggerFactory.getLogger(ServiceBeanPostProcessor.class);

    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    private CachedDataSupplier cachedDataSupplier;

    @Autowired
    private NotificationCenter notificationCenter;

    @Autowired
    @Qualifier("imMessageSender")
    private MessageSender imMessageSender;

    @Autowired
    @Qualifier("emailMessageSender")
    public MessageSender emailMessageSender;

    @Autowired
    @Qualifier("optLogManager")
    private OperationLogWriter optLogManager;

    @Autowired
    @Qualifier("flowTimedTask")
    private FlowTimedTaskImpl flowTimedTask;

    @Autowired
    private SchedulerFactoryBean schedulerFactoryBean;

    @Override
    public void onApplicationEvent(@SuppressWarnings("NullableProblems") ContextRefreshedEvent event) {
        JSONOpt.fastjsonGlobalConfig();
        CodeRepositoryCache.setCachedDataSupplier(cachedDataSupplier);
        SecurityMetadata.setCachedDataSupplier(cachedDataSupplier);
        String tempDir = applicationProperties.getApp().getTempDir();
        if(StringUtils.isBlank(tempDir)){
            tempDir = applicationProperties.getApp().getHome() + File.separatorChar + "temp" + File.separatorChar;
        }
        SystemTempFileUtils.setTempFileDirectory(tempDir);
        notificationCenter.registerMessageSender("IM", imMessageSender);
        notificationCenter.registerMessageSender("email", emailMessageSender);
        OperationLogCenter.registerOperationLogWriter(optLogManager);

        // 创建工作流引擎定时任务
        try {
            Random random = new Random();
            int second = random.nextInt(60);
            int minute = random.nextInt(9) +1;
            String cornExpress = String.valueOf(second) + " " +String.valueOf(minute) + "/10 8-19 * * ? *";
            //SchedulerFactory schedulerFactory = new StdSchedulerFactory();
            Scheduler scheduler = schedulerFactoryBean.getScheduler();
            QuartzJobUtils.registerJobType("bean", JavaBeanJob.class);
            QuartzJobUtils.createOrReplaceCronJob(scheduler, "flowTaskJob",
                    "default", "bean", cornExpress, //"0 0/5 * * * ? *",
                    CollectionsOpt.createHashMap("bean", flowTimedTask,
                            "beanName", "flowTimedTask",
                            "methodName", "doFlowTimerJob"));
            scheduler.start();
            logger.info("工作流定时任务启动完成 : {}", cornExpress);
        } catch (SchedulerException e) {
            logger.error("create flowTaskJob error: {}", e.getMessage(), e);
        }
    }
}
