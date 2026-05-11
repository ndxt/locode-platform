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

@Service("redisWriteOperation")
public class RedisWriteOperation implements BizOperation {
    @Autowired
    private MetaDataCache metaDataCache;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: redisWrite
     * 写入redis数据
     * databaseId : "REDIS 数据库资源ID",
     * key : "数据的key",
     * expireTime: "数据有效期",
     * expireTimeUnit : "数据有效期单位，可选值：秒（S） | 分钟（M） | 小时（H） | 天（D） | 用不过期（N）",
     * data:{ //"主键关键字名 optType = insert | update | merge 时有效",
     *    "__type__": "template",
     *    "value": "any"
     *}，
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

        long expireTime = OptNodeParamUtil.getLongParam(bizOptNode, varTrans, "expireTime", 30L);
        String expireTimeUnit = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "expireTimeUnit", "D");
        Object writeData = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        if (writeData == null)
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found", null, dataOptContext.getLocale()));

        try(StatefulRedisConnection<String, String> rc = AbstractSourceConnectThreadHolder.fetchRedisConnect(redisInfo)) {
            RedisCommands<String, String> commands = rc.sync();
            commands.set(redisKey, JSON.toJSONString(writeData));
            //按分
            switch (expireTimeUnit){
                case "S":
                    commands.expire(redisKey, expireTime);
                    break;
                case "M":
                    commands.expire(redisKey, expireTime * 60);
                    break;
                    //按小时
                case "H":
                    commands.expire(redisKey, expireTime * 3600);
                    break;
                    //按天
                case "D":
                    commands.expire(redisKey, expireTime * 24 * 3600);
                    break;
            }
            return BizOptUtil.createResponseSuccessData(1);
        }
    }
}
