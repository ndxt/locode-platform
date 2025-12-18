package net.locode.platform.foundation.service.impl;

import co.elastic.clients.elasticsearch._types.SortOptions;
import co.elastic.clients.elasticsearch._types.SortOrder;
import co.elastic.clients.elasticsearch._types.query_dsl.BoolQuery;
import com.alibaba.fastjson2.JSON;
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
import jakarta.annotation.PostConstruct;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.OperationLogWriter;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;

@Service("optLogManager")
public class ElkOptLogManagerImpl implements OperationLogWriter {

    public static final Logger logger = LoggerFactory.getLogger(ElkOptLogManagerImpl.class);

    private final ESIndexer elkOptLogIndexer;

    private final ESSearcher elkOptLogSearcher;

    @Autowired
    public ElkOptLogManagerImpl(@Autowired ApplicationProperties applicationProperties) {
        this.elkOptLogIndexer = IndexerSearcherFactory.obtainIndexer(applicationProperties.getSystemLogEs(), OperationLog.class);
        this.elkOptLogSearcher = IndexerSearcherFactory.obtainSearcher(applicationProperties.getSystemLogEs(), OperationLog.class);
    }

    @PostConstruct
    public void init() {
        //注册日志写入器
        OperationLogCenter.registerOperationLogWriter(this);
    }

    @Override
    public void save(OperationLog operationLog) {
        //不保存没有租户信息的日志，这个应该是错误
        if (StringUtils.isBlank(operationLog.getTopUnit())) {
            return;
        }
        operationLog.setLogId(UuidOpt.getUuidAsString32());
        if (elkOptLogIndexer.saveNewDocument(operationLog) == null) {
            throw new ObjectException(500, "elasticsearch操作失败");
        }
    }

    @Override
    public void save(List<OperationLog> optLogs) {
        if (optLogs != null && !optLogs.isEmpty()) {
            for (OperationLog optLog : optLogs) {
                save(optLog);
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
        return sortBuilders;
    }

    @Override
    public List<OperationLog> listOptLog(String topUnit, Map<String, Object> filterMap, int startPos, int maxRows) {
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
            throw new ObjectException(500, "elasticsearch操作失败");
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
        try {
            BoolQuery.Builder boolQueryBuilder = new BoolQuery.Builder();
            buildQueryFilter(null, filterMap, boolQueryBuilder);

            int from = 0;
            int size = pageDesc.getPageSize();
            if(pageDesc.getPageSize() > 0) {
                from = (pageDesc.getPageNo() > 1) ? (pageDesc.getPageNo() - 1) * pageDesc.getPageSize() : 0;
            }

            Pair<Long, List<Map<String, Object>>> searchResult = elkOptLogSearcher.esSearch(
                boolQueryBuilder.build()._toQuery(), createSortBuilder(filterMap), from, size);

            JSONArray result = new JSONArray();
            String topUnit = StringBaseOpt.castObjectToString(filterMap.get("topUnit"),"");

            if (searchResult != null && searchResult.getValue() != null) {
                for (Map<String, Object> objectMap : searchResult.getValue()) {
                    OperationLog esOperationLog = JSONObject.parseObject(
                            StringBaseOpt.castObjectToString(objectMap), OperationLog.class);
                    JSONObject jsonObject = (JSONObject) JSON.toJSON(esOperationLog);
                    jsonObject.put("userName", CodeRepositoryUtil.getValue(topUnit, "userCode", esOperationLog.getUserCode(), "zh_CN"));
                    jsonObject.put("unitName", CodeRepositoryUtil.getValue(topUnit, "unitCode", esOperationLog.getUnitCode(), "zh_CN"));
                    result.add(jsonObject);
                }
                pageDesc.setTotalRows(NumberBaseOpt.castObjectToInteger(searchResult.getKey()));
            }

            return result;
        } catch (Exception e) {
            logger.error("查询异常,异常信息：" + e.getMessage());
            throw new ObjectException(ObjectException.UNKNOWN_EXCEPTION,
                "查询日志失败:"+e.getMessage(), e);
        }
    }

    @Override
    public int deleteByTime(String topUnit, String beginDate) {
        if (StringUtils.isBlank(beginDate)) {
            throw new ObjectException("请指定具体时间！");
        }
        try {
            Long date = DatetimeOpt.smartPraseDate(beginDate).getTime();
            // 使用现有的方法进行删除，需要先查询再逐个删除
            BoolQuery.Builder boolQueryBuilder = new BoolQuery.Builder();
            boolQueryBuilder.must(q -> q.range(r -> r.field("optTime").lte(co.elastic.clients.json.JsonData.of(date))))
                    .must(q -> q.term(t -> t.field("topUnit").value(topUnit)));

            // 查询需要删除的文档
            Pair<Long, List<Map<String, Object>>> searchResult = elkOptLogSearcher.esSearch(
                boolQueryBuilder.build()._toQuery(), new ArrayList<>(), 0, 1000); // 批量处理

            if (searchResult != null && searchResult.getValue() != null) {
                int deletedCount = 0;
                for (Map<String, Object> doc : searchResult.getValue()) {
                    String docId = StringBaseOpt.castObjectToString(doc.get("logId"));
                    if (StringUtils.isNotBlank(docId)) {
                        if (elkOptLogIndexer.deleteDocument(docId)) {
                            deletedCount++;
                        }
                    }
                }
                return deletedCount;
            }
            return 0;
        } catch (Exception e) {
            logger.error("删除异常,异常信息：" + e.getMessage());
            return 0;
        }
    }

    public void deleteObjectById(String docId) {
        if (!elkOptLogIndexer.deleteDocument(docId)) {
            throw new ObjectException(500, "elasticsearch操作失败");
        }
    }

    public void updateOperationLog(OperationLog operationLog, String logId) {
        operationLog.setLogId(StringUtils.isBlank(logId)?UuidOpt.getUuidAsString32():logId);
        if (elkOptLogIndexer.mergeDocument(operationLog) == null) {
            throw new ObjectException(500, "elasticsearch操作失败");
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
                   if (StringUtils.equalsAnyIgnoreCase(key, "optContent", "newValue", "oldValue", "keyWord")) {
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
        if(!StringUtils.equalsAnyIgnoreCase(field, "optTime", "topUnit", "optTag", "userCode", "unitCode", "optMethod",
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
