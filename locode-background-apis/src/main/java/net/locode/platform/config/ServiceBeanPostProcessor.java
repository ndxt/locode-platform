package net.locode.platform.config;

import com.centit.support.json.JSONOpt;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dicitionary.CodeRepositoryCache;
import net.locode.platform.system.service.CachedDataSupplier;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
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
    }
}
