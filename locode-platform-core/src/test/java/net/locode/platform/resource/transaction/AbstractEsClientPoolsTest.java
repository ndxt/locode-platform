package net.locode.platform.resource.transaction;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.resource.po.DataService;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;

/**
 * ES 资源地址解析（I-2）：验证 {@code host:port} 与 {@code scheme://host:port} 均能正确解析，
 * 避免帮助文档示例（带 scheme）与旧解析逻辑（裸 split）不一致导致连接失败。
 */
class AbstractEsClientPoolsTest {

    @Test
    void bareHostAndPortParsedAsIs() {
        assertArrayEquals(new String[]{"es.host", "9201"},
            AbstractEsClientPools.parseHostAndPort(service("es.host:9201", null)));
    }

    @Test
    void bareHostUsesDefaultPort() {
        assertArrayEquals(new String[]{"es.host", "9200"},
            AbstractEsClientPools.parseHostAndPort(service("es.host", null)));
    }

    @Test
    void bareHostUsesExtPropsPort() {
        assertArrayEquals(new String[]{"es.host", "9300"},
            AbstractEsClientPools.parseHostAndPort(service("es.host", "9300")));
    }

    @Test
    void httpSchemeStripsSchemeAndKeepsPort() {
        assertArrayEquals(new String[]{"es.host", "9200"},
            AbstractEsClientPools.parseHostAndPort(service("http://es.host:9200", null)));
    }

    @Test
    void httpsSchemeWithCustomPort() {
        assertArrayEquals(new String[]{"es.host", "9243"},
            AbstractEsClientPools.parseHostAndPort(service("https://es.host:9243", null)));
    }

    @Test
    void schemeWithoutPortFallsBackToDefault() {
        assertArrayEquals(new String[]{"es.host", "9200"},
            AbstractEsClientPools.parseHostAndPort(service("http://es.host", null)));
    }

    @Test
    void schemeWithoutPortHonoursExtPropsPort() {
        assertArrayEquals(new String[]{"es.host", "9300"},
            AbstractEsClientPools.parseHostAndPort(service("https://es.host", "9300")));
    }

    private static DataService service(String url, String extPort) {
        DataService ds = new DataService();
        ds.setServiceUrl(url);
        JSONObject ext = new JSONObject();
        if (extPort != null) {
            ext.put("port", extPort);
        }
        ds.setExtProps(ext);
        return ds;
    }
}
