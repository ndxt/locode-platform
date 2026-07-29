package net.locode.platform.resource.transaction;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.network.HttpExecutor;
import com.centit.support.network.HttpExecutorContext;
import net.locode.platform.resource.po.DataService;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.util.Collections;
import java.util.Map;
/**
 * @author zhf
 */
public abstract class AbstractHttpContextCreator {
    private static final Logger logger = LoggerFactory.getLogger(AbstractHttpContextCreator.class);

    private AbstractHttpContextCreator() {
        throw new IllegalAccessError("Utility class");
    }

    private static void loginOpt(DataService dsDesc, HttpExecutorContext context) throws IOException {
        if (dsDesc.getExtProps() != null && dsDesc.getExtProps().get("loginUrl")!=null) {
            HttpExecutor.formPost(context,
                (String) dsDesc.getExtProps().get("loginUrl"),
                dsDesc.getExtProps(), false);
        }
    }

    static synchronized HttpExecutorContext createHttpConnect(DataService dsDesc) throws Exception {
        Map<String, Object> extProps = dsDesc.getExtProps() == null
            ? Collections.emptyMap() : dsDesc.getExtProps();
        HttpExecutorContext context =  HttpExecutorContext.create();
        CloseableHttpClient httpClient = null;

        try {
            if(BooleanBaseOpt.castObjectToBoolean(extProps.get("useSSL"), false)) {
                context.enableSSL(true);
            }
            if(BooleanBaseOpt.castObjectToBoolean(extProps.get("storeCookie"),false)) {
                context.enableCookie(true);
            }
            context.timeout(NumberBaseOpt.castObjectToInteger(extProps.get("connectTimeout"), 30000));
            httpClient = HttpExecutor.createHttpClient(context);
            context.client(httpClient);
            loginOpt(dsDesc, context);
            return context;
        } catch (Exception e) {
            if (httpClient != null) {
                try {
                    httpClient.close();
                } catch (IOException closeException) {
                    e.addSuppressed(closeException);
                }
            }
            throw e;
        }
    }

    static void closeHttpConnect(HttpExecutorContext  context)  {
       if(context.getHttpclient()!=null){
           try {
               context.getHttpclient().close();
           } catch (IOException e) {
               logger.error("关闭http连接异常:{}", e.getMessage(), e);
           }
       }
    }

}
