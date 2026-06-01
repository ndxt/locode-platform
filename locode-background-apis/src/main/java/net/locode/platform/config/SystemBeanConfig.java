package net.locode.platform.config;

import com.centit.support.database.utils.DBType;
import com.centit.support.security.SecurityOptUtils;
import com.zaxxer.hikari.HikariDataSource;
import io.lettuce.core.RedisClient;
import net.locode.platform.file.service.impl.SystemFileStore;
import net.locode.platform.framework.certification.DefaultPasswordEncoder;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.framework.notification.EmailMessageSender;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Lazy;
import org.springframework.context.support.ReloadableResourceBundleMessageSource;
import org.springframework.dao.annotation.PersistenceExceptionTranslationPostProcessor;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;

import javax.sql.DataSource;

@Configuration
@EnableTransactionManagement(proxyTargetClass = true)//启用注解事物管理
public class SystemBeanConfig {
    //protected Logger logger = LoggerFactory.getLogger(SystemBeanConfig.class);

    @Autowired
    private ApplicationProperties applicationProperties;

    @Bean
    public PasswordEncoder passwordEncoder(){
        return new DefaultPasswordEncoder(applicationProperties.getApp().getPswEncryptType());
    }

    @Bean("emailMessageSender")
    public EmailMessageSender emailMessageSender(){
        ApplicationProperties.EmailService emailService = applicationProperties.getEmailService();
        return new EmailMessageSender(emailService.getSmtpHost(), emailService.getSmtpPort(),
            emailService.getSmtpUser(), emailService.getSmtpPassword());
    }

    @Bean(destroyMethod = "close")
    public HikariDataSource dataSource() {
        ApplicationProperties.JdbcConfig jdbcConfig = applicationProperties.getJdbc();
        HikariDataSource ds = new HikariDataSource();
        ds.setDriverClassName(jdbcConfig.getDriver());
        ds.setUsername(SecurityOptUtils.decodeSecurityString(jdbcConfig.getUsername()));
        ds.setPassword(SecurityOptUtils.decodeSecurityString(jdbcConfig.getPassword()));
        ds.setJdbcUrl(jdbcConfig.getUrl());
        ds.setConnectionTimeout(30000);
        ds.setMaximumPoolSize(20);
        ds.setMaxLifetime(1200000);
        ds.setIdleTimeout(600000);
        ds.setValidationTimeout(5000);
        ds.setMinimumIdle(5);
        ds.setLeakDetectionThreshold(60000);
        ds.setPoolName("HikariPool-locode");
        if(StringUtils.isNotBlank(jdbcConfig.getValidationQuery())) {
            ds.setConnectionTestQuery(jdbcConfig.getValidationQuery());
        } else {
            String vsql = DBType.getDBValidationQuery(DBType.mapDBType(jdbcConfig.getUrl()));
            ds.setConnectionTestQuery(vsql);
        }
        return ds;
    }

    @SuppressWarnings("SpringJavaAutowiringInspection")
    @Lazy
    @Bean
    //@DependsOn("flyway")
    public DataSourceTransactionManager transactionManager(@Autowired DataSource dataSource) {
        DataSourceTransactionManager transactionManager = new DataSourceTransactionManager();
        transactionManager.setDataSource(dataSource);
        return transactionManager;
    }

    @Bean("fileStore")
    public SystemFileStore fileStore(){
        return new SystemFileStore(applicationProperties);
    }

    @Lazy
    @Bean
    public static PersistenceExceptionTranslationPostProcessor persistenceExceptionTranslationPostProcessor() {
        return new PersistenceExceptionTranslationPostProcessor();
    }

    @Bean
    public MessageSource messageSource() {
        ReloadableResourceBundleMessageSource ms = new ReloadableResourceBundleMessageSource();
        ms.setUseCodeAsDefaultMessage(true);
        //"classpath:org/springframework/security/messages"
        ms.setBasenames(
            "classpath:i18n/messages",
            "classpath:i18n/dde",
            "classpath:i18n/workflow",
            "classpath:i18n/adaptor"
        );
        ms.setDefaultEncoding("UTF-8");
        return ms;
    }

    @Bean("cacheRedisClient")
    public RedisClient cacheRedisClient() {
        String host = applicationProperties.getCacheRedis().getHost();
        Integer port = applicationProperties.getCacheRedis().getPort();
        String password = SecurityOptUtils.decodeSecurityString(applicationProperties.getCacheRedis().getPassword());
        Integer database =  applicationProperties.getCacheRedis().getDatabase();
        // redis:[password@]host[:port][/database]
        StringBuilder redisUri = new StringBuilder("redis://");
        if (StringUtils.isNotBlank(password)) {
            redisUri.append(SecurityOptUtils.decodeSecurityString(password)).append("@");
        }
        redisUri.append(host).append(":").append(port).append("/").append(database);
        return RedisClient.create(redisUri.toString());
    }

}
