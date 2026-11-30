package net.locode.platform.config;

import com.centit.search.service.ElasticConfig;
import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.util.Set;

@Data
@Component
@ConfigurationProperties(ApplicationProperties.PREFIX)
public class ApplicationProperties {
    public static final String PREFIX = "framework";

    private AppConfig app;
    private JdbcConfig jdbc;
    private RedisConfig sessionRedis;
    private RedisConfig cacheRedis;
    private ElasticConfig elasticSearch;
    private SessionConfig session;
    private AliyunSmsService aliyunSmsService; // 阿里云短信服务
    private AliyunService aliyunMtService; // 阿里云翻译服务
    private MessagePushConfig msgPushConfig; // 消息推送服务(阿里云)
    private EmailService emailService;
    private EncryptConfig encrypt;
    private DefaultValues defaultValues;
    private WebSocketCorsConfig websocket = new WebSocketCorsConfig();
    private CorsConfig cors = new CorsConfig();
    private SecurityHeadersConfig securityHeaders = new SecurityHeadersConfig();
    private XssConfig xss = new XssConfig();
    private CsrfConfig csrf = new CsrfConfig();
    private RateLimitConfig rateLimit = new RateLimitConfig();

    @Data
    public static class AppConfig{
        private String home;
        private String tempDir;
        private String fileDir;
        private String fileDbDir;
        private String repoDir;
        private String logDir;
        private String templateDir;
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
        private int maximumPoolSize = 20;
        private int minimumIdle = 5;
        private long maxLifetime = 1200000;
        private long idleTimeout = 600000;
        private long connectionTimeout = 30000;
        private String connectionTestQuery;
        private String poolName = "HikariPool-locode";
        private long leakDetectionThreshold = 60000;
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
        private int webMaxConcurrentLogin;
        private int mobileMaxConcurrentLogin;
        private String exceedStrategy = "kick-oldest"; // 超出限制时的策略：kick-oldest=踢最早的，reject-new=拒绝新登录
        private Set<String> pcOsPrefixes; // PC端操作系统前缀集合
        private boolean cookieHttpOnly = true;
        private boolean cookieSecure = true;
        private String cookieSameSite = "Lax";
        // 登录失败锁定（CheckFailLogs）。maxTryTimes=-1 表示不启用
        private int maxTryTimes = -1;
        private int lockMinutes = 15;

        public SessionConfig(){
            cookieFist = false;
            cookiePath = "/";
            webMaxConcurrentLogin = -1; // -1=不限制，N=最多N个并发session
            mobileMaxConcurrentLogin = -1; // -1=不限制，N=最多N个并发session
            exceedStrategy = "kick-oldest";
            pcOsPrefixes = Set.of("windows", "win", "macos", "mac", "linux", "ubuntu", "web");
        }

        /**
         * 从逗号分隔的字符串设置 PC 端操作系统前缀
         */
        public void setPcOsPrefixesStr(String prefixesStr) {
            if (prefixesStr != null && !prefixesStr.isEmpty()) {
                this.pcOsPrefixes = Set.of(prefixesStr.split(","));
            }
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
        private String region;
    }

    @Data
    @EqualsAndHashCode(callSuper = true)
    public static class MessagePushConfig extends AliyunService{
        private boolean enable;
        private long appId;
        private String xiaomiChannel;
        private String androidActivity;
        private String androidPopupActivity;
        private String oppoMsgTemplate;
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
            if(smtpPort == null) return 587;
            return smtpPort;
        }
    }

    @Data
    public static class TenantDefaultValue{
        private Integer useLimitDays;
        private Long serviceNumberLimit;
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

    @Data
    public static class WebSocketCorsConfig{
        private Set<String> allowedOrigins = Set.of("http://localhost:*", "http://127.0.0.1:*");
    }

    @Data
    public static class CorsConfig {
        private boolean enabled = true;
        private Set<String> allowedOrigins = Set.of("http://localhost:*", "http://127.0.0.1:*");
        private String allowedMethods = "GET,POST,PUT,DELETE,OPTIONS";
        private String allowedHeaders = "*";
        private boolean allowCredentials = true;
        private long maxAge = 3600;
    }

    @Data
    public static class SecurityHeadersConfig {
        private boolean enabled = true;
        private String contentTypeOptions = "nosniff";
        private String frameOptions = "SAMEORIGIN";
        private String xssProtection = "1; mode=block";
        private String referrerPolicy = "strict-origin-when-cross-origin";
    }

    @Data
    public static class XssConfig {
        private boolean enabled = true;
        private Set<String> excludePaths;
    }

    /**
     * CSRF 防护配置。
     * 合法来源白名单复用 cors.allowed-origins，此处仅配置需要豁免来源校验的写操作接口
     * （登录、验证码、第三方回调等无有效 session 的公开接口）。
     */
    @Data
    public static class CsrfConfig {
        private boolean enabled = true;
        private Set<String> excludePaths = Set.of(
                "/sys/auth/login",
                "/sys/auth/checkCaptcha",
                "/sys/auth/sendVerifyCode",
                "/sys/auth/beginSlide",
                "/sys/auth/usbkey/challenge", // USBKey 公开挑战接口
                "/sys/auth/usbkey/login"      // USBKey 公开登录接口
        );
    }

    @Data
    public static class RateLimitConfig {
        private boolean enabled = true;
        private int defaultLimit = 100;     // 每分钟默认请求限制
        private int loginLimit = 10;        // 登录接口每分钟限制
        private int smsLimit = 1;           // 短信接口每分钟限制
        /** 只有在可信反向代理已清洗转发头时才允许使用 X-Forwarded-For。 */
        private boolean trustForwardedHeaders = false;
    }

}
