package net.locode.platform.foundation.service.impl;

import co.elastic.clients.elasticsearch.ElasticsearchClient;
import co.elastic.clients.elasticsearch._types.FieldValue;
import co.elastic.clients.elasticsearch._types.SortOptions;
import co.elastic.clients.elasticsearch._types.SortOrder;
import co.elastic.clients.elasticsearch._types.query_dsl.BoolQuery;
import co.elastic.clients.elasticsearch.core.DeleteByQueryResponse;
import co.elastic.clients.elasticsearch.core.SearchRequest;
import co.elastic.clients.elasticsearch.core.SearchResponse;
import co.elastic.clients.elasticsearch.core.search.Hit;
import co.elastic.clients.json.JsonData;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.search.service.Impl.ESIndexer;
import com.centit.search.service.Impl.ESSearcher;
import com.centit.search.service.IndexerSearcherFactory;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogWriter;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.commons.lang3.tuple.Pair;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.util.*;

@Service("optLogManager")
@ConditionalOnProperty(prefix = "framework.elastic-search", name = "enabled",
        havingValue = "true", matchIfMissing = true)
public class EsOptLogManagerImpl implements OperationLogWriter {

    public static final Logger logger = LoggerFactory.getLogger(EsOptLogManagerImpl.class);
    /** Elasticsearch 默认的 index.max_result_window。 */
    private static final int DEFAULT_MAX_RESULT_WINDOW = 10_000;
    /** 请求参数：上一页返回的 search_after 游标。 */
    private static final String SEARCH_AFTER_PARAM = "searchAfter";
    /** 写回 filterMap，由 controller 放入响应，供下一页请求使用。 */
    private static final String NEXT_SEARCH_AFTER_PARAM = "nextSearchAfter";

    /** 与 ES 索引的 index.max_result_window 保持一致。 */
    @Value("${framework.elastic-search.max-result-window:10000}")
    private int maxResultWindow = DEFAULT_MAX_RESULT_WINDOW;

    private final ESIndexer elkOptLogIndexer;

    private final ESSearcher elkOptLogSearcher;

    @Autowired
    public EsOptLogManagerImpl(@Autowired ApplicationProperties applicationProperties) {
        this.elkOptLogIndexer = IndexerSearcherFactory.obtainIndexer(applicationProperties.getElasticSearch(), OperationLog.class);
        this.elkOptLogSearcher = IndexerSearcherFactory.obtainSearcher(applicationProperties.getElasticSearch(), OperationLog.class);
    }

    @Override
    public void save(OperationLog operationLog) {
        operationLog.setLogId(UuidOpt.getUuidAsString32());
        if (elkOptLogIndexer.saveNewDocument(operationLog) == null) {
            throw new ObjectException(500, I18nSupport.getMessage("error.500.elasticsearch_failed"));
        }
    }

    @Override
    public void save(List<OperationLog> optLogs) {
        if (optLogs != null && !optLogs.isEmpty()) {
            for (OperationLog optLog : optLogs) {
                optLog.setLogId(UuidOpt.getUuidAsString32());
            }
            if (elkOptLogIndexer.saveNewDocuments(optLogs) == 0) {
                throw new ObjectException(500, I18nSupport.getMessage("error.500.elasticsearch_failed"));
            }
        }
    }

    private List<SortOptions> createSortBuilder(Map<String, Object> filterMap){
        List<SortOptions> sortBuilders = ESSearcher.mapSortBuilder(filterMap);
        if(sortBuilders==null){
            sortBuilders = new ArrayList<>(1);
        }
        if(sortBuilders.isEmpty()){
            sortBuilders.add(SortOptions.of(s -> s.field(f -> f.field("optTime").order(SortOrder.Desc))));
        }
        // optTime 可能相同，必须增加唯一字段作为 search_after 的稳定排序条件。
        sortBuilders.add(SortOptions.of(s -> s.field(f -> f.field("logId").order(SortOrder.Asc))));
        return sortBuilders;
    }

