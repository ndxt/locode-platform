package net.locode.platform.dde.dao;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.PageDesc;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import net.locode.platform.dde.po.CallApiLog;
import net.locode.platform.dde.po.CallApiLogDetail;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * API 调用日志的本库存储实现（framework.elastic-search.enabled=false 时装配）。
 *
 * 与 EsCallApiLogStore 的形态差异（均与 ES 存储等价或更简）：
 * 明细不再单独建索引/表，整包 JSON 存主表 DETAIL_LOGS 列（ES 的 call_api_log_details
 * 本就将明细序列化为一个 JSON 字符串）；删除只需删主表；检索降级为 LIKE；
 * RUN_BEGIN_TIME 存本地时间，不做 ES 版的 convertLocalToUTC 转换。
 *
 * @author codefan@sina.com
 */
@Repository("dbCallApiLogDao")
@ConditionalOnProperty(prefix = "framework.elastic-search", name = "enabled", havingValue = "false")
public class DbCallApiLogDao extends BaseDaoImpl<CallApiLog, String> implements CallApiLogStore {

    private final static Logger logger = LoggerFactory.getLogger(DbCallApiLogDao.class);

    /** 与 ES 版保持一致的写入截断阈值。 */
    private static final int MAX_OTHER_MESSAGE_LENGTH = 10240;
    /** 明细保留条数，与 CallApiLog.MAX_DETAIL_LOGS_IN_MEMORY / ES 版一致：前 90 + 后 10。 */
    private static final int MAX_DETAIL_LOGS_KEPT = 100;
    private static final int DETAIL_HEAD_KEPT = 90;

    /** 请求侧的分页/排序控制键，不作为过滤条件。 */
    private static final Set<String> CONTROL_KEYS = Set.of("pageNo", "pageSize", "sort", "order");
    /** 需要规整为数值的过滤属性（H2 参数绑定不做列类型隐式转换）。 */
    private static final Set<String> INT_FILTER_PROPS = Set.of(
        "runDuringTime", "errorPieces", "successPieces", "apiType");
    private static final Set<String> LONG_FILTER_PROPS = Set.of(
        "nodeCount", "nodeOutcomeCount", "nodeSuccessPieces", "nodeErrorPieces",
        "nodeSuccessCount", "nodeErrorCount", "nodeWarningCount", "warningPieces");

    /** 与 ES 版一致沿用 max-result-window 键控制深分页窗口。 */
    @Value("${framework.elastic-search.max-result-window:10000}")
    private int maxResultWindow = 10_000;

    @Override
    public void saveLogs(List<CallApiLog> callApiLogs) {
        if (callApiLogs == null || callApiLogs.isEmpty()) {
            return;
        }
        for (CallApiLog log : callApiLogs) {
            if (StringUtils.length(log.getOtherMessage()) > MAX_OTHER_MESSAGE_LENGTH) {
                logger.error("日志信息 ：{} otherMessage length is ：{}",
                        log.getOptApiId(), StringUtils.length(log.getOtherMessage()));
                log.setOtherMessage(log.getOtherMessage().substring(0, MAX_OTHER_MESSAGE_LENGTH));
            }
            saveNewObject(log);
        }
    }

    /**
     * 明细整包写入主表 DETAIL_LOGS 列；超 100 条保留前 90 + 分隔行 + 后 10，与 ES 版截断规则一致。
     */
    @Override
    public void saveLogDetails(List<CallApiLog> callApiLogs) {
        if (callApiLogs == null || callApiLogs.isEmpty()) {
            return;
        }
        for (CallApiLog callApiLog : callApiLogs) {
            if (callApiLog.getDetailLogs() == null || callApiLog.getDetailLogs().isEmpty()) {
                continue;
            }
            DatabaseOptUtils.doExecuteSql(this,
                "update f_call_api_log set DETAIL_LOGS = ? where LOG_ID = ?",
                new Object[]{truncateDetailLogs(callApiLog), callApiLog.getLogId()});
        }
    }

