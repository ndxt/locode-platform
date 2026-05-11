package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSON;
import com.centit.support.common.ObjectException;
import io.lettuce.core.api.StatefulRedisConnection;
import io.lettuce.core.api.sync.RedisCommands;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

@Service("redisReadOperation")
public class RedisReadOperation implements BizOperation {

    @Autowired
    private MetaDataCache metaDataCache;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: redisRead
     * 读取redis数据
     * databaseId : "REDIS 数据库资源ID",
     * key : "数据的key",
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 查询的数据
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String databaseId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"databaseId",  null);
        DataService redisInfo = metaDataCache.getDataService(databaseId);
        if (redisInfo == null ) {
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.redis_db_not_found", new String[]{"databaseId"}, dataOptContext.getLocale()));
        }
        String redisKey = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "key", null);
        if (StringUtils.isBlank(redisKey)){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"key"}, dataOptContext.getLocale()));
        }
        try(StatefulRedisConnection<String, String> rc = AbstractSourceConnectThreadHolder.fetchRedisConnect(redisInfo)) {
            RedisCommands<String, String> commands = rc.sync();
            String strData = commands.get(redisKey);
            if (StringUtils.isBlank(strData)) {
                return BizOptUtil.createResponseData(0, 1,
                        ObjectException.PARAMETER_NOT_CORRECT,
                        messageSource.getMessage("dde.614.parameter_not_correct", new String[]{"redisKey:"+redisKey},
                                dataOptContext.getLocale()));
            }
            bizModel.putDataSet(bizOptNode.getId(), JSON.parse(strData));
            return BizOptUtil.createResponseSuccessData(1);
        }
    }
}
