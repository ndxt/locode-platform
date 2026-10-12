package net.locode.platform.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.List;
import java.util.Objects;

/**
 * 认证相关配置的统一入口，对应 application.yaml 顶层 {@code auth} 配置块。
 * 把原本散落的三个配置类（USBKey / SSO / 第三方消费级账号）整合到一处，
 * 形态参考 {@link ApplicationProperties}（顶层类 + 内部静态类）。
 *
 * <pre>
 * auth:
 *   usb-key:        # USBKey 挑战-应答登录
 *   sso:           # 企业单点登录（CAS/OIDC/SAML2，按租户用户目录启用）
 *   third-party:   # 消费级第三方账号绑定（微信/钉钉/QQ/飞书 + 扫码登录）
 * </pre>
 */
@Data
@Component
@ConfigurationProperties(AuthProperties.PREFIX)
public class AuthProperties {

    public static final String PREFIX = "auth";

    /** 仅控制普通账号和 LDAP 登录，不影响改密等操作的验证码。 */
    private LoginCaptcha loginCaptcha = new LoginCaptcha();

    @Data
    public static class LoginCaptcha {
        private boolean enabled = true;
    }

    /** USBKey 认证 */
    private UsbKey usbKey = new UsbKey();

    /** 企业单点登录（SSO） */
    private Sso sso = new Sso();

    /** 消费级第三方账号绑定（微信/钉钉/QQ/飞书） */
    private ThirdParty thirdParty = new ThirdParty();

    /** 机器对机器（M2M）认证 */
    private M2m m2m = new M2m();

    /** Locode MCP 个人访问令牌 */
    private McpToken mcpToken = new McpToken();

    /**
     * USBKey 认证配置。enabled=false 时不注册 USBKey 相关 Bean。
     */
    @Data
    public static class UsbKey {
        /** 是否启用 USBKey 认证，默认关闭 */
        private boolean enabled = false;

        /** 挑战码有效期（秒），默认 60 秒 */
        private int challengeExpireSeconds = 60;

        /** 认证强度，写入 LoginInfo.authLevel，数值越大代表凭证强度越高 */
        private int authLevel = 3;

        /**
         * 默认签名算法（java.security.Signature 算法名），如 SHA256withRSA、SHA256withECDSA。
         * 一个部署内 UKey 通常统一算法，故走配置而非每条绑定存储。SM2 需 BouncyCastle，未接入。
         */
        private String defaultAlgorithm = "SHA256withRSA";
    }

    /**
     * 单点登录(SSO)配置。协议特定的配置在各租户用户目录(TenantUserDirectory)的 extProps 中。
     */
    @Data
    public static class Sso {
        /**
         * 平台回调地址前缀，用于构造 CAS service / OIDC redirect_uri。
         * 反向代理部署下必须显式配置（如 https://platform.example.com/apis）；
         * 留空时从 authUrl 请求自动推导（scheme+host+port+contextPath）。
         */
        private String callbackBaseUrl;

        /** state 有效期（秒），用于回调后找回前端回跳地址，默认 300 秒 */
        private int stateExpireSeconds = 300;

        /** 登录成功后默认回跳地址（state 中未带 redirect 时使用） */
        private String defaultRedirectUri = "/";
    }

    /**
     * M2M client_credentials 和 JWT 配置。enabled=false 时不注册签发端点和 Bearer 过滤器。
     */
    @Data
    public static class M2m {
        /** 是否启用 M2M 认证，默认关闭 */
        private boolean enabled = false;

        /** JWT issuer */
        private String issuer = "locode";

        /** HS256 签名密钥（Base64），解码后至少 32 字节 */
        private String signingKeyBase64;

        /** access token 有效期（秒） */
        private int accessTokenSeconds = 7200;

        /** API Client 允许访问的 DDE 网关路径前缀 */
        private String resourcePathPrefix = "/dde/gateway";
    }

    /**
     * Locode MCP 用户 PAT 配置。默认关闭，不影响现有 Session 登录链路。
     */
    @Data
    public static class McpToken {
        /** 是否启用 MCP PAT，默认关闭 */
        private boolean enabled = false;

        /** 默认有效期（天） */
        private int defaultExpireDays = 90;

        /** 单个令牌允许的最大有效期（天） */
        private int maxExpireDays = 365;

