package net.locode.platform.config;

import com.centit.search.service.ESServerConfig;
import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@ConfigurationProperties(ApplicationProperties.PREFIX)
@Data
public class ApplicationProperties {
    public static final String PREFIX = "framework";

    private AppConfig app;
    private JdbcConfig jdbc;
    private RedisConfig sessionRedis;
    private RedisConfig cacheRedis;
    private ESServerConfig systemLogES;
    private ESServerConfig ddeApiLogES;
    private SessionConfig session;
    private AliyunSmsService aliyunSmsService;
    private AliyunService aliyunMtService;
    private EmailService emailService;
    private AiService aiService;
    private EncryptConfig encrypt;
    private DefaultValues defaultValues;

    @Data
    public static class AppConfig{
        private String home;
        private String tempDir;
        private String fileDir;
        private String fileDbDir;
        private String pswEncryptType;
        private Integer pswValidityPeriod;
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
    public static class ObjectEncryptConfig{
        private String algorithm;
        private String key;
        private String[] fields;
    }

    @Data
    public static class EncryptConfig{
        private ObjectEncryptConfig userinfo;
    }

    @Data
    public static class SMSTemplate{
        private String register;
        private String validate;
    }

    @Data
    public static class AliyunService{
        private String accessKey;
        private String accessSecret;
        private String endpoint;
    }

    @Data
    @EqualsAndHashCode(callSuper = true)
    public static class AliyunSmsService extends AliyunService{
        private String smsSignature;
        private SMSTemplate smsTemplate;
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

    @Data
    public static class TenantDefaultValue{
        private Integer useLimitDays;
        private Long databaseNumberLimit;
        private Long appNumberLimit;
        private Long fileSpaceLimit;
        private Long dataSpaceLimit;
        private Long userNumberLimit;
        private Long unitNumberLimit;
    }

    @Data
    public static class DefaultValues{
        private TenantDefaultValue tenant;
    }

}
