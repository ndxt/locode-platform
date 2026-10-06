package net.locode.platform.dde.dao;

import co.elastic.clients.elasticsearch.ElasticsearchClient;
import co.elastic.clients.elasticsearch._types.aggregations.*;
import co.elastic.clients.elasticsearch._types.query_dsl.BoolQuery;
import co.elastic.clients.elasticsearch._types.query_dsl.RangeQuery;
import co.elastic.clients.elasticsearch._types.query_dsl.TermQuery;
import co.elastic.clients.elasticsearch.core.SearchRequest;
import co.elastic.clients.elasticsearch.core.SearchResponse;
import co.elastic.clients.elasticsearch.core.search.Hit;
import co.elastic.clients.json.JsonData;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.search.document.DocumentUtils;
import com.centit.search.service.Impl.ESIndexer;
import com.centit.search.service.Impl.ESSearcher;
import com.centit.search.service.IndexerSearcherFactory;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.dde.po.CallApiLog;
import net.locode.platform.dde.po.CallApiLogDetail;
import net.locode.platform.dde.po.CallApiLogDetails;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;

@Repository(value = "callApiLogDao")
public class CallApiLogDao {

    private final static Logger logger = LoggerFactory.getLogger(CallApiLogDao.class);
    /** Elasticsearch 默认的 index.max_result_window。 */
    private static final int DEFAULT_MAX_RESULT_WINDOW = 10_000;

    /** 统计查询的索引名，与 CallApiLog 的 @ESType(indexName) 保持一致（写入与查询同源）。 */
    private static final String CALL_API_LOG_INDEX =
            DocumentUtils.obtainDocumentIndexName(CallApiLog.class);

    /** 与 ES 索引的 index.max_result_window 保持一致。 */
    @Value("${framework.elastic-search.max-result-window:10000}")
    private int maxResultWindow = DEFAULT_MAX_RESULT_WINDOW;

    private final ESIndexer callApiLogIndexer;
    private final ESSearcher callApiLogSearcher;
    private final ESIndexer callApiLogDetailIndexer;
    private final ESSearcher callApiLogDetailSearcher;

    public CallApiLogDao(@Autowired ApplicationProperties applicationProperties) {
        this.callApiLogIndexer = IndexerSearcherFactory.obtainIndexer(applicationProperties.getElasticSearch(), CallApiLog.class);
        this.callApiLogSearcher = IndexerSearcherFactory.obtainSearcher(applicationProperties.getElasticSearch(), CallApiLog.class);
        this.callApiLogDetailIndexer = IndexerSearcherFactory.obtainIndexer(applicationProperties.getElasticSearch(), CallApiLogDetails.class);
        this.callApiLogDetailSearcher = IndexerSearcherFactory.obtainSearcher(applicationProperties.getElasticSearch(), CallApiLogDetails.class);
    }

    /**
     * 批量写入日志 - 使用 ES Bulk API 提高性能
     * @param callApiLogs 日志列表
     */
    public void saveLogs(List<CallApiLog> callApiLogs) {
        if (callApiLogs == null || callApiLogs.isEmpty()) {
            return;
        }
        for (CallApiLog log : callApiLogs) {
            if (StringUtils.length(log.getOtherMessage()) > 10240) {
                logger.error("日志信息 ：{} otherMessage length is ：{}",
                        log.getOptApiId(), StringUtils.length(log.getOtherMessage()));
                log.setOtherMessage(log.getOtherMessage().substring(0, 10240));
            }
        }
        callApiLogIndexer.saveNewDocuments(callApiLogs);
    }

