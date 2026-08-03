package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.database.utils.ParamsDrivenSQL;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.utils.QueryAndNamedParams;
import com.centit.support.database.utils.QueryUtils;
import com.centit.support.common.ObjectException;
import com.centit.support.security.DesensitizeOptUtils;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.dde.utils.MetaRelationPathUtil;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.DictionaryMapUtils;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaObjectService;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;


/**
 * type: query
     * 元数据查询组件
 */
@Service("metadataQueryOperation")
public class MetadataQueryOperation implements BizOperation {
    public static final String ALGORITHM_VERSION = "metadata-query-v1";

    @Autowired
    private MetaObjectService metaObjectService;

    @Autowired
    private DataScopePowerManager dataScopePowerManager;

    @Autowired
    private MetaDataCache metaDataCache;

    /**
     * 根据元数据查询数据库
     * databaseId : "数据库资源ID",
     * tableId : "元数据表ID",
     * queryType : "查询类别： get | list ",
     * desensitize :"true|false, 结果是否脱敏处理",
     * withChildrenDeep : "级联查询深度，queryType = get",
     * relations : ["items", "items.details"]，queryType=get 时按精确关系路径级联；与显式配置的
     *     withChildrenDeep 互斥，relations=[] 只查询根对象，queryType=list 不级联；路径在访问
     *     数据库前校验关系存在、深度/数量、循环和读取权限，
     * pageNo : "页码",
     * pageSize : "每页记录数",
     * sort : "排序字段",
     * order : "排序方向",
     * isReturnPageInfo: "true|false, 是否返回分页数据 queryType = list",
     * isAppendRequestParams: "true|false, 是否添加请求参数",
     * queryParams:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "请求参数名"，
     *        value: "express-string; 请求参数值",
     *      }
     *    ]
     *}
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 查询的数据
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        dataOptContext.recordCurrentInputCount(0);
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String tableId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"tableId",  null);
        Map<String, Object> queryParams = normalizeQueryParams(
            OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "queryParams"));
        if(OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isAppendRequestParams", false)){
            Object requestParams = bizModel.getStackData(ConstantValue.REQUEST_PARAMS_TAG);
            queryParams = normalizeQueryParams(
                CollectionsOpt.unionTwoMap(queryParams, CollectionsOpt.objectToMap(requestParams)));
        }
        String queryType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "queryType", "get");
        boolean desensitize = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "desensitize", false);
        boolean relationsConfigured = bizOptNode.getCallParams() != null
            && bizOptNode.getCallParams().containsKey("relations");
        List<String> relationPaths = null;
        try {
            if (relationsConfigured) {
                relationPaths = MetaRelationPathUtil.normalize(
                    OptNodeParamUtil.getParam(bizOptNode, varTrans, "relations"));
                MetaRelationPathUtil.validate(metaDataCache, tableId,
                    relationPaths == null ? List.of() : relationPaths);
            }
        } catch (IllegalArgumentException invalidRelations) {
            return ResponseData.makeErrorMessage(ObjectException.PARAMETER_NOT_CORRECT,
                invalidRelations.getMessage());
        }
        if (relationsConfigured && bizOptNode.getCallParams().containsKey("withChildrenDeep")) {
            return ResponseData.makeErrorMessage(ObjectException.PARAMETER_NOT_CORRECT,
                "withChildrenDeep 与 relations 不能同时配置");
        }
        String topUnit = dataOptContext.fetchTopUnit();
        switch (queryType){
            case "list": {//查询列表
                if (relationPaths != null && !relationPaths.isEmpty()) {
                    return ResponseData.makeErrorMessage(ObjectException.PARAMETER_NOT_CORRECT,
                        "queryType=list 不支持 relations 级联查询");
                }
                boolean isReturnPageInfo = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isReturnPageInfo",false);
                UserInfo userDetails = dataOptContext.getCurrentUser();
                String extFilter = null;
                Map<String, Object> filterParams = new HashMap<>(queryParams);
                filterParams.remove("pageNo");
                filterParams.remove("pageSize");
                putConfiguredQueryParam(bizOptNode, varTrans, filterParams, "sort");
                putConfiguredQueryParam(bizOptNode, varTrans, filterParams, "order");
                if (userDetails != null) {
                    String currentUserCode = userDetails.getUserCode();
                    List<String> filters = dataScopePowerManager.listUserDataFiltersByApiId(topUnit,
                            currentUserCode, dataOptContext.getOptApiInfo().getOptApiId());

                    if (filters != null) {
                        MetaTable table = metaDataCache.getTableInfo(tableId);
                        DataPowerFilter dataPowerFilter = dataScopePowerManager.createUserDataPowerFilter(userDetails, topUnit,
                                dataOptContext.getOptApiInfo().getApplicationId());

                        dataPowerFilter.addSourceData(filterParams);
                        Map<String, String> tableAlias = new HashMap<>(3);
                        tableAlias.put(table.getTableName(), "");
                        QueryAndNamedParams qap = dataPowerFilter.translateQueryFilter(tableAlias, filters);
                        if (qap != null) {
                            filterParams.putAll(qap.getParams());
                            extFilter = qap.getQuery();
                        }
                    }
                }
                PageDesc pageDesc = new PageDesc();
                Integer pageNo = resolvePageParam(bizOptNode, varTrans, queryParams, "pageNo");
                if (pageNo != null) {
                    pageDesc.setPageNo(pageNo);
                }
                Integer pageSize = resolvePageParam(bizOptNode, varTrans, queryParams, "pageSize");
                if (pageSize != null) {
                    pageDesc.setPageSize(pageSize);
                }

                int requestedPageSize = pageDesc.getPageSize();
                pageDesc.setPageSize(limitPageSize(requestedPageSize, dataOptContext));
                JSONArray jsonArray = metaObjectService.pageQueryObjects(tableId, extFilter, filterParams, null,
                    pageDesc, effectiveTimeout(bizOptNode, varTrans, dataOptContext), isReturnPageInfo);
                pageDesc.setPageSize(requestedPageSize);
                //添加数据字典映射
                jsonArray = DictionaryMapUtils.mapJsonArray(topUnit, jsonArray, metaObjectService.fetchDictionaryMapColumns(tableId));
                // 脱敏操作
                if (desensitize) {
                    MetaTable table = metaDataCache.getTableInfo(tableId);
                    DesensitizeOptUtils.desensitize(jsonArray, table.fetchDesensitizeOpt());
                }

                if (isReturnPageInfo) {
                    PageQueryResult<Object> result = PageQueryResult.createResult(jsonArray, pageDesc);
                    dataOptContext.recordCurrentTruncated(pageDesc.getTotalRows() >= 0
                        && pageDesc.getTotalRows() > pageDesc.getRowStart() + jsonArray.size());
                    dataOptContext.checkOutputForPublication(result, jsonArray.size());
                    bizModel.putDataSet(bizOptNode.getId(), result);//返回带分页的数据
                } else {
                    //返回接口元数数据，不含分页信息
                    if (requestedPageSize > 0 && jsonArray.size() < requestedPageSize) {
                        dataOptContext.recordCurrentTruncated(false);
                    }
                    dataOptContext.checkOutputForPublication(jsonArray, jsonArray.size());
                    bizModel.putDataSet(bizOptNode.getId(), jsonArray);
                }
                return BizOptUtil.createResponseSuccessData(jsonArray.size());
            }
            case "get":
            default: {//查看对象，返回一个记录
                int withChildrenDeep = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "withChildrenDeep", 1);
                long timeout = effectiveTimeout(bizOptNode, varTrans, dataOptContext);
                Map<String, Object> data = relationsConfigured
                    ? metaObjectService.getObjectWithRelations(tableId, queryParams, relationPaths, timeout)
                    : metaObjectService.getObjectWithChildren(tableId, queryParams, withChildrenDeep, timeout);
                // 添加数据字典映射
                data = DictionaryMapUtils.mapJsonObject(topUnit, data, metaObjectService.fetchDictionaryMapColumns(tableId));
                // 脱敏操作
                if (desensitize) {
                    MetaTable table = metaDataCache.getTableInfo(tableId);
                    DesensitizeOptUtils.desensitize(data, table.fetchDesensitizeOpt());
                }
                dataOptContext.recordCurrentTruncated(false);
                dataOptContext.checkOutputForPublication(data, data == null ? 0 : 1);
                bizModel.putDataSet(bizOptNode.getId(), data);
                return BizOptUtil.createResponseSuccessData(data == null ? 0 : 1);
            }
        }
    }

    private static int limitPageSize(int requested, DataOptContext context) {
        long max = context.getExecutionLimits() == null ? -1
            : context.getExecutionLimits().getMaxOutputRows();
        if (max < 0) {
            return requested;
        }
        long probe = max == Long.MAX_VALUE ? Integer.MAX_VALUE : max + 1L;
        if (requested > 0) {
            probe = Math.min(probe, requested);
        }
        return (int) Math.min(Integer.MAX_VALUE, probe);
    }

    private static long effectiveTimeout(OptNode node, BizModelJSONTransform trans,
                                         DataOptContext context) {
        context.checkExecutionAllowed();
        long nodeTimeout = OptNodeParamUtil.getIntParam(node, trans, "timeOut", -1);
        return context.effectiveTimeoutMillis(nodeTimeout);
    }

    private static Map<String, Object> normalizeQueryParams(Map<String, Object> queryParams) {
        Map<String, Object> normalized = new HashMap<>();
        if (queryParams == null || queryParams.isEmpty()) {
            return normalized;
        }
        for (Map.Entry<String, Object> entry : queryParams.entrySet()) {
            Object value = entry.getValue();
            if (isBlankQueryValue(value)) {
                continue;
            }
            normalized.put(entry.getKey(), value);
        }
        return ParamsDrivenSQL.pretreatParameters(normalized);
    }

    private static Integer resolvePageParam(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                            Map<String, Object> queryParams, String paramName) {
        Integer value = getConfiguredIntegerParam(bizOptNode, varTrans, paramName);
        if (value != null) {
            return value;
        }
        Object legacyValue = queryParams.get(paramName);
        if (isBlankQueryValue(legacyValue)) {
            return null;
        }
        return NumberBaseOpt.castObjectToInteger(legacyValue);
    }

    private static void putConfiguredQueryParam(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                                Map<String, Object> targetParams, String paramName) {
        Object value = getConfiguredParam(bizOptNode, varTrans, paramName);
        if (value != null) {
            targetParams.put(paramName, value);
        }
    }

    private static Integer getConfiguredIntegerParam(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                                     String paramName) {
        Object value = getConfiguredParam(bizOptNode, varTrans, paramName);
        if (value == null) {
            return null;
        }
        return NumberBaseOpt.castObjectToInteger(value);
    }

    private static Object getConfiguredParam(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                             String paramName) {
        if (bizOptNode.getCallParams() == null || !bizOptNode.getCallParams().containsKey(paramName)) {
            return null;
        }
        Object value = OptNodeParamUtil.getParam(bizOptNode, varTrans, paramName);
        if (isBlankQueryValue(value)) {
            return null;
        }
        return value;
    }

    private static boolean isBlankQueryValue(Object value) {
        if (value == null) {
            return true;
        }
        if (value instanceof CharSequence chars) {
            return StringUtils.isBlank(chars);
        }
        if (value instanceof Collection<?> collection) {
            return collection.isEmpty();
        }
        if (value instanceof Map<?, ?> map) {
            return map.isEmpty();
        }
        return false;
    }
}
