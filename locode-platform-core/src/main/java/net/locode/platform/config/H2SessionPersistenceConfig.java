package net.locode.platform.config;

import com.zaxxer.hikari.HikariDataSource;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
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
}
