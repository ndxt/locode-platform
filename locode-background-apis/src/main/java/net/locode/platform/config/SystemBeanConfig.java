package net.locode.platform.config;

import com.centit.support.database.utils.DBType;
import com.centit.support.security.SecurityOptUtils;
import com.zaxxer.hikari.HikariDataSource;
import net.locode.platform.file.service.impl.SystemFileStore;
import net.locode.platform.framework.certification.DefaultPasswordEncoder;
import net.locode.platform.framework.certification.PasswordEncoder;
import net.locode.platform.framework.notification.EmailMessageSender;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Lazy;
import org.springframework.context.annotation.Primary;
import org.springframework.context.support.ReloadableResourceBundleMessageSource;
import org.springframework.dao.annotation.PersistenceExceptionTranslationPostProcessor;
import org.springframework.data.redis.connection.RedisPassword;
import org.springframework.data.redis.connection.RedisStandaloneConfiguration;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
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
    @Primary
    public HikariDataSource dataSource() {
        ApplicationProperties.JdbcConfig c = applicationProperties.getJdbc();
        HikariDataSource ds = new HikariDataSource();
        ds.setDriverClassName(c.getDriver());
        ds.setJdbcUrl(c.getUrl());
        ds.setUsername(SecurityOptUtils.decodeSecurityString(c.getUsername()));
        ds.setPassword(SecurityOptUtils.decodeSecurityString(c.getPassword()));
        ds.setMaximumPoolSize(c.getMaximumPoolSize());
        ds.setMinimumIdle(c.getMinimumIdle());
        ds.setMaxLifetime(c.getMaxLifetime());
        ds.setIdleTimeout(c.getIdleTimeout());
        ds.setConnectionTimeout(c.getConnectionTimeout());
        ds.setLeakDetectionThreshold(c.getLeakDetectionThreshold());
        ds.setPoolName(c.getPoolName());
        ds.setValidationTimeout(5000);
        if (StringUtils.isNotBlank(c.getConnectionTestQuery())) {
            ds.setConnectionTestQuery(c.getConnectionTestQuery());
        } else if (StringUtils.isNotBlank(c.getValidationQuery())) {
            ds.setConnectionTestQuery(c.getValidationQuery());
        } else {
            ds.setConnectionTestQuery(DBType.getDBValidationQuery(DBType.mapDBType(c.getUrl())));
        }
        return ds;
    }

    @SuppressWarnings("SpringJavaAutowiringInspection")
    @Lazy
    @Bean
    @Primary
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
        // 中文词条存放在无语言后缀的根文件中，必须关闭"回退到系统 locale"，
        // 否则在系统默认语言为英文的服务器上，zh 请求会误中 *_en.properties
        ms.setFallbackToSystemLocale(false);
        //"classpath:org/springframework/security/messages"
        ms.setBasenames(
            "classpath:i18n/messages",
            "classpath:i18n/dde",
            "classpath:i18n/workflow",
            "classpath:i18n/adaptor",
            "classpath:i18n/migration_messages"
        );
        ms.setDefaultEncoding("UTF-8");
        return ms;
    }

    @Bean("cacheRedisTemplate")
    @ConditionalOnProperty(name = "framework.cache-redis.enabled", havingValue = "true", matchIfMissing = true)
    public StringRedisTemplate cacheRedisTemplate() {
        RedisStandaloneConfiguration configuration = new RedisStandaloneConfiguration(
                applicationProperties.getCacheRedis().getHost(),
                applicationProperties.getCacheRedis().getPort());
        configuration.setDatabase(applicationProperties.getCacheRedis().getDatabase());
        if (StringUtils.isNotBlank(applicationProperties.getCacheRedis().getPassword())) {
            configuration.setPassword(RedisPassword.of(
                    SecurityOptUtils.decodeSecurityString(applicationProperties.getCacheRedis().getPassword())));
        }
        LettuceConnectionFactory factory = new LettuceConnectionFactory(configuration);
        factory.afterPropertiesSet();
        return new StringRedisTemplate(factory);
    }

}
