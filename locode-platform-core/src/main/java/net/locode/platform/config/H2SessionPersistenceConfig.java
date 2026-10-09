package net.locode.platform.config;

import com.zaxxer.hikari.HikariDataSource;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.session.config.SessionRepositoryCustomizer;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;
import org.springframework.session.jdbc.config.annotation.SpringSessionDataSource;
import org.springframework.session.jdbc.config.annotation.SpringSessionTransactionManager;
import org.springframework.session.jdbc.config.annotation.web.http.EnableJdbcHttpSession;

import javax.sql.DataSource;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

@Configuration
@ConditionalOnProperty(prefix = "framework.session-redis", name = "enabled", havingValue = "false")
@EnableJdbcHttpSession(maxInactiveIntervalInSeconds = 7200)
public class H2SessionPersistenceConfig {

    @Bean(destroyMethod = "close")
    @SpringSessionDataSource
    public HikariDataSource sessionDataSource(ApplicationProperties applicationProperties) throws IOException {
        Path directory = Path.of(applicationProperties.getApp().getFileDbDir()).toAbsolutePath().normalize();
        Files.createDirectories(directory);
        HikariDataSource dataSource = new HikariDataSource();
        dataSource.setJdbcUrl("jdbc:h2:file:" + directory.resolve("locode-sessions").toString().replace('\\', '/')
                + ";AUTO_SERVER=TRUE");
        dataSource.setUsername("sa");
        dataSource.setPassword("");
        dataSource.setMaximumPoolSize(5);
        dataSource.setMinimumIdle(1);
        dataSource.setPoolName("HikariPool-locode-sessions");
        try {
            new ResourceDatabasePopulator(new ClassPathResource("session/schema-h2.sql")).execute(dataSource);
            return dataSource;
        } catch (RuntimeException exception) {
            dataSource.close();
            throw exception;
        }
    }

    @Bean
    @SpringSessionTransactionManager
    public DataSourceTransactionManager sessionTransactionManager(@SpringSessionDataSource DataSource dataSource) {
        return new DataSourceTransactionManager(dataSource);
    }

    /**
     * 同一会话的并发请求（如登录页并行拉取验证码 session_checkcode）都会在自己加载的属性快照中
     * 把新写入的属性判为"新增"，spring-session-jdbc 对新增属性走纯 INSERT，后提交者会撞
     * SPRING_SESSION_ATTRIBUTES 主键（DuplicateKeyException）。这里把新增属性写入改为 H2 的
     * MERGE 幂等 upsert：行已存在时更新为最新值，与会话属性"最后一次 set 生效"的语义一致。
     */
    @Bean
    public SessionRepositoryCustomizer<JdbcIndexedSessionRepository> sessionAttributeUpsertCustomizer() {
        return repository -> repository.setCreateSessionAttributeQuery("""
                MERGE INTO SPRING_SESSION_ATTRIBUTES (SESSION_PRIMARY_ID, ATTRIBUTE_NAME, ATTRIBUTE_BYTES)
                KEY (SESSION_PRIMARY_ID, ATTRIBUTE_NAME)
                VALUES (?, ?, ?)""");
    }
}
