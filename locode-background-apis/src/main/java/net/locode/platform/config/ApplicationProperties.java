package net.locode.platform.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@ConfigurationProperties(ApplicationProperties.PREFIX)
@Data
public class ApplicationProperties {
    public static final String PREFIX = "training";

    private AppConfig app;
    private JdbcConfig jdbc;
    private RedisConfig redis;
    private SessionConfig session;
    private AliyunService aliyunService;
    private EmailService emailService;
    private AiService aiService;
    private PaymentConfig paymentConfig;

    @Data
    public static class AppConfig{
        private String home;
        private String builder;
        private String exeExtName;
        private String ojServerUrl;
        private String ojCompiler;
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

    @Data
    public static class PaymentConfig {
        private AlipayConfig alipay;
        private WechatConfig wechat;

        @Data
        public static class AlipayConfig {
            private String appId;
            private String privateKey;
            private String publicKey;
            private String gatewayUrl;
            private String charset;
            private String signType;
            private String format;
            private String notifyUrl;
            private String returnUrl;

            public String getGatewayUrl(){
                if(gatewayUrl == null) return "https://openapi.alipay.com/gateway.do";
                return gatewayUrl;
            }

            public String getCharset(){
                if(charset == null) return "UTF-8";
                return charset;
            }

            public String getSignType(){
                if(signType == null) return "RSA2";
                return signType;
            }

            public String getFormat(){
                if(format == null) return "json";
                return format;
            }
        }

        @Data
        public static class WechatConfig {
            private String appId;
            private String mchId;
            private String apiV3Key;
            private String privateKeyPath;
            private String merchantSerialNumber;
            private String notifyUrl;

            public String getPrivateKeyPath(){
                if(privateKeyPath == null) return "classpath:cert/wechat_private_key.pem";
                return privateKeyPath;
            }
        }
    }
}