    private CallApiLogDetails createLogDetails(CallApiLog callApiLog) {
        if(callApiLog.getDetailLogs() == null || callApiLog.getDetailLogs().isEmpty()){
            return null;
        }
        CallApiLogDetails details = new CallApiLogDetails();
        details.setLogId(callApiLog.getLogId());
        details.setOptApiId(callApiLog.getOptApiId());
        details.setRunBeginTime(callApiLog.getRunBeginTime());
        int logDetailCount = callApiLog.getDetailLogs().size();
        //保留100条日志明细, 前90条，后10条
        if(logDetailCount > 100){
            List<CallApiLogDetail> detailLogs = new ArrayList<>();
            for(int i=0; i<90; i++){
                detailLogs.add(callApiLog.getDetailLogs().get(i));
            }
            CallApiLogDetail separate = new CallApiLogDetail();
            separate.setStepNo(91);
            separate.setOptNodeId("separate line");
            separate.setLogType("info");
            separate.setRunBeginTime(DatetimeOpt.currentUtilDate());
            separate.setRunEndTime(DatetimeOpt.currentUtilDate());
            separate.setLogInfo("日志明细共"+logDetailCount+"条，中间"+(logDetailCount-100)+"条被截断，仅保留100条，前90条，后10条");
            separate.setErrorPieces(0);
            separate.setSuccessPieces(0);
            detailLogs.add(separate);
            for(int i=10; i>=1; i--){
                detailLogs.add(callApiLog.getDetailLogs().get(logDetailCount-i));
            }
            details.setDetailLogs(detailLogs);
        } else {
            details.setDetailLogs(callApiLog.getDetailLogs());
        }
        return details;
    }

    /**
     * 批量写入日志详情 - 使用 ES Bulk API 提高性能
     * @param callApiLogs 日志列表
     */
    public void saveLogDetails(List<CallApiLog> callApiLogs) {
        if (callApiLogs == null || callApiLogs.isEmpty()) {
            return;
        }
        List<CallApiLogDetails> detailsList = new ArrayList<>();
        for (CallApiLog callApiLog : callApiLogs) {
            CallApiLogDetails details = createLogDetails(callApiLog);
            if(details==null) continue;
            detailsList.add(details);
        }
        callApiLogDetailIndexer.saveNewDocuments(detailsList);
    }

    public CallApiLog getLog(String logId) {
        JSONObject object = callApiLogSearcher.getDocumentById("logId", logId);
        if(object==null){
            return null;
        }
        return object.toJavaObject(CallApiLog.class);
    }

    public List<CallApiLogDetail> listLogDetails(String logId) {
        JSONObject object = callApiLogDetailSearcher.getDocumentById("logId", logId);
        if(object==null){
            return null;
        }
        return JSONArray.parseArray(object.getString("detailLogs"), CallApiLogDetail.class);
    }

    public CallApiLog getLogWithDetail(String logId) {
        CallApiLog callLog = getLog(logId);
        if(callLog==null){
            return null;
        }
        callLog.setDetailLogs(listLogDetails(logId));
        return callLog;
    }

    public void deleteLogById(String logId) {
        // 主日志和明细日志分别存储在不同的索引中，必须同时清理。
        // 即使主日志删除失败，也尝试删除明细，避免遗留孤立的明细文档。
        callApiLogIndexer.deleteDocument(logId);
        callApiLogDetailIndexer.deleteDocument(logId);
    }

    public List<Map<String, Object>> listLogsByProperties(Map<String, Object> param, PageDesc pageDesc) {
        validatePagination(pageDesc);
        for(String sKey : param.keySet()){
            if(sKey.startsWith("runBeginTime") || sKey.startsWith("runEndTime")){
                param.computeIfPresent(sKey, (k, timeValue) -> convertLocalToUTC(timeValue.toString()));
            }
        }
        Pair<Long, List<Map<String, Object>>> queryOut =
                callApiLogSearcher.search(param, StringBaseOpt.objectToString(param.get("query")), pageDesc.getPageNo(), pageDesc.getPageSize());
        pageDesc.setTotalRows(queryOut.getLeft() != null ? queryOut.getLeft().intValue() : 0);
        List<Map<String, Object>> objectList =  queryOut.getRight();
        if(objectList==null) return null;
        for(Map<String, Object> obj : objectList){
            if (obj.containsKey("runBeginTime")) {
                obj.put("runBeginTime", readSearchDate(obj.get("runBeginTime")));
            }
            if (obj.containsKey("runEndTime")) {
                obj.put("runEndTime", readSearchDate(obj.get("runEndTime")));
            }
        }
        return objectList;
    }

