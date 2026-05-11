package net.locode.platform.dde.engine.bizopt.data;

import co.elastic.clients.elasticsearch.ElasticsearchClient;
import co.elastic.clients.elasticsearch.core.BulkRequest;
import co.elastic.clients.elasticsearch.core.BulkResponse;
import co.elastic.clients.elasticsearch.core.DeleteRequest;
import co.elastic.clients.elasticsearch.core.ExistsRequest;
import co.elastic.clients.elasticsearch.core.bulk.BulkOperation;
import co.elastic.clients.elasticsearch.core.bulk.BulkResponseItem;
import co.elastic.clients.elasticsearch.core.bulk.IndexOperation;
import co.elastic.clients.elasticsearch.core.bulk.UpdateOperation;
import com.alibaba.fastjson2.JSONObject;
import com.centit.search.utils.IndexContentUtil;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service("esWriteOperation")
public class EsWriteOperation implements BizOperation {
    @Autowired
    private MetaDataCache metaDataCache;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: esWrite
     * 修改elastic search数据库
     * databaseId : "ES 数据库资源ID",
     * index : "查询的索引名",
     * optType : "insert | update | delete | merge"
     * keyField : "主键关键字名 optType = insert | update | merge 时有效",
     * documentId : "主键关键字名 optType = delete 时有效",
     * data:{ //"主键关键字名 optType = insert | update | merge 时有效",
     *    "__type__": "template",
     *    "value": "any"
     *}，
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 写入状态
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String esDatabaseId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"databaseId",  null);
        if (StringUtils.isBlank(esDatabaseId))
            return ResponseData.makeErrorMessage(
                    ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"databaseId"}, dataOptContext.getLocale()));

        DataService esInfo = metaDataCache.getDataService(esDatabaseId);
        String indexName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "index", null);
        if (StringUtils.isBlank(indexName)) return ResponseData.makeErrorMessage(
                ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new String[]{"index"}, dataOptContext.getLocale()));
        ElasticsearchClient esClient = AbstractSourceConnectThreadHolder.fetchESClient(esInfo);
        String operationType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "optType", "insert");
        if ("delete".equals(operationType)) {
            String documentId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "documentId",null);
            if (StringUtils.isBlank(documentId))
                return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.701.field_is_blank", new String[]{"documentId"}, dataOptContext.getLocale()));
            return deleteCustomDocument(esClient, indexName, documentId);
        }
        Object writeData = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        if (writeData == null)
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found", null, dataOptContext.getLocale()));
        String primaryKeyName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "documentId",null);
        if (StringUtils.isBlank(primaryKeyName))
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"keyField"}, dataOptContext.getLocale()));
        return batchSaveDocuments(esClient, DataSetOptUtil.objectToDataList(writeData), indexName, primaryKeyName, operationType, dataOptContext);

    }

    private ResponseData deleteCustomDocument(ElasticsearchClient elasticsearchClient,
                                              String indexName, String documentId) throws IOException {
        DeleteRequest deleteRequest = DeleteRequest.of(d -> d
                .index(indexName)
                .id(documentId)
        );
        /*DeleteResponse deleteResponse = */elasticsearchClient.delete(deleteRequest);
        return ResponseData.makeResponseData(1);
    }

    /**
     * 批量插入或者更新   es存在就更新，不存在就插入
     */
    private  ResponseData batchSaveDocuments(ElasticsearchClient elasticsearchClient, List<Map<String, Object>> jsonDatas,
                                             String indexName,String primaryKeyName, String operationType,
                                             DataOptContext dataOptContext) throws IOException {
        List<BulkOperation> bulkOperations = new ArrayList<>();

        for (Map<String, Object> jsonData : jsonDatas) {
            String documentId = StringBaseOpt.castObjectToString(jsonData.get(primaryKeyName));
            IndexContentUtil.truncateIndexObject(jsonData);
            if (StringUtils.isBlank(documentId))
                return ResponseData.makeErrorMessage(
                        ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.701.field_is_blank", new String[]{"documentId"}, dataOptContext.getLocale()));

            switch (operationType) {
                case "insert":
                    bulkOperations.add(BulkOperation.of(b -> b
                            .index(IndexOperation.of(i -> i
                                    .index(indexName)
                                    .id(documentId)
                                    .document(jsonData)
                            ))
                    ));
                    break;
                case "update":
                    bulkOperations.add(BulkOperation.of(b -> b
                            .update(UpdateOperation.of(u -> u
                                    .index(indexName)
                                    .id(documentId)
                                    .action(a -> a.doc(jsonData))
                            ))
                    ));
                    break;
                default: //合并
                    if (documentIdExist(elasticsearchClient, indexName,documentId)){
                        bulkOperations.add(BulkOperation.of(b -> b
                                .update(UpdateOperation.of(u -> u
                                        .index(indexName)
                                        .id(documentId)
                                        .action(a -> a.doc(jsonData))
                                ))
                        ));
                    }else {
                        bulkOperations.add(BulkOperation.of(b -> b
                                .index(IndexOperation.of(i -> i
                                        .index(indexName)
                                        .id(documentId)
                                        .document(jsonData)
                                ))
                        ));
                    }
            }
        }
        BulkRequest bulkRequest = BulkRequest.of(b -> b.operations(bulkOperations));
        BulkResponse bulkResponse = elasticsearchClient.bulk(bulkRequest);

        int updateCount=0;
        int addCount=0;
        int failCount=0;
        //成功返回
        JSONObject result = new JSONObject();
        JSONObject failData = new JSONObject();

        for(BulkResponseItem bulkItemResponse : bulkResponse.items()){
            if (bulkItemResponse.error() == null) {
                // 成功的情况
                if (bulkItemResponse.operationType() != null) {
                    switch (bulkItemResponse.operationType()) {
                        case Index:
                            addCount++;
                            break;
                        case Update:
                            updateCount++;
                            break;
                        default:
                            break;
                    }
                }
            } else {
                // 失败的情况
                failCount++;
                failData.put(bulkItemResponse.id(), bulkItemResponse.error().reason());
            }
        }
        result.put("success", addCount + updateCount);
        result.put("errorCount", failCount);
        result.put("insertCount",addCount);
        result.put("updateCount",updateCount);
        if (failCount>0){
            result.put("errorData",failData);
        }
        return ResponseData.makeResponseData(result);
    }

    //判断文档id是否已经存在
    public static boolean documentIdExist(ElasticsearchClient elasticsearchClient,String indexName,String documentId) throws IOException {
        ExistsRequest request = ExistsRequest.of(e -> e
                .index(indexName)
                .id(documentId)
        );
        return elasticsearchClient.exists(request).value();
    }
}
