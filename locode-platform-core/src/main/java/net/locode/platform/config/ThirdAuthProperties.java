package net.locode.platform.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

/**
 * 第三方认证配置
 */
@Data
@Configuration
@ConfigurationProperties(ThirdAuthProperties.PREFIX)
public class ThirdAuthProperties {
    public static final String PREFIX = "third.auth";

    private PlatformConfig wx;   // 微信配置
    private PlatformConfig dd;   // 钉钉配置
    private PlatformConfig qq;   // QQ配置
    private PlatformConfig fs;   // 飞书配置
    private QrCodeConfig qrcode; // 扫码登录配置

    /**
     * 第三方平台配置
     */
    @Data
    public static class PlatformConfig {
        private boolean enabled = false;  // 是否启用
        private String appId;             // 应用ID
        private String appSecret;         // 应用密钥
        private String redirectUri;       // 回调地址
        private String scope;             // 授权范围
    }

    /**
     * 扫码登录配置
     */
    @Data
    public static class QrCodeConfig {
        private String baseUrl;           // 二维码内容基础URL
        private int expireMinutes = 3;    // 二维码过期时间（分钟）
    }

    /**
     * 获取指定平台的配置
     */
    public PlatformConfig getPlatformConfig(String platform) {
        return switch (platform) {
            case "WX" -> wx;
            case "DD" -> dd;
            case "QQ" -> qq;
            case "FS" -> fs;
            default -> null;
        };
    }

    /**
     * 检查平台是否启用
     */
    public boolean isPlatformEnabled(String platform) {
        PlatformConfig config = getPlatformConfig(platform);
        return config != null && config.isEnabled();
    }
}
