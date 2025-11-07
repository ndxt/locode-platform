package net.locode.platform.config;

import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.database.utils.DBType;
import com.centit.support.security.SecurityOptUtils;
import com.zaxxer.hikari.HikariDataSource;
import io.lettuce.core.RedisClient;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.OperationLogWriter;
import net.locode.platform.framework.logbook.TextOperationLogWriterImpl;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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

    protected Logger logger = LoggerFactory.getLogger(SystemBeanConfig.class);

    @Autowired
    private ApplicationProperties applicationProperties;

    @Bean(destroyMethod = "close")
    public HikariDataSource dataSource() {
        ApplicationProperties.JdbcConfig jdbcConfig = applicationProperties.getJdbc();
        HikariDataSource ds = new HikariDataSource();
        ds.setDriverClassName(jdbcConfig.getDriver());
        ds.setUsername(SecurityOptUtils.decodeSecurityString(jdbcConfig.getUsername()));
        ds.setPassword(SecurityOptUtils.decodeSecurityString(jdbcConfig.getPassword()));
        ds.setJdbcUrl(jdbcConfig.getUrl());
        ds.setConnectionTimeout(30000);
        ds.setMaximumPoolSize(100);
        ds.setMaxLifetime(80000000);
        ds.setIdleTimeout(6000000);
        ds.setValidationTimeout(5000);
        ds.setMinimumIdle(5);
        if(StringUtils.isNotBlank(jdbcConfig.getValidationQuery())) {
            ds.setConnectionTestQuery(jdbcConfig.getValidationQuery());
        } else {
            String vsql = DBType.getDBValidationQuery(DBType.mapDBType(jdbcConfig.getUrl()));
            ds.setConnectionTestQuery(vsql);
        }
        return ds;
    }

    @Bean
    public OperationLogWriter operationLogWriter() {
        TextOperationLogWriterImpl operationLogWriter =
                new TextOperationLogWriterImpl(applicationProperties.getApp().getHome()+"/log");
        OperationLogCenter.registerOperationLogWriter(operationLogWriter);
        return operationLogWriter;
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

    @Lazy
    @Bean
    public PersistenceExceptionTranslationPostProcessor persistenceExceptionTranslationPostProcessor() {
        return new PersistenceExceptionTranslationPostProcessor();
    }

    @Bean
    public MessageSource messageSource() {
        ReloadableResourceBundleMessageSource ms = new ReloadableResourceBundleMessageSource();
        ms.setUseCodeAsDefaultMessage(true);
        //"classpath:org/springframework/security/messages"
        ms.setBasenames("classpath:i18n/messages");
        ms.setDefaultEncoding("UTF-8");
        return ms;
    }

    @Bean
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
