package net.locode.platform.resource.transaction;

import com.centit.search.service.ESServerConfig;
import com.centit.search.service.IndexerSearcherFactory;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.resource.po.ResourceInfo;
import org.apache.commons.pool2.impl.GenericObjectPool;
import org.elasticsearch.client.RestHighLevelClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;


/**
 * @author codefan@sina.com
 */
public abstract class AbstractEsClientPools {
    private static final Logger logger = LoggerFactory.getLogger(AbstractEsClientPools.class);


    private AbstractEsClientPools() {
        throw new IllegalAccessError("Utility class");
    }

    private static synchronized GenericObjectPool<RestHighLevelClient> fetchClientPool(ResourceInfo dsDesc, boolean createNew) {
        ESServerConfig config = new ESServerConfig();
        String[] hostAndIp = dsDesc.getResourceUrl().split(":");
        config.setServerHostIp(hostAndIp[0]);
        if(hostAndIp.length>1) {
            config.setServerHostPort(hostAndIp[1]);//env.getProperty("elasticsearch.server.port"));
        } else {// 默认端口
            String port = StringBaseOpt.castObjectToString(dsDesc.getExtProp("port"), "9200");
            config.setServerHostPort(port);
        }
        //env.getProperty("elasticsearch.server.cluster")
        config.setClusterName(StringBaseOpt.castObjectToString(dsDesc.getExtProp("cluster")));
        //config.setAppId(dsDesc.getAppId());
        config.setUsername(dsDesc.getUsername());
        config.setPassword(dsDesc.getClearPassword());
        //"elasticsearch.filter.minScore
        config.setMinScore(NumberBaseOpt.castObjectToFloat(dsDesc.getExtProp("minScore"), 0.5f));

        return IndexerSearcherFactory.obtainclientPool(config, createNew);
    }

    public static synchronized RestHighLevelClient fetchESClient(ResourceInfo dsDesc) throws Exception {
        GenericObjectPool<RestHighLevelClient> clientPool = fetchClientPool(dsDesc, true);
        return clientPool.borrowObject();
    }

    public static synchronized void returnClient(ResourceInfo dsDesc , RestHighLevelClient client) {
        GenericObjectPool<RestHighLevelClient> clientPool = fetchClientPool(dsDesc, false);
        if(clientPool!=null) {
            //client.close();
            clientPool.returnObject(client);
        }
    }
}
