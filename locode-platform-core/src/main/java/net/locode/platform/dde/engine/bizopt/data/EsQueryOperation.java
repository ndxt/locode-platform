package net.locode.platform.dde.engine.bizopt.data;

import co.elastic.clients.elasticsearch.ElasticsearchClient;
import co.elastic.clients.elasticsearch._types.SortOptions;
import co.elastic.clients.elasticsearch._types.SortOrder;
import co.elastic.clients.elasticsearch._types.query_dsl.BoolQuery;
import co.elastic.clients.elasticsearch._types.query_dsl.MatchAllQuery;
import co.elastic.clients.elasticsearch._types.query_dsl.Query;
import co.elastic.clients.elasticsearch._types.query_dsl.QueryStringQuery;
import co.elastic.clients.elasticsearch.core.CountRequest;
import co.elastic.clients.elasticsearch.core.CountResponse;
import co.elastic.clients.elasticsearch.core.SearchRequest;
import co.elastic.clients.elasticsearch.core.SearchResponse;
import co.elastic.clients.elasticsearch.core.search.Highlight;
import co.elastic.clients.elasticsearch.core.search.HighlightField;
import co.elastic.clients.elasticsearch.core.search.Hit;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.search.service.Impl.ESSearcher;
import com.centit.search.service.Searcher;
import com.centit.support.algorithm.BooleanBaseOpt;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.awt.*;
import java.io.IOException;
import java.util.*;
import java.util.List;

@Service("esQueryOperation")
public class EsQueryOperation implements BizOperation {

    /**
     * Elasticsearch 默认的 index.max_result_window。from + size 超过这个值时，
     * Elasticsearch 会直接拒绝请求（trackTotalHits 不会改变这个限制）。
     */
    private static final int DEFAULT_MAX_RESULT_WINDOW = 10_000;

    /** 与 ES 索引的 index.max_result_window 保持一致。 */
    @Value("${framework.elastic-search.max-result-window:10000}")
    private int maxResultWindow = DEFAULT_MAX_RESULT_WINDOW;

