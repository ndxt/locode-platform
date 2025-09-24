package net.locode.platform.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@ConfigurationProperties(ApplicationProperties.PREFIX)
@Data
public class ApplicationProperties {
    public static final String PREFIX = "framework";

    private AppConfig app;
    private JdbcConfig jdbc;
    private RedisConfig redis;
    private SessionConfig session;
    private AliyunService aliyunService;
    private EmailService emailService;
    private AiService aiService;


    @Data
    public static class AppConfig{
        private String home;
        private String pswEncryptType;
    }

    @Data
    public static class JdbcConfig{
        private String driver;
        private String url;
        private String username;
        private String password;
        private String validationQuery;
    }

    @Data
    public static class RedisConfig{
        private String host;
        private Integer port;
        private String password;
        private Integer database;
    }

    @Data
    public static class SessionConfig{
        private boolean cookieFist;
        private String cookiePath;
        private boolean addAccessToken;

        public SessionConfig(){
            cookieFist = false;
            cookiePath = "/";
            addAccessToken = true;
        }
    }

    @Data
    public static class AliyunService{
        private String accessKey;
        private String accessSecret;
    }

    @Data
    public static class EmailService{
        private String smtpHost;
        private Integer smtpPort;
        private String smtpUser;
        private String smtpPassword;

        public Integer getSmtpPort(){
            if(smtpPort == null) return 25;
            return smtpPort;
        }
    }

    @Data
    public static class AiService{
        private String serverUrl;
        private String authorization;
        private String aiModel;
    }

}
