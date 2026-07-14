package net.locode.platform.system.sso;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Test;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 验证 {@link OidcProtocolAdapter} 的 URL 构造与响应解析（纯函数，不依赖真实 IdP）。
 */
class OidcProtocolAdapterTest {

    private final OidcProtocolAdapter adapter = new OidcProtocolAdapter();

    private static JSONObject standardConfig() {
        JSONObject config = new JSONObject();
        config.put("authorizationEndpoint", "https://idp.example.com/oauth2/authorize");
        config.put("tokenEndpoint", "https://idp.example.com/oauth2/token");
        config.put("userInfoEndpoint", "https://idp.example.com/oauth2/userinfo");
        config.put("clientId", "cid");
        config.put("clientSecret", "csec");
        return config;
    }

    @Test
    void buildAuthUrl_containsRequiredParams() {
        String authUrl = adapter.buildAuthUrl(standardConfig(),
                "https://app.example.com/apis/sys/sso/callback/DIR1?state=ST", "ST");

        assertTrue(authUrl.startsWith("https://idp.example.com/oauth2/authorize?"));
        assertTrue(authUrl.contains("response_type=code"));
        assertTrue(authUrl.contains("client_id=cid"));
        assertTrue(authUrl.contains("state=ST"));
        // redirect_uri 被 URL 编码
        assertTrue(authUrl.contains("redirect_uri="));
    }

    @Test
    void buildAuthUrl_missingEndpointThrows() {
        JSONObject config = standardConfig();
        config.remove("authorizationEndpoint");
        assertThrows(ObjectException.class,
                () -> adapter.buildAuthUrl(config, "https://app/cb?state=ST", "ST"));
    }

    @Test
    void extractAccessToken_readsField() {
        assertEquals("abc123", OidcProtocolAdapter.extractAccessToken(
                "{\"access_token\":\"abc123\",\"token_type\":\"Bearer\",\"expires_in\":3600}"));
    }

    @Test
    void extractAccessToken_missingReturnsNull() {
        assertNull(OidcProtocolAdapter.extractAccessToken("{\"error\":\"invalid_grant\"}"));
    }

    @Test
    void parseUserInfo_standardOidcFields() {
        JSONObject userinfo = new JSONObject();
        userinfo.put("sub", "u-1001");
        userinfo.put("preferred_username", "alice");
        userinfo.put("name", "Alice Smith");
        userinfo.put("email", "alice@example.com");
        userinfo.put("phone_number", "13800000000");

        SsoUserPrincipal principal = OidcProtocolAdapter.parseUserInfo(userinfo.toJSONString(), standardConfig());

        assertEquals("u-1001", principal.getSubject());
        assertEquals("alice", principal.getUsername());
        assertEquals("Alice Smith", principal.getDisplayName());
        assertEquals("alice@example.com", principal.getEmail());
        assertEquals("13800000000", principal.getMobile());
    }

    @Test
    void parseUserInfo_customFieldsForVendorLikeWeCom() {
        // 模拟企业微信/钉钉风格：subject=userid、昵称 nick、无标准 OIDC 字段
        JSONObject userinfo = new JSONObject();
        userinfo.put("userid", "zhangsan");
        userinfo.put("name", "张三");

        JSONObject config = standardConfig();
        config.put("subjectField", "userid");
        config.put("usernameField", "userid");
        config.put("displayNameField", "name");

        SsoUserPrincipal principal = OidcProtocolAdapter.parseUserInfo(userinfo.toJSONString(), config);
        assertEquals("zhangsan", principal.getSubject());
        assertEquals("zhangsan", principal.getUsername());
        assertEquals("张三", principal.getDisplayName());
        assertNull(principal.getEmail());
    }

    @Test
    void parseUserInfo_missingSubjectThrows() {
        JSONObject userinfo = new JSONObject();
        userinfo.put("name", "Alice"); // 无 sub
        ObjectException ex = assertThrows(ObjectException.class,
                () -> OidcProtocolAdapter.parseUserInfo(userinfo.toJSONString(), standardConfig()));
        assertNotNull(ex.getMessage());
    }

    @Test
    void buildAuthUrl_scopeDefaultsWhenBlank() {
        JSONObject config = standardConfig();
        // 不设 scope，应使用默认 openid profile
        String authUrl = adapter.buildAuthUrl(config, "https://app/cb?state=ST", "ST");
        String decoded = URLDecoder.decode(authUrl, StandardCharsets.UTF_8);
        assertTrue(decoded.contains("scope=openid profile"));
    }
}
