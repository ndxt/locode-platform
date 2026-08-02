package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.*;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaObjectService;
import net.locode.platform.system.po.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * type: update
     * 元数据更新组件
 */
@Service("metadataUpdateOperation")
public class MetadataUpdateOperation implements BizOperation {
    public static final String ALGORITHM_VERSION = "metadata-update-v1";

    @Autowired
    private MetaObjectService metaObjectService;

    @Autowired
    private MetaDataCache metaDataCache;

    @Autowired
    private DataScopePowerManager dataScopePowerManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * 根据元数据更新数据库
     * databaseId : "数据库资源ID",
     * tableId : "元数据表ID",
     * updateType : "修改类别： new ｜update ｜delete ｜merge ｜softDelete ｜updateWithVersion ",
     * withChildrenDeep : "级联查询深度",
     * data:{
     *     "__type__": "variable",
     *     "value": "数据集名.变量名"
     * }
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String tableId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"tableId",  null);
        String updateType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"updateType",  "new");
        int withChildrenDeep = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "withChildrenDeep",1);
        Object data = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        if(data==null){
            return ResponseData.makeErrorMessage(ObjectException.PARAMETER_NOT_CORRECT,
                    messageSource.getMessage("dde.614.parameter_not_correct",
                            new Object[]{"data, 要保存的数据为空"}, dataOptContext.getLocale()));
        }
        List<Map<String, Object>> optData = DataSetOptUtil.objectToDataList(data);
        int inputCount = optData.size();
        dataOptContext.recordCurrentInputCount(inputCount);
        dataOptContext.recordCurrentTruncated(false);
        dataOptContext.checkInputRows(inputCount);
        dataOptContext.checkOutputRows(inputCount);
        dataOptContext.rejectInPlaceMaxBytes("update");
        UserInfo currentUserDetails = dataOptContext.getCurrentUser();
        if(currentUserDetails!=null) {
            String currentUserCode = currentUserDetails.getUserCode();
            String topUnit = dataOptContext.fetchTopUnit();
            List<String> filters = dataScopePowerManager.listUserDataFiltersByApiId(topUnit,
                    currentUserCode, dataOptContext.getOptApiInfo().getOptApiId());

            if (filters != null && !filters.isEmpty()) {
                DataPowerFilter dataPowerFilter = dataScopePowerManager.createUserDataPowerFilter(currentUserDetails, topUnit,
                        dataOptContext.getOptApiInfo().getApplicationId());
                MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
                for(Map<String, Object> objectMap : optData) {
                    if (tableInfo != null && !dataPowerFilter.checkObject(objectMap, tableInfo.getTableName(), filters)) {
                        throw new ObjectException(ResponseData.ERROR_BAD_PROCESS_DATASCOPE,
                                messageSource.getMessage("dde.707.bad_process_data_scope",
                                        new Object[]{JSON.toJSONString(filters)}, dataOptContext.getLocale()));
                    }
                }
            }
        }

        Map<String, Object> extParams = currentUserDetails == null
            ? new HashMap<>(0) : JSONObject.from(currentUserDetails);
        MetaTable tableInfo = metaDataCache.getTableInfoWithRelations(tableId);
        if (tableInfo == null) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                messageSource.getMessage("dde.604.table_not_found", new String[]{tableId}, dataOptContext.getLocale()));
        }
        DataService dataService = metaDataCache.getDataService(tableInfo.getServiceId());
        if (dataService == null) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                messageSource.getMessage("dde.604.database_not_found",
                    new String[]{tableInfo.getServiceId()}, dataOptContext.getLocale()));
        }
        long nodeTimeout = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "timeOut", -1);
        long resourceTimeout = dataService == null ? -1
            : com.centit.support.algorithm.NumberBaseOpt.castObjectToLong(dataService.getExtProp("timeout"), -1L);
        int updateCount = 0;
        try (DdeJdbcTimeouts.NetworkTimeoutScope ignored =
                 DdeJdbcTimeouts.applyNetworkTimeout(dataService, dataOptContext,
                     dataOptContext.effectiveTimeoutMillis(nodeTimeout, resourceTimeout))) {
            ResponseData response = switch (updateType) {
                case "new" -> {
                    for (Map<String, Object> objectMap : optData) {
                        dataOptContext.checkExecutionAllowed();
                        updateCount += metaObjectService.saveObjectWithChildren(tableId, objectMap, extParams, withChildrenDeep);
                    }
                    yield BizOptUtil.createResponseSuccessData(updateCount);
                }
                case "update" -> {
                    for (Map<String, Object> objectMap : optData) {
                        dataOptContext.checkExecutionAllowed();
                        updateCount += metaObjectService.updateObjectWithChildren(tableId, objectMap, extParams, withChildrenDeep);
                    }
                    yield BizOptUtil.createResponseSuccessData(updateCount);
                }
                case "delete" -> {
                    for (Map<String, Object> objectMap : optData) {
                        dataOptContext.checkExecutionAllowed();
                        metaObjectService.deleteObjectWithChildren(tableId, objectMap, withChildrenDeep);
                        updateCount++;
                    }
                    yield BizOptUtil.createResponseSuccessData(updateCount);
                }
                case "merge" -> {
                    for (Map<String, Object> objectMap : optData) {
                        dataOptContext.checkExecutionAllowed();
                        updateCount += metaObjectService.mergeObjectWithChildren(tableId, objectMap, extParams, withChildrenDeep);
                    }
                    yield BizOptUtil.createResponseSuccessData(updateCount);
                }
                case "softDelete" -> {
                    for (Map<String, Object> objectMap : optData) {
                        dataOptContext.checkExecutionAllowed();
                        metaObjectService.softDeleteObjectWithChildren(tableId, objectMap, withChildrenDeep);
                        updateCount++;
                    }
                    yield BizOptUtil.createResponseSuccessData(updateCount);
                }
                case "updateWithVersion" -> {
                    for (Map<String, Object> objectMap : optData) {
                        dataOptContext.checkExecutionAllowed();
                        updateCount += metaObjectService.updateObjectWithChildrenCheckVersion(tableId, objectMap, extParams, withChildrenDeep);
                    }
                    yield BizOptUtil.createResponseSuccessData(updateCount);
                }
                default -> ResponseData.makeErrorMessage(ObjectException.PARAMETER_NOT_CORRECT,
                        messageSource.getMessage("dde.614.parameter_not_correct", new Object[]{"updateType"}, dataOptContext.getLocale()));
            };
            dataOptContext.checkOutputForPublication(data, inputCount);
            bizModel.putDataSet(bizOptNode.getId(), data);
            return response;
        }
    }
}