        /** 每个用户允许的最大有效令牌数 */
        private int maxActiveTokens = 10;

        /** Session Redis 中的独立令牌键前缀，H2 模式不使用此配置 */
        private String redisKeyPrefix = "locode:mcp:pat:v1";

        /** 令牌过期后继续保留历史元数据的天数 */
        private int historyRetentionDays = 30;

        /** 每个用户最多保留的令牌历史条数 */
        private int maxRetainedTokens = 50;
    }

    /**
     * 消费级第三方账号配置：微信/钉钉/QQ/飞书的扫码登录与账号绑定。
     * 与企业级 SSO（{@link Sso}）的区别见 document/system/process/auth-refactor/auth-refactor-design.md 4.1.1 节。
     */
    @Data
    public static class ThirdParty {
        private PlatformConfig wx;       // 微信
        private PlatformConfig dd;       // 钉钉
        private PlatformConfig qq;       // QQ
        private PlatformConfig fs;       // 飞书
        private QrCodeConfig qrcode;     // 扫码登录
        private SecurityConfig security; // 安全

        /** 第三方平台配置 */
        @Data
        public static class PlatformConfig {
            private boolean enabled = false;
            private String appId;
            private String appSecret;
            private String redirectUri;
            private String scope;
        }

        /** 扫码登录配置 */
        @Data
        public static class QrCodeConfig {
            private boolean enabled = false;
            private String baseUrl;
            private int expireMinutes = 3;
        }

        /** 安全配置 */
        @Data
        public static class SecurityConfig {
            private int stateExpireMinutes = 5;
            private List<String> redirectUriWhitelist = List.of();
            private boolean validateRedirectUri = true;
        }

        /** 获取指定平台的配置 */
        public PlatformConfig getPlatformConfig(String platform) {
            return switch (platform) {
                case "WX" -> wx;
                case "DD" -> dd;
                case "QQ" -> qq;
                case "FS" -> fs;
                default -> null;
            };
        }

        /** 检查平台是否启用 */
        public boolean isPlatformEnabled(String platform) {
            PlatformConfig config = getPlatformConfig(platform);
            return config != null && config.isEnabled();
        }

        /**
         * 验证重定向 URI。站内相对路径始终允许；绝对 URI 必须显式开启校验，
         * 并匹配白名单中的 scheme/host/port 和路径边界。
         */
        public boolean isValidRedirectUri(String redirectUri) {
            if (redirectUri == null || redirectUri.isBlank()) {
                return false;
            }
            String value = redirectUri.trim();
            if (value.startsWith("/") && !value.startsWith("//")
                    && value.indexOf('\\') < 0
                    && value.chars().noneMatch(Character::isISOControl)) {
                return true;
            }
            if (security == null || !security.isValidateRedirectUri()) {
                return false;
            }
            List<String> whitelist = security.getRedirectUriWhitelist();
            if (whitelist == null || whitelist.isEmpty()) {
                return false;
            }
            for (String allowed : whitelist) {
                if (matchesAllowedUri(value, allowed)) {
                    return true;
                }
            }
            return false;
        }

        private boolean matchesAllowedUri(String redirectUri, String allowed) {
            if (allowed == null || allowed.isBlank()) {
                return false;
            }
            try {
                URI actual = new URI(redirectUri);
                URI expected = new URI(allowed.trim());
                if (!actual.isAbsolute() || !expected.isAbsolute()
                        || actual.getUserInfo() != null || expected.getUserInfo() != null
                        || !equalsIgnoreCase(actual.getScheme(), expected.getScheme())
                        || !equalsIgnoreCase(actual.getHost(), expected.getHost())
                        || actual.getPort() != expected.getPort()) {
                    return false;
                }
                String expectedPath = Objects.toString(expected.getPath(), "/");
                String actualPath = Objects.toString(actual.getPath(), "/");
                if ("/".equals(expectedPath)) {
                    return true;
                }
                return actualPath.equals(expectedPath)
                        || (expectedPath.endsWith("/") && actualPath.startsWith(expectedPath));
            } catch (URISyntaxException e) {
                return false;
            }
        }

        private boolean equalsIgnoreCase(String left, String right) {
            return left != null && right != null && left.equalsIgnoreCase(right);
        }
    }
}
