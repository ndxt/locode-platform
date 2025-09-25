package net.locode.platform.config;

import com.centit.support.json.JSONOpt;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dicitionary.CodeRepositoryCache;
import net.locode.platform.system.service.CachedDataSupplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationListener;
import org.springframework.context.event.ContextRefreshedEvent;
import org.springframework.stereotype.Component;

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
    }
}
