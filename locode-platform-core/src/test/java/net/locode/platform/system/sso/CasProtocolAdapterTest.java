package net.locode.platform.system.sso;

import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * 验证 {@link CasProtocolAdapter} 的 CAS p3 响应解析与 URL 构造。
 * 只测纯函数（parsePrincipal / buildAuthUrl），不依赖真实 CAS 服务器。
 */
class CasProtocolAdapterTest {

    private final CasProtocolAdapter adapter = new CasProtocolAdapter();

    @Test
    void parsePrincipal_successWithAttributes() {
        String json = "{\"serviceResponse\":{\"authenticationSuccess\":{"
                + "\"user\":\"alice\","
                + "\"attributes\":{\"mail\":\"alice@example.com\",\"displayName\":\"Alice\",\"mobile\":\"13800000000\"}"
                + "}}}";
        SsoUserPrincipal principal = CasProtocolAdapter.parsePrincipal(json);

        assertEquals("alice", principal.getSubject());
        assertEquals("alice", principal.getUsername());
        assertEquals("alice@example.com", principal.getEmail());
        assertEquals("Alice", principal.getDisplayName());
        assertEquals("13800000000", principal.getMobile());
        assertEquals("Alice", principal.getRawAttributes().get("displayName"));
    }

    @Test
    void parsePrincipal_successWithoutAttributes() {
        String json = "{\"serviceResponse\":{\"authenticationSuccess\":{\"user\":\"bob\"}}}";
        SsoUserPrincipal principal = CasProtocolAdapter.parsePrincipal(json);
        assertEquals("bob", principal.getSubject());
        assertNull(principal.getEmail());
        assertTrue(principal.getRawAttributes().isEmpty());
    }

    @Test
    void parsePrincipal_failureThrows() {
        String json = "{\"serviceResponse\":{\"authenticationFailure\":{\"code\":\"INVALID_TICKET\",\"description\":\"Ticket not recognized\"}}}";
        ObjectException ex = assertThrows(ObjectException.class, () -> CasProtocolAdapter.parsePrincipal(json));
        assertNotNull(ex.getMessage());
    }

    @Test
    void parsePrincipal_malformedThrows() {
        assertThrows(Exception.class, () -> CasProtocolAdapter.parsePrincipal("not json"));
    }

    @Test
    void buildAuthUrl_encodesServiceUrl() {
        com.alibaba.fastjson2.JSONObject config = new com.alibaba.fastjson2.JSONObject();
        config.put("casServerUrl", "https://cas.example.com/cas/");
        String serviceUrl = "http://host/apis/sys/sso/callback/DIR1?state=ST";

        String authUrl = adapter.buildAuthUrl(config, serviceUrl, "ST");

        assertTrue(authUrl.startsWith("https://cas.example.com/cas/login?service="));
        // casServerUrl 末尾斜杠被去掉；serviceUrl 被 URL 编码
        assertTrue(authUrl.contains("callback%2FDIR1"));
    }

    @Test
    void buildAuthUrl_missingCasServerUrlThrows() {
        com.alibaba.fastjson2.JSONObject config = new com.alibaba.fastjson2.JSONObject();
        assertThrows(ObjectException.class,
                () -> adapter.buildAuthUrl(config, "http://host/apis/sys/sso/callback/DIR1?state=ST", "ST"));
    }
}
