package net.locode.platform.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

import java.util.List;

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
    private SecurityConfig security; // 安全配置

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
     * 安全配置
     */
    @Data
    public static class SecurityConfig {
        private int stateExpireMinutes = 5;           // State过期时间（分钟）
        private List<String> redirectUriWhitelist;   // 重定向URI白名单
        private boolean validateRedirectUri = false;  // 是否验证重定向URI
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

    /**
     * 验证重定向URI是否在白名单中
     */
    public boolean isValidRedirectUri(String redirectUri) {
        if (security == null || !security.isValidateRedirectUri()) {
            return true; // 未启用验证，默认通过
        }
        if (redirectUri == null || redirectUri.isBlank()) {
            return true; // 空URI使用默认地址
        }
        List<String> whitelist = security.getRedirectUriWhitelist();
        if (whitelist == null || whitelist.isEmpty()) {
            return true; // 白名单为空，默认通过
        }
        // 检查是否在白名单中（支持前缀匹配）
        for (String allowed : whitelist) {
            if (redirectUri.startsWith(allowed)) {
                return true;
            }
        }
        return false;
    }
}
