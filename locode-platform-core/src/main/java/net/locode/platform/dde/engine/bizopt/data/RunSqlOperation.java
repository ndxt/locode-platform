package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.database.utils.DatabaseAccess;
import com.centit.support.database.utils.QueryAndNamedParams;
import com.centit.support.database.utils.QueryAndParams;
import com.centit.support.database.utils.QueryUtils;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.sql.Connection;
import java.util.Map;

@Service("runSqlOperation")
public class RunSqlOperation implements BizOperation {

    @Autowired
    private MetaDataCache metaDataCache;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: sqlRun
     * 运行sql语句，可以是delete、update、insert、 merge 或者 存储过程
     * databaseId : "数据库资源ID",
     * runSql : "查询SQL 语句，字符串, 当 isBatch = false 这个可以是 参数驱动sql",
     * isBatch: "true|false, 是否是批量数据",
     * isAppendRequestParams: "true|false, 是否添加请求参数 isBatch = false，只有不是批量时有效",
     * runParams:{ // 可以是数组 isBatch = true ，也可以是对象 isBatch = false
     *}，
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String databaseCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"databaseId",  null);
        String runSql = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "runSql", null);
        if(StringUtils.isBlank(databaseCode) || StringUtils.isBlank(runSql)){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"databaseId or runSql"}, dataOptContext.getLocale()));
        }
        if(OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isBatch", false)) {
            JSONArray queryParams = OptNodeParamUtil.getArrayParam(bizOptNode, varTrans, "runParams");
            if(queryParams==null || queryParams.isEmpty()){
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.701.field_is_blank", new String[]{"runParams"}, dataOptContext.getLocale()));
            }
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect( metaDataCache.getDataService(databaseCode));
            int count = 0;
            for(Object object : queryParams){
                count += DatabaseAccess.doExecuteNamedSql(conn, runSql, CollectionsOpt.objectToMap( object));
            }
            bizModel.putDataSet(bizOptNode.getId(), runSql);
            return BizOptUtil.createResponseSuccessData(count);
        } else {
            Map<String, Object> queryParams = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "runParams");
            if (OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isAppendRequestParams", false)) {
                Object requestParams = bizModel.getStackData(ConstantValue.REQUEST_PARAMS_TAG);
                queryParams = CollectionsOpt.unionTwoMap(queryParams, CollectionsOpt.objectToMap(requestParams));
            }
            if(queryParams==null || queryParams.isEmpty()){
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.701.field_is_blank", new String[]{"runParams"}, dataOptContext.getLocale()));
            }
            QueryAndNamedParams qap = QueryUtils.translateQuery(runSql, queryParams);
            Map<String, Object> executeParams = CollectionsOpt.unionTwoMap(qap.getParams(), queryParams);
            QueryAndNamedParams executeQap = new QueryAndNamedParams(qap.getQuery(), executeParams);
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect( metaDataCache.getDataService(databaseCode));
            QueryAndParams q = QueryAndParams.createFromQueryAndNamedParams(executeQap);
            bizModel.putDataSet(bizOptNode.getId(), executeQap);
            int count = DatabaseAccess.doExecuteSql(conn, q.getQuery(), q.getParams());
            return BizOptUtil.createResponseSuccessData(count);
        }
    }
}