    private Date readSearchDate(Object value) {
        if (value instanceof String text && text.length() == 24
                && text.charAt(10) == 'T' && text.charAt(23) == 'Z') {
            // ESSearcher 将日期按 JVM 本地时间格式化，末尾 Z 是格式中的字面量，不表示 UTC。
            return DatetimeOpt.convertStringToDate(text, "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'");
        }
        JSONObject source = new JSONObject();
        source.put("date", value);
        return source.getDate("date");
    }

    /**
     * ESSearcher.search 最终使用 from/size 分页。先校验完整结果窗口，避免 ES 在深分页时
     * 返回 HTTP 400（Result window is too large）。需要遍历超过窗口的数据时，应改用
     * search_after/scroll，而不是继续增大 pageNo。
     */
    private void validatePagination(PageDesc pageDesc) {
        if (pageDesc == null) {
            return;
        }
        int pageNo = pageDesc.getPageNo();
        int pageSize = pageDesc.getPageSize();
        if (pageSize <= 0) {
            return;
        }
        if (pageNo < 1) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("dde.611.page_no_positive"));
        }
        long resultWindow = (long) (pageNo - 1) * pageSize + pageSize;
        if (resultWindow > maxResultWindow) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("dde.611.es_result_window_exceeded", maxResultWindow));
        }
    }

    private  String convertLocalToUTC(String localDateTimeStr) {
        // 解析本地时间
        DateTimeFormatter formatter = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
        LocalDateTime localDateTime = LocalDateTime.parse(localDateTimeStr, formatter);
        // 假设输入是系统默认时区的时间
        ZonedDateTime zonedLocalTime = localDateTime.atZone(ZoneId.systemDefault());
        // 转换为UTC时区
        ZonedDateTime utcTime = zonedLocalTime.withZoneSameInstant(ZoneId.of("UTC"));
        // 格式化为ISO 8601格式
        return utcTime.format(DateTimeFormatter.ISO_INSTANT);
    }

    public JSONArray statApiCallSum(String statType, String typeId, Date startDate, Date endDate){
        BoolQuery.Builder boolQueryBuilder = new BoolQuery.Builder();

        // 构建过滤条件
        if("topUnit".equalsIgnoreCase(statType)) {
            boolQueryBuilder.must(TermQuery.of(t -> t.field("topUnit").value(typeId))._toQuery());
        } else if("application".equalsIgnoreCase(statType)) {
            boolQueryBuilder.must(TermQuery.of(t -> t.field("applicationId").value(typeId))._toQuery());
        } else if("module".equalsIgnoreCase(statType)) {
            boolQueryBuilder.must(TermQuery.of(t -> t.field("moduleId").value(typeId))._toQuery());
        } else {
            boolQueryBuilder.must(TermQuery.of(t -> t.field("optApiId").value(typeId))._toQuery());
        }

        boolQueryBuilder.must(RangeQuery.of(r -> r
                .field("runBeginTime")
                .gte(JsonData.of(startDate))
                .lte(JsonData.of(endDate)))._toQuery());

        //大于5天按照天聚合， 否则按照小时聚合
        CalendarInterval interval; String dateFormat;
        if(DatetimeOpt.calcSpanDays(startDate, endDate) >= 5 ){
            interval = CalendarInterval.Day;
            dateFormat = DatetimeOpt.defaultDatePattern; // "yyyy-MM-dd";
        } else {
            interval = CalendarInterval.Hour;
            dateFormat = DatetimeOpt.datetimePattern;// "yyyy-MM-dd HH:mm:ss";
        }

        // 构建聚合 - 使用更简单的方式
        Aggregation dateHistogramAggregation = Aggregation.of(a -> a
                .dateHistogram(DateHistogramAggregation.of(d -> d
                        .field("runBeginTime")
                        .calendarInterval(interval)
                        .format(dateFormat)
                        .timeZone(ZoneId.systemDefault().toString())))
                .aggregations("errorPiecesSum", SumAggregation.of(s -> s.field("errorPieces"))._toAggregation())
                .aggregations("successPiecesSum", SumAggregation.of(s -> s.field("successPieces"))._toAggregation()));

        SearchRequest searchRequest = SearchRequest.of(s -> s
                .index(CALL_API_LOG_INDEX)
                .query(boolQueryBuilder.build()._toQuery())
                .aggregations("hourly", dateHistogramAggregation));

        JSONArray result = new JSONArray();
        ElasticsearchClient client = callApiLogSearcher.fetchClient();
        try {
            SearchResponse<JsonData> searchResponse = client.search(searchRequest, JsonData.class);
            DateHistogramAggregate dateHistogramAgg = searchResponse.aggregations().get("hourly").dateHistogram();

            for (DateHistogramBucket bucket : dateHistogramAgg.buckets().array()) {
                String keyAsString = bucket.keyAsString();
                double errorPiecesValue = bucket.aggregations().get("errorPiecesSum").sum().value();
                double successPiecesValue = bucket.aggregations().get("successPiecesSum").sum().value();

                JSONObject sums = new JSONObject();
                sums.put("runBeginTime", keyAsString);
                sums.put("errorPieces", errorPiecesValue);
                sums.put("successPieces", successPiecesValue);

                result.add(sums);
            }
        } catch (Exception e) {
            logger.error("Error occurred while processing statType: {} param: {}, start date: {}, end date: {}",
                    statType, typeId, startDate, endDate, e);
        }
        return result;
    }

    public JSONArray statCallSumByOs(String applicationId, Date startDate, Date endDate){
        BoolQuery boolQuery = BoolQuery.of(b -> b
                .must(TermQuery.of(t -> t.field("applicationId").value(applicationId))._toQuery())
                .must(RangeQuery.of(r -> r
                        .field("runBeginTime")
                        .gte(JsonData.of(startDate))
                        .lte(JsonData.of(endDate)))._toQuery()));

        // 构建聚合
        Aggregation dateHistogramAggregation = DateHistogramAggregation.of(d -> d
                .field("runBeginTime")
                .calendarInterval(CalendarInterval.Day)
                .format(DatetimeOpt.defaultDatePattern)
                .timeZone(ZoneId.systemDefault().toString()))._toAggregation();

        SearchRequest searchRequest = SearchRequest.of(s -> s
                .index(CALL_API_LOG_INDEX)
                .query(boolQuery._toQuery())
                .aggregations("daily", dateHistogramAggregation));

        JSONArray result = new JSONArray();
        ElasticsearchClient client = callApiLogSearcher.fetchClient();
        try {
            SearchResponse<JsonData> searchResponse = client.search(searchRequest, JsonData.class);
            DateHistogramAggregate dailyHistogram = searchResponse.aggregations().get("daily").dateHistogram();

            for (DateHistogramBucket dailyBucket : dailyHistogram.buckets().array()) {
                String keyAsString = dailyBucket.keyAsString();
                long docCount = dailyBucket.docCount();
                JSONObject sums = new JSONObject();
                sums.put("runBeginTime", keyAsString);
                sums.put("callSum", docCount);
                result.add(sums);
            }
        } catch (Exception e) {
            logger.error("Error occurred while processing application: {}, start date: {}, end date: {}",
                    applicationId, startDate, endDate, e);
        }
        return result;
    }

    public JSONArray statTopTask(String applicationId, String countType, int topSize, Date startDate, Date endDate)  {
        BoolQuery.Builder boolQueryBuilder = new BoolQuery.Builder()
                .must(TermQuery.of(t -> t.field("applicationId").value(applicationId))._toQuery())
                .must(RangeQuery.of(r -> r
                        .field("runBeginTime")
                        .gte(JsonData.of(startDate))
                        .lte(JsonData.of(endDate)))._toQuery());

        if("failed".equalsIgnoreCase(countType)) {
            boolQueryBuilder.must(RangeQuery.of(r -> r.field("errorPieces").gt(JsonData.of(0)))._toQuery());
        }

        // 构建聚合 - 按文档数量降序排序
        Aggregation termsAggregation = TermsAggregation.of(t -> t
                .field("optApiId")
                .size(topSize))._toAggregation();

        SearchRequest searchRequest = SearchRequest.of(s -> s
                .index(CALL_API_LOG_INDEX)
                .query(boolQueryBuilder.build()._toQuery())
                .aggregations("top_task_ids", termsAggregation));

        JSONArray result = new JSONArray();
        ElasticsearchClient client = callApiLogSearcher.fetchClient();
        try {
            SearchResponse<JsonData> searchResponse = client.search(searchRequest, JsonData.class);
            StringTermsAggregate topTaskIds = searchResponse.aggregations().get("top_task_ids").sterms();

            for (StringTermsBucket bucket : topTaskIds.buckets().array()) {
                String keyAsString = bucket.key().stringValue();
                long docCount = bucket.docCount();

                result.add(CollectionsOpt.createHashMap("optApiId", keyAsString, "callSum", docCount));
            }
        } catch (Exception e) {
            logger.error("Error occurred while processing application: {}, countType: {}, start date: {}, end date: {}",
                    applicationId, countType, startDate, endDate, e);
        }
        return result;
    }

    /**
     * 根据optId统计接口的响应时间和成功率（整体统计）
     * @param optApiId 接口ID
     * @param startDate 开始时间
     * @param endDate 结束时间
     * @return 统计结果
     */
    public JSONObject statApiEfficiency(String optApiId, Date startDate, Date endDate){
        BoolQuery boolQuery = BoolQuery.of(b -> b
                .must(TermQuery.of(t -> t.field("optApiId").value(optApiId))._toQuery())
                .must(RangeQuery.of(r -> r
                        .field("runBeginTime")
                        .gte(JsonData.of(startDate))
                        .lte(JsonData.of(endDate)))._toQuery()));

        SearchRequest searchRequest = SearchRequest.of(s -> s
                .index(CALL_API_LOG_INDEX)
                .query(boolQuery._toQuery())
                .size(1000)
                .source(sr -> sr.filter(f -> f
                        .includes("runBeginTime", "runEndTime", "successPieces", "errorPieces"))));

        JSONObject result = new JSONObject();
        ElasticsearchClient client = callApiLogSearcher.fetchClient();
        long totalResponseTime = 0;
        long totalCount = 0;
        long totalSuccessPieces = 0;
        long totalErrorPieces = 0;

        try {
            SearchResponse<JsonData> searchResponse = client.search(searchRequest, JsonData.class);
            DateTimeFormatter formatter = DateTimeFormatter.ISO_INSTANT;

            // 遍历所有匹配的文档，计算总响应时间和成功率相关数据
            for (Hit<JsonData> hit : searchResponse.hits().hits()) {
                if (hit.source() != null) {
                    JSONObject source = JSONObject.parseObject(hit.source().toJson().toString());

                    // 计算响应时间
                    String runBeginTimeStr = source.getString("runBeginTime");
                    String runEndTimeStr = source.getString("runEndTime");
                    if (runBeginTimeStr != null && runEndTimeStr != null) {
                        Instant startInstant = Instant.from(formatter.parse(runBeginTimeStr));
                        Instant endInstant = Instant.from(formatter.parse(runEndTimeStr));
                        long diffInMillis = endInstant.toEpochMilli() - startInstant.toEpochMilli();
                        totalResponseTime += diffInMillis;
                        totalCount++;
                    }

                    // 累加成功率相关数据
                    Integer successPieces = source.getInteger("successPieces");
                    Integer errorPieces = source.getInteger("errorPieces");
                    if (successPieces != null) {
                        totalSuccessPieces += successPieces;
                    }
                    if (errorPieces != null) {
                        totalErrorPieces += errorPieces;
                    }
                }
            }

            // 计算平均响应时间（毫秒）
            double avgResponseTime = totalCount > 0 ?
                    (double) totalResponseTime / totalCount : 0;
            result.put("avgResponseTime", avgResponseTime);

            // 计算成功率
            long totalPieces = totalSuccessPieces + totalErrorPieces;
            double successRate = totalPieces > 0 ?
                    (double) totalSuccessPieces / totalPieces : 0;
            result.put("successRate", successRate);

            // 添加总请求数
            result.put("totalCount", totalCount);

        } catch (Exception e) {
            logger.error("Error occurred while processing taskId: {}, start date: {}, end date: {}",
                    optApiId, startDate, endDate, e);
        }
        return result;
    }
}