    private String truncateDetailLogs(CallApiLog callApiLog) {
        List<CallApiLogDetail> detailLogs = callApiLog.getDetailLogs();
        if (detailLogs.size() > MAX_DETAIL_LOGS_KEPT) {
            int total = detailLogs.size();
            List<CallApiLogDetail> kept = new ArrayList<>(MAX_DETAIL_LOGS_KEPT);
            for (int i = 0; i < DETAIL_HEAD_KEPT; i++) {
                kept.add(detailLogs.get(i));
            }
            CallApiLogDetail separate = new CallApiLogDetail();
            separate.setStepNo(DETAIL_HEAD_KEPT + 1);
            separate.setOptNodeId("separate line");
            separate.setLogType("info");
            separate.setRunBeginTime(DatetimeOpt.currentUtilDate());
            separate.setRunEndTime(DatetimeOpt.currentUtilDate());
            separate.setLogInfo("日志明细共" + total + "条，中间" + (total - MAX_DETAIL_LOGS_KEPT)
                + "条被截断，仅保留" + MAX_DETAIL_LOGS_KEPT + "条，前" + DETAIL_HEAD_KEPT + "条，后10条");
            separate.setErrorPieces(0);
            separate.setSuccessPieces(0);
            kept.add(separate);
            for (int i = 10; i >= 1; i--) {
                kept.add(detailLogs.get(total - i));
            }
            detailLogs = kept;
        }
        return JSONArray.toJSONString(detailLogs);
    }

    @Override
    public CallApiLog getLog(String logId) {
        return getObjectById(logId);
    }

    @Override
    public List<CallApiLogDetail> listLogDetails(String logId) {
        Object detailLogs = DatabaseOptUtils.getScalarObjectQuery(this,
            "select DETAIL_LOGS from f_call_api_log where LOG_ID = ?", new Object[]{logId});
        if (detailLogs == null) {
            return null;
        }
        return JSONArray.parseArray(String.valueOf(detailLogs), CallApiLogDetail.class);
    }

    @Override
    public CallApiLog getLogWithDetail(String logId) {
        CallApiLog callLog = getLog(logId);
        if (callLog == null) {
            return null;
        }
        callLog.setDetailLogs(listLogDetails(logId));
        return callLog;
    }

    /**
     * 单表存储，主表明细一并删除（ES 版需双索引分别删除）。
     */
    @Override
    public void deleteLogById(String logId) {
        deleteObjectById(logId);
    }

    @Override
    public List<Map<String, Object>> listLogsByProperties(Map<String, Object> param, PageDesc pageDesc) {
        validatePagination(pageDesc);
        Map<String, Object> processed = preprocessFilters(param);
        JSONArray rows = listObjectsByPropertiesAsJson(processed, pageDesc);
        return rows == null ? null : new ArrayList<>(rows.toJavaList(JSONObject.class));
    }

    /**
     * 过滤参数预处理：
     * 1. 剥离分页/排序控制键（orderBy 归一到框架的 ORDER_BY 键，缺省 runBeginTime desc, logId desc）；
     * 2. query 全文词翻译为 requestParams/otherMessage 两列的同值 OR LIKE（g0_ 同组 or），
     *    对齐 ES 版 text 字段的 multiMatch 语义；
     * 3. 值规整：日期/数值属性转为 Date/Number —— H2 的 PreparedStatement 参数绑定
     *    不做列类型隐式转换，字符串参数与列比较会静默失配。
     */
    private Map<String, Object> preprocessFilters(Map<String, Object> param) {
        Map<String, Object> processed = new LinkedHashMap<>();
        String fullText = null;
        String sortExpr = null;
        for (Map.Entry<String, Object> entry : param.entrySet()) {
            String key = entry.getKey();
            Object value = entry.getValue();
            if (StringUtils.isBlank(key) || value == null) {
                continue;
            }
            if ("query".equals(key)) {
                fullText = String.valueOf(value);
            } else if (GeneralJsonObjectDao.SELF_ORDER_BY.equalsIgnoreCase(key)) {
                sortExpr = String.valueOf(value);
            } else if (CONTROL_KEYS.contains(key)) {
                continue;
            } else {
                processed.put(key, castFilterValue(key, value));
            }
        }
        if (StringUtils.isNotBlank(fullText)) {
            String like = "%" + escapeLike(fullText) + "%";
            processed.put("g0_requestParams_lk", like);
            processed.put("g0_otherMessage_lk", like);
        }
        // 框架排序键取 GeneralJsonObjectDao.SELF_ORDER_BY（fetchSelfOrderSql 按属性名翻译列名，
        // 并对未知排序字段抛参数异常）；buildFilterSqlPieces 会忽略该键，不会成为过滤条件。
        processed.put(GeneralJsonObjectDao.SELF_ORDER_BY,
            StringUtils.isBlank(sortExpr) ? "runBeginTime desc, logId desc" : sortExpr);
        return processed;
    }