    @Autowired
    private MetaDataCache metaDataCache;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: esQuery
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
        String esDatabaseId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"databaseId",  null);
        DataService esInfo = metaDataCache.getDataService(esDatabaseId);
        String indexName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "index", null);
        if (StringUtils.isBlank(indexName)){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"index"}, dataOptContext.getLocale()));
        }

        BoolQuery.Builder boolQueryBuilder = new BoolQuery.Builder();
        //过滤条件 filterColumnName  filterValue
        Map<String, Object> filterMap = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "filterMap");
        if (filterMap != null){
            for (Map.Entry<String, Object> filter : filterMap.entrySet()) {
                if (filter.getValue() != null) {
                    ESSearcher.makeFilterCondition(filter.getKey(), filter.getValue() , boolQueryBuilder);
                }
            }
        }
        List<String> highLightFields = new ArrayList<>();
        //前端页面加个高级选项，选项里面加指定的查询列 查询列默认高亮显示 是个数组 queryColumnName
        Map<String, Object> queryFields = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "queryFields");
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

        String queryWord =  OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"queryWord",  null);
        if (StringUtils.isNotBlank(queryWord)){
            //添加查询关键字
            QueryStringQuery.Builder stringQueryBuilder = new QueryStringQuery.Builder()
                    .query(queryWord);
            if(queryColumnList != null){
                stringQueryBuilder.fields(Arrays.asList(queryColumnList));
            }
            //最小匹配度 百分比
            int minimumShouldMatch = OptNodeParamUtil.getIntParam(bizOptNode, varTrans,"minimumShouldMath", 0);
            if (minimumShouldMatch>0) {
                stringQueryBuilder.minimumShouldMatch(minimumShouldMatch+"%");
            }
            boolQueryBuilder.must(q -> q.queryString(stringQueryBuilder.build()));
        } else {
            boolQueryBuilder.must(q -> q.matchAll(new MatchAllQuery.Builder().build()));
        }

        //排序字段 sortColumnName    sortValue
        Map<String, String> sortFields = OptNodeParamUtil.getStringMapParam(bizOptNode, varTrans, "sortFields");
        //设置排序字段
        List<SortOptions> sorts = new ArrayList<>();
        if (sortFields != null){
            for (Map.Entry<String, String> sortColumn : sortFields.entrySet()) {
                String sortColumnName = sortColumn.getKey();
                String sortType = sortColumn.getValue();
                //默认升序
                if (StringUtils.isNotBlank(sortColumnName)) {
                    SortOrder order = "DESC".equalsIgnoreCase(sortType) ? SortOrder.Desc : SortOrder.Asc;
                    sorts.add(SortOptions.of(s -> s.field(f -> f.field(sortColumnName).order(order))));
                }
            }
        }

        int pageNo = OptNodeParamUtil.getIntParam(bizOptNode, varTrans,"pageNo", 1);
        int pageSize = OptNodeParamUtil.getIntParam(bizOptNode, varTrans,"pageSize", 20);
        ResponseData paginationError = validatePagination(pageNo, pageSize);
        if (paginationError != null) {
            return paginationError;
        }

        //设置高亮显示字段
        Highlight.Builder highlightBuilder = new Highlight.Builder();
        Map<String, HighlightField> highlightFields = new HashMap<>();
        if (!highLightFields.isEmpty()) {
            //设置高亮字段
            for (String hlf : highLightFields) {
                highlightFields.put(hlf, HighlightField.of(h -> h
                        .fragmentSize(Searcher.SEARCH_FRAGMENT_SIZE)
                        .numberOfFragments(Searcher.SEARCH_FRAGMENT_NUM)
                ));
            }
            Color color = OptNodeParamUtil.getColorParam(bizOptNode, varTrans, "highlightColor", Color.RED);
            String colorHex = String.format("#%02x%02x%02x", color.getRed(), color.getGreen(), color.getBlue());
            highlightBuilder.fields(highlightFields)
                    .preTags("<span style='color:"+colorHex+"'>")
                    .postTags("</span>")
                    .requireFieldMatch(true);
        }

        SearchRequest.Builder searchRequestBuilder = new SearchRequest.Builder()
                .index(indexName)
                .query(q -> q.bool(boolQueryBuilder.build()))
                .from((pageNo - 1) * pageSize)
                .size(pageSize)
                .trackTotalHits(t -> t.enabled(true))
                .explain(false)
                .sort(sorts);

        if (!highLightFields.isEmpty()) {
            searchRequestBuilder.highlight(highlightBuilder.build());
        }

        ElasticsearchClient esClient = AbstractSourceConnectThreadHolder.fetchESClient(esInfo);
        SearchResponse<JSONObject> searchResponse = esClient.search(searchRequestBuilder.build(), JSONObject.class);
        JSONObject returnData = new JSONObject();
        if (!highLightFields.isEmpty()) {
            returnData.put("objList", returnHighlightResult(searchResponse, true));
        } else {
            returnData.put("objList", resultPart(searchResponse, true));
        }
        //分页设置
        returnData.put("pageDesc", pageInfo(indexName, pageNo, pageSize, Query.of(q -> q.bool(boolQueryBuilder.build())), esClient));
        bizModel.putDataSet(bizOptNode.getId(), returnData);
        return ResponseData.makeResponseData(1);
    }

    /**
     * 校验 from/size 完整窗口，避免将 ES 的异常直接暴露给调用方。
     */
    private ResponseData validatePagination(int pageNo, int pageSize) {
        if (pageNo < 1 || pageSize < 1) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "页码和每页条数必须大于 0");
        }
        long resultWindow = (long) (pageNo - 1) * pageSize + pageSize;
        if (resultWindow > maxResultWindow) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "Elasticsearch 分页结果不能超过 " + maxResultWindow
                            + " 条，请减小页码或每页条数；如需深分页，请使用 search_after 或 scroll");
        }
        return null;
    }

    /**
     * 返回高亮结果（需要高亮是返回）
     * @param searchResponse 搜索结果
     * @param explain 是否添加解释信息
     * @return JSONArray
     */
    private static JSONArray returnHighlightResult(SearchResponse<JSONObject> searchResponse, Boolean explain) {
        JSONArray jsonArray = new JSONArray();
        for (Hit<JSONObject> hit : searchResponse.hits().hits()) {
            JSONObject jsonObject = hit.source();
            if (jsonObject != null) {
                if (explain && hit.explanation() != null) {
                    jsonObject.put("explain_info", hit.explanation());
                }
                //解析高亮字段
                if (hit.highlight() != null) {
                    for (Map.Entry<String, List<String>> ent : hit.highlight().entrySet()) {
                        List<String> fragments = ent.getValue();
                        if (fragments != null && !fragments.isEmpty()) {
                            StringBuilder sb = new StringBuilder();
                            for (String fragment : fragments) {
                                sb.append(fragment.trim());
                            }
                            //高亮标题覆盖原标题
                            jsonObject.put(ent.getKey(), sb.toString());
                        }
                    }
                }
                jsonArray.add(jsonObject);
            }
        }
        return jsonArray;
    }

    /**
     * 返回普通结果（不需要高亮显示时返回）
     * @param searchResponse 搜索结果
     * @param explain 是否添加解释信息
     * @return JSONArray
     */
    private static JSONArray resultPart(SearchResponse<JSONObject> searchResponse, Boolean explain) {
        JSONArray resultArrays = new JSONArray();
        // 根据数据条数验证是否返回了数据
        if (searchResponse.hits().total() != null && searchResponse.hits().total().value() > 0) {
            for (Hit<JSONObject> hit : searchResponse.hits().hits()) {
                // 打分
                //float score = hit.score();
                JSONObject jsonObject = hit.source();
                if (jsonObject != null) {
                    if (explain && hit.explanation() != null) {
                        jsonObject.put("explain_info", hit.explanation());
                    }
                    resultArrays.add(jsonObject);
                }
            }
        }
        return resultArrays;
    }

    private static JSONObject pageInfo(String indexName, int pageNo,int pageSize,Query queryBuilder,
                                       ElasticsearchClient elasticsearchClient) throws IOException {
        CountRequest countRequest = CountRequest.of(c -> c
                .index(indexName)
                .query(queryBuilder)
        );
        CountResponse countResponse = elasticsearchClient.count(countRequest);
        int totalCount = (int) countResponse.count();
        int pagesTotal = totalCount == 0 ? 0 : (totalCount % pageSize == 0 ? totalCount / pageSize : (totalCount / pageSize) + 1);
        JSONObject jsonObject = new JSONObject();
        jsonObject.put("pageNo", pageNo);
        jsonObject.put("pageSize", pageSize);
        jsonObject.put("totalRows", totalCount);
        jsonObject.put("pageTotal", pagesTotal);
        return jsonObject;
    }

}
