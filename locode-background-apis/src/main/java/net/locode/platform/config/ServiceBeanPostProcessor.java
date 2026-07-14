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
import net.locode.platform.framework.session.CheckFailLogs;
import net.locode.platform.system.service.CachedDataSupplier;
import net.locode.platform.system.service.ThirdAuthCleanupTask;
import net.locode.platform.workflow.service.FlowTimedTask;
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
 * 应用启动后的初始化配置
 * <p>
 * 负责：
 * 1. 框架基础初始化（JSON全局配置、缓存数据供应者、临时文件目录）
 * 2. 账号登录失败锁定初始化（CheckFailLogs 接线）
 * 3. 注册消息发送器和操作日志写入器
 * 4. 创建工作流引擎定时任务
 * 5. 创建第三方认证过期状态清理任务
 */
@Component
public class ServiceBeanPostProcessor implements ApplicationListener<ContextRefreshedEvent> {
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
    private MessageSender emailMessageSender;

    @Autowired
    @Qualifier("optLogManager")
    private OperationLogWriter optLogManager;

    @Autowired
    @Qualifier("flowTimedTask")
    private FlowTimedTask flowTimedTask;

    @Autowired
    @Qualifier("thirdAuthCleanupTask")
    private ThirdAuthCleanupTask thirdAuthCleanupTask;

    @Autowired
    private SchedulerFactoryBean schedulerFactoryBean;

    @Override
    public void onApplicationEvent(@SuppressWarnings("NullableProblems") ContextRefreshedEvent event) {
        initFramework();
        initCheckFailLogs();
        registerMessageSenders();
        initTimedTasks();
    }

    /**
     * 框架基础初始化
     */
    private void initFramework() {
        JSONOpt.fastjsonGlobalConfig();
        CodeRepositoryCache.setCachedDataSupplier(cachedDataSupplier);
        SecurityMetadata.setCachedDataSupplier(cachedDataSupplier);
        String tempDir = applicationProperties.getApp().getTempDir();
        if (StringUtils.isBlank(tempDir)) {
            tempDir = applicationProperties.getApp().getHome() + File.separatorChar + "temp" + File.separatorChar;
        }
        SystemTempFileUtils.setTempFileDirectory(tempDir);
    }

    /**
     * 账号登录失败锁定初始化。
     * <p>
     * 将 framework.session 配置中的 maxTryTimes / lockMinutes 接线到 CheckFailLogs，
     * 否则 maxTryTimes 恒为 -1，CheckFailLogs 所有方法早退，锁定功能形同未启用。
     * <ul>
     *   <li>maxTryTimes = -1：不启用锁定</li>
     *   <li>maxTryTimes &gt; 0：在观察窗口内（约 lockMinutes/2 分钟）累计失败次数，
     *       超过 maxTryTimes 则锁定 lockMinutes 分钟</li>
     * </ul>
     * <p>
     * 已知限制：CheckFailLogs 基于 JVM 本地内存，多实例部署下账号锁定状态不共享。
     */
    private void initCheckFailLogs() {
        ApplicationProperties.SessionConfig session = applicationProperties.getSession();
        // 先设锁定时长（setLockMinutes 会同时推导观察窗口 checkTimeInterval），再设阈值
        CheckFailLogs.setLockMinutes(session.getLockMinutes());
        CheckFailLogs.setMaxTryTimes(session.getMaxTryTimes());
        if (session.getMaxTryTimes() > 0) {
            logger.info("账号登录失败锁定已启用：最大尝试 {} 次，锁定 {} 分钟",
                    session.getMaxTryTimes(), session.getLockMinutes());
        } else {
            logger.info("账号登录失败锁定未启用（max-try-times={}）", session.getMaxTryTimes());
        }
    }

    /**
     * 注册消息发送器和操作日志写入器
     */
    private void registerMessageSenders() {
        notificationCenter.registerMessageSender("IM", imMessageSender);
        notificationCenter.registerMessageSender("email", emailMessageSender);
        OperationLogCenter.registerOperationLogWriter(optLogManager);
    }

    /**
     * 统一注册并启动 JavaBean 定时任务。
     */
    private void initTimedTasks() {
        Scheduler scheduler = schedulerFactoryBean.getScheduler();
        QuartzJobUtils.registerJobType("bean", JavaBeanJob.class);
        initFlowTimedTask(scheduler);
        initThirdAuthCleanupTask(scheduler);
        try {
            scheduler.start();
            logger.info("定时任务调度器启动完成");
        } catch (SchedulerException e) {
            logger.error("start scheduler error: {}", e.getMessage(), e);
        }
    }

    /**
     * 创建工作流引擎定时任务
     * cron 表达式：每天 8:00-19:00，每 10 分钟执行一次，随机起始分钟和秒，避免多实例同时执行
     */
    private void initFlowTimedTask(Scheduler scheduler) {
        try {
            Random random = new Random();
            int second = random.nextInt(60);
            int minute = random.nextInt(9) + 1;
            String cronExpression = second + " " + minute + "/10 8-19 * * ? *";

            QuartzJobUtils.createOrReplaceCronJob(scheduler, "flowTaskJob",
                    "default", "bean", cronExpression,
                    CollectionsOpt.createHashMap("bean", flowTimedTask,
                            "beanName", "flowTimedTask",
                            "methodName", "doFlowTimerJob"));
            logger.info("工作流定时任务注册完成 : {}", cronExpression);
        } catch (SchedulerException e) {
            logger.error("create flowTaskJob error: {}", e.getMessage(), e);
        }
    }

    /**
     * 创建第三方认证过期状态清理任务。
     * cron 表达式：每小时执行一次，随机起始分钟和秒，避免多实例同时执行。
     */
    private void initThirdAuthCleanupTask(Scheduler scheduler) {
        try {
            Random random = new Random();
            int second = random.nextInt(60);
            int minute = random.nextInt(60);
            String cronExpression = second + " " + minute + " * * * ? *";

            QuartzJobUtils.createOrReplaceCronJob(scheduler, "thirdAuthCleanupJob",
                    "default", "bean", cronExpression,
                    CollectionsOpt.createHashMap("bean", thirdAuthCleanupTask,
                            "beanName", "thirdAuthCleanupTask",
                            "methodName", "cleanExpiredStates"));
            logger.info("第三方认证过期状态清理任务注册完成 : {}", cronExpression);
        } catch (SchedulerException e) {
            logger.error("create thirdAuthCleanupJob error: {}", e.getMessage(), e);
        }
    }
}