    private Object castFilterValue(String key, Object value) {
        String prop = key.length() > 3 && key.charAt(key.length() - 3) == '_'
            ? key.substring(0, key.length() - 3) : key;
        if ("runBeginTime".equals(prop)) {
            return DatetimeOpt.castObjectToDate(value);
        }
        if (INT_FILTER_PROPS.contains(prop)) {
            return NumberBaseOpt.castObjectToInteger(value);
        }
        if (LONG_FILTER_PROPS.contains(prop)) {
            return NumberBaseOpt.castObjectToLong(value);
        }
        return value;
    }

    /**
     * DatabaseOptUtils/JdbcTemplateUtils 的原生 SQL 结果键统一转成了小写，
     * 这里按小写键读出、以 ES 契约的 camelCase 键重组。
     */
    private static JSONArray withCamelKeys(JSONArray rows, String... keys) {
        JSONArray out = new JSONArray();
        if (rows == null) {
            return out;
        }
        for (int i = 0; i < rows.size(); i++) {
            JSONObject row = rows.getJSONObject(i);
            JSONObject mapped = new JSONObject();
            for (String key : keys) {
                mapped.put(key, row.get(key.toLowerCase()));
            }
            out.add(mapped);
        }
        return out;
    }

    private static String escapeLike(String text) {
        return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    /**
     * 与 ES 版一致：pageNo 必须 ≥1；校验完整结果窗口，提示调用方改用导出而非深翻页。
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

    /**
     * 时间桶表达式：MySQL 用 DATE_FORMAT；H2（本地 profile/单测）无该函数，
     * 用 FORMATDATETIME 等价输出，保证桶键串与 ES date_histogram 的 keyAsString 一致。
     */
    private String timeBucketExpr(boolean byDay) {
        if (getDBtype() == DBType.PostgreSql) {
            return "to_char(RUN_BEGIN_TIME, '" + (byDay ? "YYYY-MM-DD" : "YYYY-MM-DD HH24:00:00") + "')";
        }
        boolean h2 = getDBtype() == DBType.H2;
        if (byDay) {
            return h2 ? "FORMATDATETIME(RUN_BEGIN_TIME, 'yyyy-MM-dd')"
                      : "DATE_FORMAT(RUN_BEGIN_TIME, '%Y-%m-%d')";
        }
        return h2 ? "FORMATDATETIME(RUN_BEGIN_TIME, 'yyyy-MM-dd HH:00:00')"
                  : "DATE_FORMAT(RUN_BEGIN_TIME, '%Y-%m-%d %H:00:00')";
    }

    @Override
    public JSONArray statApiCallSum(String statType, String typeId, Date startDate, Date endDate) {
        String typeColumn = "topUnit".equalsIgnoreCase(statType) ? "TOP_UNIT"
            : "application".equalsIgnoreCase(statType) ? "APPLICATION_ID"
            : "module".equalsIgnoreCase(statType) ? "MODULE_ID" : "OPT_API_ID";
        // 大于等于5天按照天聚合，否则按照小时聚合，与 ES 版口径一致。
        boolean byDay = DatetimeOpt.calcSpanDays(startDate, endDate) >= 5;
        String bucketExpr = timeBucketExpr(byDay);
        try {
            JSONArray rows = DatabaseOptUtils.listObjectsBySqlAsJson(this,
                "select " + bucketExpr + " as runBeginTime," +
                    " cast(sum(ERROR_PIECES) as double precision) as errorPieces," +
                    " cast(sum(SUCCESS_PIECES) as double precision) as successPieces" +
                    " from f_call_api_log" +
                    " where " + typeColumn + " = ? and RUN_BEGIN_TIME >= ? and RUN_BEGIN_TIME <= ?" +
                    " group by " + bucketExpr + " order by min(RUN_BEGIN_TIME)",
                new Object[]{typeId, startDate, endDate});
            return withCamelKeys(rows, "runBeginTime", "errorPieces", "successPieces");
        } catch (Exception e) {
            logger.error("Error occurred while processing statType: {} param: {}, start date: {}, end date: {}",
                    statType, typeId, startDate, endDate, e);
            return new JSONArray();
        }
    }

    @Override
    public JSONArray statCallSumByOs(String applicationId, Date startDate, Date endDate) {
        String bucketExpr = timeBucketExpr(true);
        try {
            JSONArray rows = DatabaseOptUtils.listObjectsBySqlAsJson(this,
                "select " + bucketExpr + " as runBeginTime, count(*) as callSum" +
                    " from f_call_api_log" +
                    " where APPLICATION_ID = ? and RUN_BEGIN_TIME >= ? and RUN_BEGIN_TIME <= ?" +
                    " group by " + bucketExpr + " order by min(RUN_BEGIN_TIME)",
                new Object[]{applicationId, startDate, endDate});
            return withCamelKeys(rows, "runBeginTime", "callSum");
        } catch (Exception e) {
            logger.error("Error occurred while processing application: {}, start date: {}, end date: {}",
                    applicationId, startDate, endDate, e);
            return new JSONArray();
        }
    }

    @Override
    public JSONArray statTopTask(String applicationId, String countType, int topSize, Date startDate, Date endDate) {
        String failedFilter = "failed".equalsIgnoreCase(countType) ? " and ERROR_PIECES > 0" : "";
        try {
            JSONArray rows = DatabaseOptUtils.listObjectsBySqlAsJson(this,
                "select OPT_API_ID as optApiId, count(*) as callSum" +
                    " from f_call_api_log" +
                    " where APPLICATION_ID = ? and RUN_BEGIN_TIME >= ? and RUN_BEGIN_TIME <= ?" + failedFilter +
                    " group by OPT_API_ID order by count(*) desc limit " + Math.max(topSize, 1),
                new Object[]{applicationId, startDate, endDate});
            return withCamelKeys(rows, "optApiId", "callSum");
        } catch (Exception e) {
            logger.error("Error occurred while processing application: {}, countType: {}, start date: {}, end date: {}",
                    applicationId, countType, startDate, endDate, e);
            return new JSONArray();
        }
    }

    /**
     * totalCount 只统计 RUN_DURING_TIME 非空的记录，对齐 ES 版逐文档累加时跳过 null 的语义。
     */
    @Override
    public JSONObject statApiEfficiency(String optApiId, Date startDate, Date endDate) {
        JSONObject result = new JSONObject();
        try {
            JSONArray rows = DatabaseOptUtils.listObjectsBySqlAsJson(this,
                "select count(RUN_DURING_TIME) as totalCount," +
                    " avg(RUN_DURING_TIME) as avgResponseTime," +
                    " sum(SUCCESS_PIECES) as successPieces," +
                    " sum(ERROR_PIECES) as errorPieces" +
                    " from f_call_api_log" +
                    " where OPT_API_ID = ? and RUN_BEGIN_TIME >= ? and RUN_BEGIN_TIME <= ?",
                new Object[]{optApiId, startDate, endDate});
            JSONObject row = rows == null || rows.isEmpty() ? new JSONObject() : rows.getJSONObject(0);
            long successPieces = NumberBaseOpt.castObjectToLong(row.get("successpieces"), 0L);
            long errorPieces = NumberBaseOpt.castObjectToLong(row.get("errorpieces"), 0L);
            long totalCount = NumberBaseOpt.castObjectToLong(row.get("totalcount"), 0L);
            result.put("avgResponseTime", row.getDoubleValue("avgresponsetime"));
            long totalPieces = successPieces + errorPieces;
            result.put("successRate", totalPieces > 0 ? (double) successPieces / totalPieces : 0);
            result.put("totalCount", totalCount);
        } catch (Exception e) {
            logger.error("Error occurred while processing taskId: {}, start date: {}, end date: {}",
                    optApiId, startDate, endDate, e);
            result.put("avgResponseTime", 0);
            result.put("successRate", 0);
            result.put("totalCount", 0);
        }
        return result;
    }
}
