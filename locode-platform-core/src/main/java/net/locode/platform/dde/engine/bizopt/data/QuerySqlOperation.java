package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.utils.DatabaseAccess;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.utils.QueryAndNamedParams;
import com.centit.support.database.utils.QueryUtils;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.CallApiLogDetail;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.ResourceInfo;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.sql.Connection;
import java.util.List;
import java.util.Map;

@Service("querySqlOperation")
public class QuerySqlOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(QuerySqlOperation.class);

    @Autowired
    private DataScopePowerManager dataScopePowerManager;

    @Autowired
    private MetaDataCache metaDataCache;
    
    @Autowired
    private MessageSource messageSource;

    /**
     * type: sqlQuery
     * 使用sql查询数据库
     * databaseId : "数据库资源ID",
     * querySql : "查询SQL： 参数驱动sql，字符串 ",
     * firstRowAsObject : "true | false 仅返回首行， 返回的是对象， 否则返回列表",
     * isPaging : "true|false, 是否分页",
     * isReturnPageInfo : "true|false, 是否返回分页信息， 如果返回分页信息，列表将放在objList属性中，分页信息在pageDesc属性中",
     * isAppendRequestParams: "true|false, 是否添加请求参数",
     * queryParams:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "请求参数名"，
     *        value: "express-string; 请求参数值",
     *      }
     *    ]
     *}，
     * extraFilters:{ // 这个是额外的过滤条件， 一般使用不到可以暂不实现
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "过滤参数与条件"，
     *        value: "过滤语句",
     *      }
     *    ]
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
        String databaseCode = bizOptNode.getStringParam(varTrans,"databaseId",  null);
        String querySql = bizOptNode.getStringParam(varTrans, "querySql", null);
        if(StringUtils.isBlank(databaseCode) || StringUtils.isBlank(querySql)){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new String[]{"databaseCode or querySql"}, dataOptContext.getLocale()));
        }
        boolean isPaging = bizOptNode.getBooleanParam(varTrans, "isPaging", false);
        Map<String, Object> queryParams = bizOptNode.getMapParam(varTrans, "queryParams");
        Map<String, Object> extraFilters = bizOptNode.getMapParam(varTrans, "extraFilters");

        if (extraFilters != null && !extraFilters.isEmpty()) {
            String extendSql = " and " + GeneralJsonObjectDao.buildFilterSql(null, null, extraFilters);
            querySql = querySql.replaceAll("\\{condition}", extendSql);
            logger.info(querySql);
            queryParams = CollectionsOpt.unionTwoMap(queryParams, extraFilters);
        }
        if(bizOptNode.getBooleanParam(varTrans, "isAppendRequestParams", false)) {
            Object requestParams = bizModel.getStackData(ConstantValue.REQUEST_PARAMS_TAG);
            queryParams = CollectionsOpt.unionTwoMap(queryParams, CollectionsOpt.objectToMap(requestParams));
        }
        if(isPaging){
            boolean isReturnPageInfo = bizOptNode.getBooleanParam(varTrans, "isReturnPageInfo", false);
            LeftRightPair<PageDesc, JSONArray> result =
                        queryDatabase(databaseCode, querySql, queryParams, true, isReturnPageInfo, bizOptNode,dataOptContext);
            if(isReturnPageInfo){
                JSONObject jsonObj = new JSONObject();
                jsonObj.put(PageQueryResult.OBJECT_LIST_LABEL, result.getRight());
                jsonObj.put(PageQueryResult.PAGE_INFO_LABEL, result.getLeft());
                bizModel.putDataSet(bizOptNode.getId(), jsonObj);
            }else{
                bizModel.putDataSet(bizOptNode.getId(), result.getRight());
            }
            return BizOptUtil.createResponseSuccessData(DataSetOptUtil.fetchDataSize(result.getRight()));
        }else{
            boolean firstRowAsObject = bizOptNode.getBooleanParam(varTrans, "firstRowAsObject", false);
            LeftRightPair<PageDesc, JSONArray> result =
                    queryDatabase(databaseCode, querySql, queryParams, false, false, bizOptNode,dataOptContext);
            if(firstRowAsObject){
                if(!result.getRight().isEmpty()) {
                    bizModel.putDataSet(bizOptNode.getId(), result.getRight().get(0));
                    return BizOptUtil.createResponseSuccessData(1);
                }
                return BizOptUtil.createResponseSuccessData(0);
            }else{
                bizModel.putDataSet(bizOptNode.getId(), result.getRight());
                return BizOptUtil.createResponseSuccessData(DataSetOptUtil.fetchDataSize(result.getRight()));
            }
        }
    }

    private LeftRightPair<PageDesc, JSONArray>
            queryDatabase(final String databaseCode, final String sqlSen, final Map<String, Object> params,
                          final boolean isPaging, final boolean isReturnPageInfo,
                         final OptNode bizOptNode, final DataOptContext dataOptContext) throws Exception {

        ResourceInfo databaseInfo = metaDataCache.getResourceInfo(databaseCode);
        Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
        UserInfo userDetails = dataOptContext.getCurrentUser();
        String topUnit = dataOptContext.fetchTopUnit();
        QueryAndNamedParams qap = null;
        if (userDetails != null) {
            List<String> filters = dataScopePowerManager.listUserDataFiltersByApiId(topUnit,
                    userDetails.getUserCode(), dataOptContext.getOptApiInfo().getOptApiId());
            if (filters != null) {
                DataPowerFilter dataPowerFilter = dataScopePowerManager.createUserDataPowerFilter(userDetails, topUnit,
                        dataOptContext.getOptApiInfo().getApplicationId());
                dataPowerFilter.addSourceData(params);
                qap = dataPowerFilter.translateQuery(sqlSen, filters);
            }
        }
        if(qap == null){
            qap = QueryUtils.translateQuery(sqlSen, params);
        }
        //debug模式下，添加日志，显示sql语句
        if(ConstantValue.RUN_TYPE_DEBUG.equals(dataOptContext.getRunType()) ||
                (ConstantValue.LOGLEVEL_CHECK_DEBUG & dataOptContext.getLogLevel()) != 0){
            CallApiLogDetail detailLog = BizOptUtil.createLogDetail(bizOptNode, dataOptContext);
            detailLog.setLogInfo(qap.toString());
        }
        Map<String, Object> paramsMap = CollectionsOpt.unionTwoMap(qap.getParams(), params);
        // 添加分页查询属性
        if(isPaging){
            int pn = NumberBaseOpt.castObjectToInteger(paramsMap.get("pageNo"),1);
            int ps = NumberBaseOpt.castObjectToInteger(paramsMap.get("pageSize"),20);
            PageDesc pageDesc = new PageDesc(pn, ps);

            String pagingSql = ps < 1 ? qap.getQuery() :
                    QueryUtils.buildLimitQuerySQL(qap.getQuery(), pageDesc.getRowStart(), pageDesc.getPageSize(),
                            false, databaseInfo.getDBType());

            JSONArray jsonArray = DatabaseAccess.findObjectsByNamedSqlAsJSON(conn, pagingSql, paramsMap);
            int resSize = jsonArray == null ? 0 : jsonArray.size();
            if(isReturnPageInfo) {
                // 分页，并且不是最后一页
                if (ps > 0 && resSize == ps) {
                    String sGetCountSql = QueryUtils.buildGetCountSQL(qap.getQuery());
                    Object obj = DatabaseAccess.getScalarObjectQuery(conn, sGetCountSql, paramsMap);
                    pageDesc.setTotalRows(NumberBaseOpt.castObjectToInteger(obj));
                } else {
                    if (ps > 0) { // 最后一页
                        pageDesc.setTotalRows((pn - 1) * ps + resSize);
                    } else { //错误的分页数据
                        pageDesc.setTotalRows(resSize);
                    }
                }
            }
            return LeftRightPair.of(pageDesc, jsonArray);
        } else {
            JSONArray jsonArray = DatabaseAccess.findObjectsByNamedSqlAsJSON(conn, qap.getQuery(), paramsMap);
            return LeftRightPair.of(PageDesc.createNotPaging(), jsonArray);
        }
    }

}
