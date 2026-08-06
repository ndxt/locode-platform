package net.locode.platform.resource.transaction;

import co.elastic.clients.elasticsearch.ElasticsearchClient;
import com.centit.search.service.ElasticConfig;
import com.centit.search.service.ElasticsearchClientFactory;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.resource.po.DataService;

import java.net.URI;


/**
 * @author codefan@sina.com
 */
public abstract class AbstractEsClientPools {

    private AbstractEsClientPools() {
        throw new IllegalAccessError("Utility class");
    }

    public static ElasticsearchClient fetchElasticClient(DataService dsDesc) {
        ElasticConfig config = new ElasticConfig();
        String[] hostAndPort = parseHostAndPort(dsDesc);
        config.setServerHostIp(hostAndPort[0]);
        config.setServerHostPort(hostAndPort[1]);
        //env.getProperty("elasticsearch.server.cluster")
        config.setClusterName(StringBaseOpt.castObjectToString(dsDesc.getExtProp("cluster")));
        //config.setApplicationId(dsDesc.getApplicationId());
        config.setUsername(dsDesc.getUsername());
        config.setPassword(dsDesc.getClearPassword());
        //"elasticsearch.filter.minScore
        config.setMinScore(NumberBaseOpt.castObjectToFloat(dsDesc.getExtProp("minScore"), 0.5f));

        return ElasticsearchClientFactory.createClient(config);
    }

    /**
     * 解析 ES 资源地址为主机名和端口。兼容裸 {@code host:port} 与 {@code scheme://host:port}
     * 两种写法；scheme 写法缺失端口或解析失败时回退到裸切分，端口缺省取 {@code extProps.port}
     * 或默认 {@code 9200}。
     */
    static String[] parseHostAndPort(DataService dsDesc) {
        String raw = dsDesc.getServiceUrl() == null ? "" : dsDesc.getServiceUrl().trim();
        String defaultPort = StringBaseOpt.castObjectToString(dsDesc.getExtProp("port"), "9200");
        if (raw.contains("://")) {
            try {
                URI uri = URI.create(raw);
                String host = uri.getHost();
                if (host != null && !host.isBlank()) {
                    String port = uri.getPort() == -1 ? defaultPort : String.valueOf(uri.getPort());
                    return new String[]{host, port};
                }
            } catch (Exception ignore) {
                // URI 解析失败时回退到裸 host:port 切分
            }
        }
        String[] parts = raw.split(":");
        String host = parts[0];
        String port = parts.length > 1 ? parts[1] : defaultPort;
        return new String[]{host, port};
    }

}
