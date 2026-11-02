package net.locode.platform.config;

import com.centit.support.json.JSONOpt;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.OperationLogWriter;
import net.locode.platform.framework.notification.MessageSender;
import net.locode.platform.framework.notification.NotificationCenter;
import net.locode.platform.framework.session.CheckFailLogs;
import net.locode.platform.system.service.CachedDataSupplier;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.ApplicationListener;
import org.springframework.context.event.ContextRefreshedEvent;
import org.springframework.stereotype.Component;

import java.io.File;

/**
 * 应用启动后的初始化配置
 * <p>
 * 负责：
 * 1. 框架基础初始化（JSON全局配置、缓存数据供应者、临时文件目录）
 * 2. 账号登录失败锁定初始化（CheckFailLogs 接线）
 * 3. 注册消息发送器和操作日志写入器
 * </p>
 * <p>定时任务由 {@link PlatformTimedTasks} 统一管理，本类只负责应用级基础设施初始化。</p>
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

    @Override
    public void onApplicationEvent(@SuppressWarnings("NullableProblems") ContextRefreshedEvent event) {
        initFramework();
        initCheckFailLogs();
        registerMessageSenders();
    }

    /**
     * 框架基础初始化。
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
     *
     * <p>CheckFailLogs 基于 JVM 本地内存，多实例部署时账号锁定状态不共享。</p>
     */
    private void initCheckFailLogs() {
        ApplicationProperties.SessionConfig session = applicationProperties.getSession();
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
     * 注册消息发送器和操作日志写入器。
     */
    private void registerMessageSenders() {
        notificationCenter.registerMessageSender("IM", imMessageSender);
        notificationCenter.registerMessageSender("email", emailMessageSender);
        notificationCenter.setDefaultSendType("IM");
        OperationLogCenter.registerOperationLogWriter(optLogManager);
    }
}