    @Override
    public List<OperationLog> listOptLog(String topUnit, Map<String, Object> filterMap, int startPos, int maxRows) {
        validatePagination(startPos, maxRows);
        BoolQuery.Builder boolQueryBuilder = new BoolQuery.Builder();

        buildQueryFilter(topUnit, filterMap, boolQueryBuilder);
        Pair<Long, List<Map<String, Object>>> longListPair = elkOptLogSearcher.esSearch(
            boolQueryBuilder.build()._toQuery(), createSortBuilder(filterMap), startPos, maxRows);
        List<OperationLog> operationLogList = new ArrayList<>();
        if (longListPair != null) {
            for (Map<String, Object> objectMap : longListPair.getValue()) {
                OperationLog operationLog = JSONObject.parseObject(
                        StringBaseOpt.castObjectToString(objectMap), OperationLog.class);
                operationLogList.add(operationLog);
            }
        }
        return operationLogList;
    }

    /**
     * ESSearcher.esSearch 使用页码参数构造 from/size。校验完整窗口，避免深分页请求
     * 触发 Elasticsearch 的 Result window is too large 异常。
     */
    private void validatePagination(int pageNo, int pageSize) {
        if (pageSize <= 0) {
            return;
        }
        // ESSearcher 对 pageNo <= 1 统一按第一页处理；兼容历史调用方传入的 0/-1。
        long resultWindow = (long) Math.max(pageNo - 1, 0) * pageSize + pageSize;
        if (resultWindow > maxResultWindow) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.es_result_window_exceeded", maxResultWindow));
        }
    }

    /*
     * 查询日志数量
     */
    @Override
    public int countOptLog(String topUnit, Map<String, Object> filter) {
        try {
            BoolQuery.Builder boolQueryBuilder = new BoolQuery.Builder();
            buildQueryFilter(topUnit, filter, boolQueryBuilder);
            BoolQuery.Builder countBoolQuery = new BoolQuery.Builder();
            buildQueryFilter(topUnit, filter, countBoolQuery);
            Pair<Long, List<Map<String, Object>>> searchResult = elkOptLogSearcher.esSearch(
                countBoolQuery.build()._toQuery(), new ArrayList<>(), 0, 0);
            return searchResult != null ? NumberBaseOpt.castObjectToInteger(searchResult.getKey()) : 0;
        } catch (Exception e) {
            logger.error("统计数量异常,异常信息：" + e.getMessage());
            return 0;
        }
    }

    @Override
    public OperationLog getOptLogById(String logId) {
        JSONObject object = elkOptLogSearcher.getDocumentById("logId", logId);
        if(object==null){
            return null;
        }
        return object.toJavaObject(OperationLog.class);
    }

    @Override
    public void deleteOptLogById(String logId) {
        if (!elkOptLogIndexer.deleteDocument(logId)) {
            throw new ObjectException(500, I18nSupport.getMessage("error.500.elasticsearch_failed"));
        }
    }

    @Override
    public void deleteMany(String[] logIds) {
        if (logIds != null) {
            for (String logId : logIds) {
                deleteObjectById(logId);
            }
        }
    }

    @Override
    public JSONArray listOptLogsAsJson(String[] fields, Map<String, Object> filterMap, PageDesc pageDesc) {
        if (filterMap == null) {
            filterMap = new HashMap<>();
        }
        try {
            // 这个字段只是响应游标，不应参与查询条件。
            filterMap.remove(NEXT_SEARCH_AFTER_PARAM);
            BoolQuery.Builder boolQueryBuilder = new BoolQuery.Builder();
            buildQueryFilter(null, filterMap, boolQueryBuilder);

            int pageSize = pageDesc.getPageSize();
            SearchRequest.Builder searchRequestBuilder = new SearchRequest.Builder()
                    .index(elkOptLogSearcher.getIndexName())
                    .query(boolQueryBuilder.build()._toQuery())
                    .trackTotalHits(t -> t.enabled(true))
                    .sort(createSortBuilder(filterMap));

            if (pageSize > 0) {
                if (pageSize > maxResultWindow) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.es_page_size_window_exceeded", maxResultWindow));
                }
                String searchAfter = StringBaseOpt.castObjectToString(
                        filterMap.get(SEARCH_AFTER_PARAM), "");
                if (StringUtils.isNotBlank(searchAfter)) {
                    // search_after 不使用 from，适合超过 10000 条的连续翻页。
                    searchRequestBuilder.searchAfter(decodeSearchAfter(searchAfter));
                } else {
                    int pageNo = pageDesc.getPageNo();
                    if (pageNo < 1) {
                        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                                I18nSupport.getMessage("error.611.page_no_positive"));
                    }
                    long from = (long) (pageNo - 1) * pageSize;
                    if (from + pageSize > maxResultWindow) {
                        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                                I18nSupport.getMessage("error.611.es_page_too_deep"));
                    }
                    searchRequestBuilder.from((int) from);
                }
                searchRequestBuilder.size(pageSize);
            }

            ElasticsearchClient client = elkOptLogSearcher.fetchClient();
            SearchResponse<JsonData> searchResponse = client.search(searchRequestBuilder.build(), JsonData.class);

            JSONArray result = new JSONArray();
            String topUnit = StringBaseOpt.castObjectToString(filterMap.get("topUnit"),"");

            List<Hit<JsonData>> hits = searchResponse.hits().hits();
            if (hits != null) {
                for (Hit<JsonData> hit : hits) {
                    if (hit.source() == null) {
                        continue;
                    }
                    JSONObject jsonObject = JSONObject.parseObject(hit.source().toJson().toString());
                    jsonObject.put("userName", CodeRepositoryUtil.getValue(topUnit, "userCode", jsonObject.getString("userCode"), "zh_CN"));
                    jsonObject.put("unitName", CodeRepositoryUtil.getValue(topUnit, "unitCode", jsonObject.getString("unitCode"), "zh_CN"));
                    result.add(jsonObject);
                }
            }
            if (searchResponse.hits().total() != null) {
                pageDesc.setTotalRows(NumberBaseOpt.castObjectToInteger(
                        searchResponse.hits().total().value()));
            }
            if (hits != null && !hits.isEmpty()) {
                filterMap.put(NEXT_SEARCH_AFTER_PARAM,
                        encodeSearchAfter(hits.get(hits.size() - 1).sort()));
            }

            return result;
        } catch (ObjectException e) {
            throw e;
        } catch (Exception e) {
            logger.error("查询异常,异常信息：{}", e.getMessage());
            throw new ObjectException(ObjectException.UNKNOWN_EXCEPTION,
                I18nSupport.getMessage("error.500.query_log_failed", e.getMessage()), e);
        }
    }

    private String encodeSearchAfter(List<FieldValue> sortValues) {
        JSONArray values = new JSONArray();
        if (sortValues != null) {
            for (FieldValue sortValue : sortValues) {
                if (sortValue == null || sortValue.isNull()) {
                    values.add(null);
                } else if (sortValue.isString()) {
                    values.add(sortValue.stringValue());
                } else if (sortValue.isLong()) {
                    values.add(sortValue.longValue());
                } else if (sortValue.isDouble()) {
                    values.add(sortValue.doubleValue());
                } else if (sortValue.isBoolean()) {
                    values.add(sortValue.booleanValue());
                } else {
                    values.add(sortValue.toString());
                }
            }
        }
        return Base64.getUrlEncoder().withoutPadding()
                .encodeToString(values.toJSONString().getBytes(StandardCharsets.UTF_8));
    }

    private List<FieldValue> decodeSearchAfter(String cursor) {
        try {
            String json = new String(Base64.getUrlDecoder().decode(cursor),
                    StandardCharsets.UTF_8);
            JSONArray values = JSONArray.parseArray(json);
            List<FieldValue> result = new ArrayList<>(values.size());
            for (Object value : values) {
                if (value == null) {
                    result.add(FieldValue.NULL);
                } else if (value instanceof Boolean) {
                    result.add(FieldValue.of((Boolean) value));
                } else if (value instanceof Float || value instanceof Double) {
                    result.add(FieldValue.of(((Number) value).doubleValue()));
                } else if (value instanceof Number) {
                    result.add(FieldValue.of(((Number) value).longValue()));
                } else {
                    result.add(FieldValue.of(String.valueOf(value)));
                }
            }
            return result;
        } catch (Exception e) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.searchafter_cursor_invalid"));
        }
    }

    @Override
    public int deleteByTime(String topUnit, String beginDate) {
        if (StringUtils.isBlank(beginDate)) {
            throw new ObjectException(I18nSupport.getMessage("error.611.specific_time_required"));
        }
        try {
            Long date = DatetimeOpt.smartPraseDate(beginDate).getTime();
            BoolQuery.Builder boolQueryBuilder = new BoolQuery.Builder();
            boolQueryBuilder.must(q -> q.range(r -> r.field("optTime").lte(co.elastic.clients.json.JsonData.of(date))))
                    .must(q -> q.term(t -> t.field("topUnit").value(topUnit)));

            // delete_by_query 由 ES 内部按批次处理，不受 from/size 的结果窗口限制，
            // 也不会像原来的“先查 1000 条再逐条删除”一样漏掉后续数据。
            ElasticsearchClient client = elkOptLogSearcher.fetchClient();
            DeleteByQueryResponse response = client.deleteByQuery(request -> request
                    .index(elkOptLogSearcher.getIndexName())
                    .query(boolQueryBuilder.build()._toQuery()));
            return Math.toIntExact(response.deleted());
        } catch (Exception e) {
            logger.error("删除异常,异常信息：" + e.getMessage());
            return 0;
        }
    }

    public void deleteObjectById(String docId) {
        if (!elkOptLogIndexer.deleteDocument(docId)) {
            throw new ObjectException(500, I18nSupport.getMessage("error.500.elasticsearch_failed"));
        }
    }

    public void updateOperationLog(OperationLog operationLog, String logId) {
        operationLog.setLogId(StringUtils.isBlank(logId)?UuidOpt.getUuidAsString32():logId);
        if (elkOptLogIndexer.mergeDocument(operationLog) == null) {
            throw new ObjectException(500, I18nSupport.getMessage("error.500.elasticsearch_failed"));
        }
    }

    private void buildQueryFilter(String topUnit, Map<String, Object> filter, BoolQuery.Builder boolQueryBuilder) {
        if (StringUtils.isNotBlank(topUnit)) {
            boolQueryBuilder.must(q -> q.term(t -> t.field("topUnit").value(topUnit)));
        }
        if (filter == null || filter.isEmpty()) {
            boolQueryBuilder.must(q -> q.matchAll(m -> m));
        } else {
            for (Map.Entry<String, Object> entry : filter.entrySet()) {
                String key = entry.getKey();
                Object value = entry.getValue();
                if (StringUtils.isNotBlank(key) && value != null) {
                   if (Strings.CI.equalsAny(key, "optContent", "newValue", "oldValue", "keyWord")) {
                        boolQueryBuilder.filter(q -> q.multiMatch(m -> m
                            .query(String.valueOf(value))
                            .fields("optContent", "newValue", "oldValue")));
                    } else {
                        //这个字段的类型不知道为什么是text所以需要添加 .keyword；
                        // 这个事索引结构中的数据类型创建的不正确导致的
                       buildQueryPiece(key, value, boolQueryBuilder);
                    }
                }
            }
        }
    }

    private void buildQueryPiece(String key, Object value, BoolQuery.Builder boolQueryBuilder) {
        if(value == null) return;
        String field, optSuffix;
        if(key.length()>3 && key.charAt(key.length() - 3) == '_') {
            field = key.substring(0, key.length() - 3);
            optSuffix = key.substring(key.length() - 3).toLowerCase();
        } else {
            field = key;
            optSuffix = "_eq";
        }
        if(!Strings.CI.equalsAny(field, "optTime", "topUnit", "optTag", "userCode", "unitCode", "optMethod",
            "applicationId", "moduleId", "logLevel", "loginIp", "correlationId", "logId")){
            return ;
        }
        if("optTime".equals(field)){
            Date optTime = DatetimeOpt.castObjectToDate(value);
            if(optTime == null) return;
            value = optTime.getTime();
        }

        final String finalField = field;
        final Object finalValue = value;

        switch (optSuffix) {
            case "_gt":
                boolQueryBuilder.must(q -> q.range(r -> r.field(finalField).gt(co.elastic.clients.json.JsonData.of(finalValue))));
                break;
            case "_ge":
                boolQueryBuilder.must(q -> q.range(r -> r.field(finalField).gte(co.elastic.clients.json.JsonData.of(finalValue))));
                break;
            case "_lt":
                boolQueryBuilder.must(q -> q.range(r -> r.field(finalField).lt(co.elastic.clients.json.JsonData.of(finalValue))));
                break;
            case "_le":
                boolQueryBuilder.must(q -> q.range(r -> r.field(finalField).lte(co.elastic.clients.json.JsonData.of(finalValue))));
                break;
            case "_lk":
                boolQueryBuilder.must(q -> q.wildcard(w -> w.field(finalField)
                    .wildcard(ESSearcher.buildWildcardQuery(StringBaseOpt.castObjectToString(finalValue)))));
                break;
            case "_eq":
            default:
                boolQueryBuilder.must(q -> q.term(t -> t.field(finalField).value(String.valueOf(finalValue))));
                break;
        }
    }
}
