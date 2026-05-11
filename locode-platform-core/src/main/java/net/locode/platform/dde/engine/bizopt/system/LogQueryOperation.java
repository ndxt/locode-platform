package net.locode.platform.dde.engine.bizopt.system;

import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogWriter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * type: logQuery
     * 日志查询组件
 * 查询当前租户的操作日志
 * @author codefan@sina.com
 */
@Service("logQueryOperation")
public class LogQueryOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(LogQueryOperation.class);

    @Autowired
    private OperationLogWriter optLogManager;

    /**
     * 日志查询操作
     * queryParams: {//日志查询过滤条件
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "属性名 支持 _lk ，_in 等后缀，默认 _eq"，
     *        value: "过滤条件",
     *      }
     *    ]
     * }，
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 分页查询结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        //String moduleId = dataOptContext.getOptApiInfo().getModuleId();
        Map<String, Object> queryParams = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "queryParams");
        if(queryParams == null){
            queryParams = new HashMap<>();
        }
        String topUnt = dataOptContext.fetchTopUnit();
        int pageNo = NumberBaseOpt.castObjectToInteger(queryParams.get("pageNo"), 1);
        int pageSize = NumberBaseOpt.castObjectToInteger(queryParams.get("pageSize"), 20);

        List<OperationLog> operationLogs = optLogManager.listOptLog(topUnt, queryParams, pageNo, pageSize);
        int count = optLogManager.countOptLog(topUnt, queryParams);

        PageQueryResult<OperationLog> result = PageQueryResult.createResult(operationLogs,
                new PageDesc(pageNo, pageSize, count));
        bizModel.putDataSet(bizOptNode.getId(), result);
        logger.debug("Query operation logs: topUnit={}, count={}", topUnt, count);

        return BizOptUtil.createResponseSuccessData(count);
    }

}
