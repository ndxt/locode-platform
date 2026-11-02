package net.locode.platform.agent.config;

import com.centit.support.json.JSONOpt;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.OperationLogWriter;
import net.locode.platform.framework.notification.MessageSender;
import net.locode.platform.framework.notification.NotificationCenter;
import net.locode.platform.system.service.CachedDataSupplier;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.ApplicationListener;
import org.springframework.context.event.ContextRefreshedEvent;
import org.springframework.stereotype.Component;

import java.io.File;

/**
 * Created by codefan on 17-7-6.
 */
@Component
public class ServiceBeanPostProcessor implements ApplicationListener<ContextRefreshedEvent>
{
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
        notificationCenter.setDefaultSendType("IM");

        OperationLogCenter.registerOperationLogWriter(optLogManager);
    }
}
