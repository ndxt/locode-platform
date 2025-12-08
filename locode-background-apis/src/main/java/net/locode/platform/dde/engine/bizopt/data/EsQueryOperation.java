package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.search.service.Searcher;
import com.centit.support.algorithm.BooleanBaseOpt;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.ResourceInfo;
import net.locode.platform.resource.service.MetaDataCache;
import org.apache.commons.lang3.StringUtils;
import org.elasticsearch.client.RequestOptions;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.awt.*;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service("esQueryOperation")
public class EsQueryOperation implements BizOperation {
    @Autowired
    private MetaDataCache metaDataCache;


    /**
     * 查询elastic search数据库
     * databaseId : "ES 数据库资源ID",
     * index : "查询的索引名",
     * queryWord : “查询关键字",
     * minimumShouldMath: "最小匹配数量",
     * highlightColor : "高亮颜色",
     * filterMap:{ // 这个是过滤条件
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "请求参数名"，
     *        value: "express-string; 请求参数值",
     *      }
     *    ]
     *}，
     * queryFields:{ // 查询字读啊
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "字段"，
     *        value: "是否高亮显示",
     *      }
     *    ]
     *}，
     * sortFields:{ // 排序字段
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "字段"，
     *        value: "ASC|DESC",
     *      }
     *    ]
     *}，
     * pageNo : "1 页码",
     * pageSize : "20 每页数量"
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 查询的数据
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String esDatabaseId = bizOptNode.getStringParam(varTrans,"databaseId",  null);
        ResourceInfo esInfo = metaDataCache.getResourceInfo(esDatabaseId);
        String indexName = bizOptNode.getStringParam(varTrans, "index", null);
        if (StringUtils.isBlank(indexName)){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    dataOptContext.getI18nMessage("error.701.field_is_blank", "index"));
        }

        BoolQueryBuilder boolQueryBuilder = QueryBuilders.boolQuery();
        //过滤条件 filterColumnName  filterValue
        Map<String, Object> filterMap = bizOptNode.getMapParam(varTrans, "filterMap");
        if (filterMap != null){
            for (Map.Entry<String, Object> filter : filterMap.entrySet()) {
                if (filter.getValue() != null) {
                    makeFilterCondition(filter.getKey(), filter.getValue() , boolQueryBuilder);
                }
            }
        }
        List<String> highLightFields = new ArrayList<>();
        //前端页面加个高级选项，选项里面加指定的查询列 查询列默认高亮显示 是个数组 queryColumnName
        Map<String, Object> queryFields = bizOptNode.getMapParam(varTrans, "queryFields");
        String[] queryColumnList = null;
        if (queryFields != null){
            int i=0;
            queryColumnList = new String[queryFields.size()];
            for (Map.Entry<String, Object> queryColumns : queryFields.entrySet()) {
                queryColumnList[i] = queryColumns.getKey();
                //先全部不返回，用于测试
                if(BooleanBaseOpt.castObjectToBoolean(queryColumns.getValue(), false)) {
                    highLightFields.add(queryColumnList[i]);
                }
                i++;
            }
        }

        String queryWord =  bizOptNode.getStringParam(varTrans,"queryWord",  null);
        if (StringUtils.isNotBlank(queryWord)){
            //添加查询关键字
            QueryStringQueryBuilder stringQueryBuilder = QueryBuilders.queryStringQuery(queryWord);
            if(queryColumnList != null){
                for(String s : queryColumnList){
                    stringQueryBuilder.field(s);
                }
            }
            //最小匹配度 百分比
            int minimumShouldMatch = bizOptNode.getIntParam(varTrans,"minimumShouldMath", 0);
            if (minimumShouldMatch>0) stringQueryBuilder.minimumShouldMatch(minimumShouldMatch+"%");
            boolQueryBuilder.must(stringQueryBuilder);
        } else { // TODO 这个不懂
            MatchAllQueryBuilder matchAllQueryBuilder = QueryBuilders.matchAllQuery();
            boolQueryBuilder.must(matchAllQueryBuilder);
        }

        SearchRequest searchRequest = new SearchRequest(indexName);
        //封装分页  排序信息
        SearchSourceBuilder searchSourceBuilder = new SearchSourceBuilder();
        //排序字段 sortColumnName    sortValue
        Map<String, String> sortFields = bizOptNode.getStringMapParam(varTrans, "sortFields");
        //设置排序字段
        List<SortBuilder<?>> sorts = new ArrayList<>();
        if (sortFields != null){
            for (Map.Entry<String, String> sortColumn : sortFields.entrySet()) {
                String sortColumnName = sortColumn.getKey();
                String sortType = sortColumn.getValue();
                //默认升序
                if (StringUtils.isNotBlank(sortColumnName) /*&& StringUtils.isNotBlank(sortType)*/) {
                    FieldSortBuilder order = SortBuilders.fieldSort(sortColumnName).order(
                            "DESC".equalsIgnoreCase(sortType) ? SortOrder.DESC : SortOrder.ASC);
                    sorts.add(order);
                }
            }
        }

        searchSourceBuilder.sort(sorts);
        searchSourceBuilder.from((pageNo - 1) * pageSize);
        searchSourceBuilder.size(pageSize);

        //设置查询超时时间 1分钟
        //searchSourceBuilder.timeout(new TimeValue(60*1000, TimeUnit.SECONDS));
        //查全部数据(如果不写或者写false当总记录数超过10000时会返回总数10000,配置为true就会返回真实条数)
        searchSourceBuilder.trackTotalHits(true);
        //explain 返回文档的评分解释
        searchSourceBuilder.explain(false);
        //设置高亮显示字段
        //高亮
        HighlightBuilder highlightBuilder = new HighlightBuilder();
        if (!highLightFields.isEmpty()) {
            //设置高亮字段
            for (String hlf : highLightFields) {
                highlightBuilder.field(hlf);
            }
            Color color = bizOptNode.getColorParam(varTrans, "highlightColor", Color.RED);
            highlightBuilder.preTags("<span style='color:"+color+"'>").postTags("</span>");
            highlightBuilder.highlighterType("unified");
            highlightBuilder.requireFieldMatch(true);
            //下面这两项,如果你要高亮如文字内容等有很多字的字段,必须配置,不然会导致高亮不全,文章内容缺失等
            //最大高亮分片数
            highlightBuilder.fragmentSize(Searcher.SEARCH_FRAGMENT_SIZE);
            //从第一个分片获取高亮片段
            highlightBuilder.numOfFragments(Searcher.SEARCH_FRAGMENT_NUM);
        }
        searchSourceBuilder.highlighter(highlightBuilder);
        searchSourceBuilder.query(boolQueryBuilder);
        searchRequest.source(searchSourceBuilder);

        RestHighLevelClient esClient = AbstractSourceConnectThreadHolder.fetchESClient(esInfo);
        SearchResponse searchResponse = esClient.search(searchRequest, RequestOptions.DEFAULT);
        JSONObject returnData = new JSONObject();
        if (searchSourceBuilder.highlighter() != null && !searchSourceBuilder.highlighter().fields().isEmpty()) {
            returnData.put("data", returnHighlightResult(searchResponse, true));
        } else {
            returnData.put("data", resultPart(searchResponse, true));
        }
        int pageNo = bizOptNode.getIntParam(varTrans,"pageNo", 1);
        int pageSize = bizOptNode.getIntParam(varTrans,"pageSize", 20);
        //分页设置
        returnData.put("pageInfo", pageInfo(indexName, pageNo, pageSize, boolQueryBuilder, esClient));
        bizModel.putDataSet(bizOptNode.getId(), returnData);
        return ResponseData.makeResponseData(returnData.getJSONArray("data").size());
    }


    /*
     * 返回高亮结果（需要高亮是返回）
     *
     * @param searchResponse
     * @return
     */
    private static JSONArray returnHighlightResult(SearchResponse searchResponse, Boolean explain) {
        JSONArray jsonArray = new JSONArray();
        for (SearchHit hit : searchResponse.getHits()) {
            JSONObject jsonObject = JSON.parseObject(hit.getSourceAsString());
            if (explain) jsonObject.put("explain_info", hit.getExplanation());
            //解析高亮字段
            Map<String, HighlightField> highlightFields = hit.getHighlightFields();
            for (Map.Entry<String, HighlightField> ent : highlightFields.entrySet()) {
                HighlightField field = ent.getValue();
                if (field != null) {
                    Text[] fragments = field.fragments();
                    StringBuilder sb = new StringBuilder();
                    for (Text fragment : fragments) {
                        sb.append(fragment.string().trim());
                    }
                    //高亮标题覆盖原标题
                    jsonObject.put(ent.getKey(), sb.toString());
                }
            }
            jsonArray.add(jsonObject);
        }
        return jsonArray;
    }

    /**
     * 返回普通结果（不需要高亮显示时返回）
     *
     * @param searchResponse
     * @return
     */
    private static JSONArray resultPart(SearchResponse searchResponse, Boolean explain) {
        JSONArray resultArrays = new JSONArray();
        // 根据状态和数据条数验证是否返回了数据
        if (RestStatus.OK.equals(searchResponse.status()) && searchResponse.getHits().getTotalHits().value > 0) {
            for (SearchHit hit : searchResponse.getHits()) {
                // 打分
                //float score = hit.getScore();
                JSONObject jsonObject = JSONObject.parseObject(hit.getSourceAsString());
                if (explain) {
                    jsonObject.put("explain_info", hit.getExplanation());
                }
                resultArrays.add(jsonObject);
            }
        }
        return resultArrays;
    }

    private static JSONObject pageInfo(String indexName, int pageNo,int pageSize,QueryBuilder queryBuilder,
                                       RestHighLevelClient restHighLevelClient) throws IOException {
        CountRequest countRequest = new CountRequest(indexName);
        SearchSourceBuilder countSearchSourceBuilder = new SearchSourceBuilder();
        countSearchSourceBuilder.query(queryBuilder);
        countRequest.source(countSearchSourceBuilder);
        CountResponse countResponse = restHighLevelClient.count(countRequest, RequestOptions.DEFAULT);
        int totalCount = (int) countResponse.getCount();
        int pagesTotal = totalCount == 0 ? 0 : (totalCount % pageSize == 0 ? totalCount / pageSize : (totalCount / pageSize) + 1);
        JSONObject jsonObject = new JSONObject();
        jsonObject.put("pageNo", pageNo);
        jsonObject.put("pageSize", pageSize);
        jsonObject.put("totalCount", totalCount);
        jsonObject.put("pageTotal", pagesTotal);
        return jsonObject;
    }

    private void makeFilterCondition(String field, Object filterValue, BoolQueryBuilder boolQueryBuilder){
        String fieldSuffix = "";
        if(field.endsWith("_gt") || field.endsWith("_ge") || field.endsWith("_lt") || field.endsWith("_le") ){
            field =  field.substring(0,field.length() - 4);
            fieldSuffix = field.substring(field.length() - 3).toLowerCase();
        }
        switch (fieldSuffix) {
            case "_gt":
                boolQueryBuilder.must(QueryBuilders.rangeQuery(field).gt(filterValue));
                break;
            case "_ge":
                boolQueryBuilder.must(QueryBuilders.rangeQuery(field).gte(filterValue));
                break;
            case "_lt":
                boolQueryBuilder.must(QueryBuilders.rangeQuery(field).lt(filterValue));
                break;
            case "_le":
                boolQueryBuilder.must(QueryBuilders.rangeQuery(field).lte(filterValue));
                break;
            default:
                if (StringUtils.isNotBlank(filterValue)){
                    if (filterValue.contains(",")){
                        TermsQueryBuilder termsQuery = QueryBuilders.termsQuery(field, filterValue.split(","));
                        boolQueryBuilder.must(termsQuery);
                    }else {
                        TermQueryBuilder termQuery = QueryBuilders.termQuery(field, filterValue);
                        boolQueryBuilder.must(termQuery);
                    }
                }
        }
    }
}
