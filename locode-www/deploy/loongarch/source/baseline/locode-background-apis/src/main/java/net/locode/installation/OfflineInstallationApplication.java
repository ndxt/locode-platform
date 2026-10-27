package net.locode.installation;

import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.config.SystemBeanConfig;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import net.locode.platform.resource.dao.DataServiceDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.system.dao.TenantInfoDao;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.service.impl.TenantManagerImpl;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;

/** Separate non-web context: no HTTP endpoints, servlet filters, schedulers or application startup work. */
@Configuration(proxyBeanMethods = false)
@EnableAutoConfiguration(exclude = org.springframework.boot.autoconfigure.quartz.QuartzAutoConfiguration.class)
@EnableConfigurationProperties({ApplicationProperties.class, OfflineInstallationProperties.class})
@Import({SystemBeanConfig.class, OfflineInstaller.class, UserInfoDao.class, TenantInfoDao.class,
        UnitInfoDao.class, UserUnitDao.class, WorkGroupDao.class, DataCatalogDao.class,
        DataDictionaryDao.class, ApplicationInfoDao.class, DataServiceDao.class, TenantManagerImpl.class})
public class OfflineInstallationApplication {
    public static void run(String[] args) {
        SpringApplication application = new SpringApplication(OfflineInstallationApplication.class);
        application.setWebApplicationType(WebApplicationType.NONE);
        application.setAdditionalProfiles("offline-install");
        // An external SPRING_CONFIG_LOCATION deliberately replaces application.yaml search locations.
        // Import the non-secret bootstrap env mapping explicitly in that case as well.
        application.setDefaultProperties(java.util.Map.of("spring.config.import", "classpath:application-offline-install.yaml"));
        try (ConfigurableApplicationContext context = application.run(args)) {
            context.getBean(OfflineInstaller.class).install();
        }
    }
}
