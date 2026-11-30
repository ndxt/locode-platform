package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.Lexer;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.utils.*;
import com.centit.support.report.ExcelExportUtil;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.*;
import net.locode.platform.dde.po.CallApiLogDetail;
import net.locode.platform.dde.service.DataScopePowerManager;
import net.locode.platform.dde.utils.*;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;
import org.apache.commons.lang3.StringUtils;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.xssf.streaming.SXSSFSheet;
import org.apache.poi.xssf.streaming.SXSSFWorkbook;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.sql.*;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

@Service("querySqlOperation")
public class QuerySqlOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(QuerySqlOperation.class);
    public static final String ALGORITHM_VERSION = "sql-query-v1";
    private static final int MAX_FETCH_SIZE = 100000;
    private static final long MAX_TIMEOUT_SECONDS = 86400L;

    static record SqlReadOptions(int fetchSize, int limit, long timeoutMillis) { }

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
     * pageNo : "页码；isPaging=true 时也是批次序号（从1开始）",
     * pageSize : "每页记录数；isPaging=true 时也是单批读取大小",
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
     * fetchSize : "可选 JDBC ResultSet fetch size，正数且不超过平台上限",
     * limit : "可选单次节点最大读取行数，-1 表示不额外限制",
     * timeoutSeconds : "可选查询超时秒数，与节点/API deadline 取较小值",
     * offlineFile : "true|false, 是否将查询结果输出为离线文件，减少大数据量查询的内存占用， 和分页属性互斥",
     * offlineFileFormat : "csv|json|excel, 离线文件格式，默认csv。offlineFile=true时有效",
     * querySql 仅允许只读 SELECT/WITH 查询（可有外层括号与一个末尾分号）；禁止多语句、DML/DDL 和带副作用的 CTE。
     * extraFilters 只能是字段名/过滤后缀到条件值的结构化 Map（字段名为安全标识符），不能拼接任意 SQL。
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 查询的数据
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        dataOptContext.recordCurrentInputCount(0);
        dataOptContext.clearCurrentTruncatedKnowledge();
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String databaseCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"databaseId",  null);
        String querySql = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "querySql", null);
        if(StringUtils.isBlank(databaseCode) || StringUtils.isBlank(querySql)){
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new String[]{"databaseCode or querySql"}, dataOptContext.getLocale()));
        }
        DataService databaseInfo = metaDataCache.getDataService(databaseCode);
        if (databaseInfo == null) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                messageSource.getMessage("dde.604.database_not_found",
                    new String[]{databaseCode}, dataOptContext.getLocale()));
        }
        querySql = validateReadOnlySql(querySql);
        boolean isPaging = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isPaging", false);
        boolean firstRowAsObject = OptNodeParamUtil.getBooleanParam(
            bizOptNode, varTrans, "firstRowAsObject", false);
        boolean offlineFile = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "offlineFile", false);
        boolean isReturnPageInfo = OptNodeParamUtil.getBooleanParam(
            bizOptNode, varTrans, "isReturnPageInfo", false);
        validateOutputModes(firstRowAsObject, offlineFile, isPaging, isReturnPageInfo);
        SqlReadOptions readOptions = resolveReadOptions(bizOptNode, varTrans);

        Map<String, Object> configuredQueryParams =
            OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "queryParams");
        Map<String, Object> queryParams = configuredQueryParams == null
            ? new HashMap<>() : new HashMap<>(configuredQueryParams);
        putConfiguredParam(bizOptNode, varTrans, queryParams, "pageNo");
        putConfiguredParam(bizOptNode, varTrans, queryParams, "pageSize");
        Map<String, Object> extraFilters = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "extraFilters");

        if (extraFilters != null && !extraFilters.isEmpty()) {
            validateExtraFilters(extraFilters);
            if (!querySql.contains("{condition}")) {
                // 配置了过滤条件但 SQL 中没有挂载点：拒绝而不是静默丢弃，避免过滤失效
                throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    I18nSupport.getMessage("dde.614.sqlquery_condition_placeholder_missing"));
            }
            String extendSql = " and " + GeneralJsonObjectDao.buildFilterSql(null, null, extraFilters);
            querySql = querySql.replace("{condition}", extendSql);
            logger.debug("sqlQuery extraFilters applied: {}", SensitiveDataRedactor.redactSql(querySql));
            queryParams = CollectionsOpt.unionTwoMap(queryParams, extraFilters);
        }
        if(OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isAppendRequestParams", false)) {
            Object requestParams = bizModel.getStackData(ConstantValue.REQUEST_PARAMS_TAG);
            queryParams = CollectionsOpt.unionTwoMap(CollectionsOpt.objectToMap(requestParams), queryParams);
        }
        if (offlineFile) {
            String fileFormat = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "offlineFileFormat", "csv");
            FileDataSet fileDataSet = queryDatabaseToFile(
                databaseInfo, querySql, queryParams, fileFormat, bizOptNode, dataOptContext, readOptions);
            bizModel.putDataSet(bizOptNode.getId(), fileDataSet.getData());
            return BizOptUtil.createResponseSuccessData(1);
        }
        if(isPaging){
            LeftRightPair<PageDesc, JSONArray> result =
                        queryDatabase(databaseInfo, querySql, queryParams, true, isReturnPageInfo,
                            bizOptNode, dataOptContext, readOptions);
            boolean explicitlyTruncated = applyExplicitLimit(result.getRight(), readOptions);
            if(isReturnPageInfo){
                JSONObject jsonObj = new JSONObject();
                jsonObj.put(PageQueryResult.OBJECT_LIST_LABEL, result.getRight());
                jsonObj.put(PageQueryResult.PAGE_INFO_LABEL, result.getLeft());
                recordPagingTruncated(dataOptContext, result.getLeft(), result.getRight(),
                    result.getLeft().getPageSize());
                if (explicitlyTruncated) {
                    dataOptContext.recordCurrentTruncated(true);
                }
                dataOptContext.checkOutputForPublication(jsonObj, result.getRight().size());
                bizModel.putDataSet(bizOptNode.getId(), jsonObj);
            }else{
                recordPagingTruncated(dataOptContext, result.getLeft(), result.getRight(),
                    result.getLeft().getPageSize());
                if (explicitlyTruncated) {
                    dataOptContext.recordCurrentTruncated(true);
                }
                dataOptContext.checkOutputForPublication(result.getRight(), result.getRight().size());
                bizModel.putDataSet(bizOptNode.getId(), result.getRight());
            }
            return BizOptUtil.createResponseSuccessData(DataSetOptUtil.fetchDataSize(result.getRight()));
        }else{
            LeftRightPair<PageDesc, JSONArray> result =
                    queryDatabase(databaseInfo, querySql, queryParams, false, false,
                        bizOptNode, dataOptContext, readOptions);
            boolean explicitlyTruncated = applyExplicitLimit(result.getRight(), readOptions);
            if(firstRowAsObject){
                if(!result.getRight().isEmpty()) {
                    dataOptContext.recordCurrentTruncated(result.getRight().size() > 1);
                    Object firstRow = result.getRight().get(0);
                    dataOptContext.checkOutputForPublication(firstRow, 1);
                    bizModel.putDataSet(bizOptNode.getId(), firstRow);
                    return BizOptUtil.createResponseSuccessData(1);
                }
                dataOptContext.recordCurrentTruncated(false);
                return BizOptUtil.createResponseSuccessData(0);
            }else{
                dataOptContext.recordCurrentTruncated(explicitlyTruncated);
                dataOptContext.checkOutputForPublication(result.getRight(), result.getRight().size());
                bizModel.putDataSet(bizOptNode.getId(), result.getRight());
                return BizOptUtil.createResponseSuccessData(DataSetOptUtil.fetchDataSize(result.getRight()));
            }
        }
    }

    static String validateReadOnlySql(String sql) {
        SqlQueryText text = scanQuerySql(sql.trim());
        String executableSql = text.executable().toLowerCase(Locale.ROOT).trim();
        if (!(executableSql.startsWith("select") || executableSql.startsWith("with")
            || executableSql.startsWith("("))) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                I18nSupport.getMessage("dde.614.sqlquery_select_only"));
        }
        // A CTE may start with "with" and still finish in an UPDATE/DELETE.  Remove
        // quoted text/comments before checking DML tokens so a literal such as
        // 'update' does not cause a false positive.
        if (text.selectInto()
            || ((executableSql.startsWith("with") || executableSql.startsWith("("))
            && executableSql.matches("(?s).*\\b(insert|update|delete|merge|alter|drop|truncate|create)\\b.*"))) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                I18nSupport.getMessage("dde.614.sqlquery_readonly_select_only"));
        }
        return text.query();
    }

    private record SqlQueryText(String query, String executable, boolean selectInto) { }

    /** One scan identifies the final separator and executable keywords without rewriting literals. */
    private static SqlQueryText scanQuerySql(String sql) {
        boolean hasSeparator = sql.indexOf(';') >= 0;
        Lexer lexer = new Lexer(sql, Lexer.LANG_TYPE_SQL);
        StringBuilder executable = new StringBuilder();
        int statementEnd = 0;
        boolean terminated = false;
        boolean selectInto = false;
        boolean parameterDescriptor = false;
        String previousToken = "";
        while (true) {
            // Boundary scanning must recognize -- after a separator, not parse signed operands.
            lexer.setCanAcceptOpt(true);
            String token = lexer.getARegularWord();
            if (token == null && hasSeparator) throw invalidQueryStatement();
            if (token == null || token.isEmpty()) break;
            int end = lexer.getCurrPos();
            if ("--".equals(token)) {
                // -- without following whitespace has different meanings in SQL and MySQL.
                if (hasSeparator && end < sql.length() && !isSqlCommentWhitespace(sql.charAt(end)))
                    throw invalidQueryStatement();
                while (end < sql.length() && sql.charAt(end) != '\r' && sql.charAt(end) != '\n') end++;
                if (hasSeparator && end < sql.length() && sql.charAt(end) == '\r'
                    && (end + 1 == sql.length() || sql.charAt(end + 1) != '\n'))
                    throw invalidQueryStatement();
                if (end == sql.length()) break;
                lexer.setPosition(end);
                continue;
            }
            if ("/*".equals(token)) {
                int close = sql.indexOf("*/", end);
                int nested = sql.indexOf("/*", end);
                if (hasSeparator && (close < 0 || (nested >= 0 && nested < close)
                    || sql.startsWith("!", end) || sql.regionMatches(true, end, "M!", 0, 2)))
                    throw invalidQueryStatement();
                if (close < 0 || close + 2 == sql.length()) break;
                lexer.setPosition(close + 2);
                continue;
            }
            if (terminated) throw invalidQueryStatement();
            char first = token.charAt(0);
            boolean quoted = first == '\'' || first == '"' || first == '`';
            if (hasSeparator && quoted) {
                int start = end - token.length();
                // Alternative/escape quote syntaxes and session-dependent backslash escaping
                // are deliberately not inferred by this small terminator normalizer.
                if (start > 0 && "qQeE".indexOf(sql.charAt(start - 1)) >= 0) throw invalidQueryStatement();
                int escapes = 0;
                for (int at = token.length() - 2; at >= 0 && token.charAt(at) == '\\'; at--) escapes++;
                if ((escapes & 1) != 0) throw invalidQueryStatement();
                if (parameterDescriptor && token.indexOf(']') >= 0)
                    throw invalidQueryStatement();
            }
            // # comments/operators depend on the SQL dialect; do not let their quotes hide a separator.
            if (hasSeparator && "#".equals(token)) throw invalidQueryStatement();
            if (hasSeparator && "$".equals(token) && (end == sql.length() || sql.charAt(end) != '{'))
                throw invalidQueryStatement();
            if (";".equals(token)) {
                if (statementEnd == 0) throw invalidQueryStatement();
                terminated = true;
            } else {
                statementEnd = end;
                if (quoted) executable.append(" '' ");
                else {
                    executable.append(token).append(' ');
                    if ("[".equals(token)) parameterDescriptor = true;
                    else if ("|".equals(token) || "]".equals(token)) parameterDescriptor = false;
                    // Only actual tokens affect DSL descriptors and named/qualified references.
                    if ("into".equalsIgnoreCase(token) && !parameterDescriptor
                        && !":".equals(previousToken) && !".".equals(previousToken)) selectInto = true;
                }
            }
            previousToken = token;
        }
        // Drop trailing trivia as well: a final line comment must not swallow paging/count SQL.
        return new SqlQueryText(hasSeparator ? sql.substring(0, statementEnd).stripTrailing() : sql,
            executable.toString(), selectInto);
    }

    private static ObjectException invalidQueryStatement() {
        return new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
            I18nSupport.getMessage("dde.614.sqlquery_single_readonly_only"));
    }

    private static boolean isSqlCommentWhitespace(char value) {
        return value == ' ' || (value >= '\t' && value <= '\r');
    }

    static void validateOutputModes(boolean firstRowAsObject, boolean offlineFile,
                                    boolean isPaging, boolean isReturnPageInfo) {
        if ((firstRowAsObject && (offlineFile || isPaging)) || (offlineFile && isPaging)
            || (isReturnPageInfo && !isPaging)) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                I18nSupport.getMessage("dde.614.sqlquery_output_mode_exclusive"));
        }
    }

    static void validateExtraFilters(Map<String, Object> extraFilters) {
        if (extraFilters == null) return;
        for (String key : extraFilters.keySet()) {
            if (key == null || !key.matches("[A-Za-z_][A-Za-z0-9_]*")) {
                throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    I18nSupport.getMessage("dde.614.sqlquery_extra_filters_invalid_field"));
            }
        }
    }

    private static SqlReadOptions resolveReadOptions(OptNode node, BizModelJSONTransform trans) {
        int fetchSize = OptNodeParamUtil.getIntParam(node, trans, "fetchSize", -1);
        int limit = OptNodeParamUtil.getIntParam(node, trans, "limit", -1);
        long timeoutSeconds = OptNodeParamUtil.getLongParam(node, trans, "timeoutSeconds", -1);
        if (fetchSize < -1 || fetchSize > MAX_FETCH_SIZE || limit == 0 || limit < -1
            || timeoutSeconds == 0 || timeoutSeconds < -1 || timeoutSeconds > MAX_TIMEOUT_SECONDS) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                I18nSupport.getMessage("dde.614.sqlquery_read_option_invalid"));
        }
        return new SqlReadOptions(fetchSize, limit,
            timeoutSeconds < 0 ? -1 : timeoutSeconds * 1000L);
    }

    private static void putConfiguredParam(OptNode node, BizModelJSONTransform trans,
                                           Map<String, Object> params, String name) {
        if (node.getCallParams() != null && node.getCallParams().containsKey(name)) {
            Object value = OptNodeParamUtil.getParam(node, trans, name);
            if (value != null) {
                params.put(name, value);
            }
        }
    }

    private static void configureStatement(PreparedStatement statement, DataOptContext context,
                                           SqlReadOptions readOptions) throws SQLException {
        if (readOptions.fetchSize() > 0) {
            statement.setFetchSize(readOptions.fetchSize());
        }
        DdeJdbcTimeouts.apply(statement, context, readOptions.timeoutMillis());
    }

    static boolean applyExplicitLimit(JSONArray rows, SqlReadOptions readOptions) {
        if (rows == null || readOptions.limit() <= 0 || rows.size() <= readOptions.limit()) {
            return false;
        }
        while (rows.size() > readOptions.limit()) {
            rows.remove(rows.size() - 1);
        }
        return true;
    }

    private static boolean hasMore(PageDesc pageDesc, JSONArray rows) {
        return pageDesc != null && pageDesc.getTotalRows() >= 0
            && pageDesc.getTotalRows() > pageDesc.getRowStart() + (rows == null ? 0 : rows.size());
    }

    private static void recordPagingTruncated(DataOptContext context, PageDesc pageDesc,
                                               JSONArray rows, int requestedPageSize) {
        if (pageDesc != null && pageDesc.getTotalRows() >= 0) {
            context.recordCurrentTruncated(hasMore(pageDesc, rows));
        } else if (requestedPageSize > 0 && rows != null && rows.size() < requestedPageSize) {
            context.recordCurrentTruncated(false);
        } else {
            context.clearCurrentTruncatedKnowledge();
        }
    }

    private LeftRightPair<PageDesc, JSONArray>
            queryDatabase(final DataService databaseInfo, final String sqlSen, final Map<String, Object> params,
                          final boolean isPaging, final boolean isReturnPageInfo,
                         final OptNode bizOptNode, final DataOptContext dataOptContext,
                         final SqlReadOptions readOptions) throws Exception {

        Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
        QueryAndNamedParams qap = translateSql(sqlSen, params, bizOptNode, dataOptContext);
        // 数据范围注入参数（__rs_ 前缀）不可被调用方参数覆盖，同名不同值直接拒绝
        Map<String, Object> paramsMap = DataScopePowerUtil.mergeTranslatedParams(qap, params);
        // 添加分页查询属性
        if(isPaging){
            int pn = NumberBaseOpt.castObjectToInteger(paramsMap.get("pageNo"),1);
            int ps = NumberBaseOpt.castObjectToInteger(paramsMap.get("pageSize"),20);
            PageDesc pageDesc = new PageDesc(pn, ps);

            String pagingSql = ps < 1 ? qap.getQuery() :
                    QueryUtils.buildLimitQuerySQL(qap.getQuery(), pageDesc.getRowStart(), pageDesc.getPageSize(),
                            false, databaseInfo.getDBType());

            int maxOutputRows = effectiveFetchLimit(dataOptContext, ps, readOptions.limit());
            if (maxOutputRows > 0 && (ps < 1 || maxOutputRows < ps)) {
                pagingSql = QueryUtils.buildLimitQuerySQL(qap.getQuery(), pageDesc.getRowStart(), maxOutputRows,
                    false, databaseInfo.getDBType());
            }
            JSONArray jsonArray = findObjectsByNamedSqlAsJSON(
                conn, pagingSql, paramsMap, dataOptContext, readOptions);
            int resSize = jsonArray == null ? 0 : jsonArray.size();
            if(isReturnPageInfo) {
                // limit 小于 pageSize 时当前页可能被截断，无法据此推断总数，标记为未知避免误判为最后一页。
                if (readOptions.limit() > 0 && readOptions.limit() < ps) {
                    pageDesc.setTotalRows(-1);
                } else if (ps > 0 && (resSize == ps || (resSize == 0 && pn > 1))) {
                    // 满页或越过末页的空页都不能根据当前页长度推断总数。
                    String sGetCountSql = SqlStatementAnalyzer.buildGetCountSQL(qap.getQuery());
                    Object obj = getScalarObjectQuery(
                        conn, sGetCountSql, paramsMap, dataOptContext, readOptions);
                    pageDesc.setTotalRows(NumberBaseOpt.castObjectToInteger(obj));
                } else if (ps > 0) { // 最后一页
                    pageDesc.setTotalRows((pn - 1) * ps + resSize);
                } else { //错误的分页数据
                    pageDesc.setTotalRows(resSize);
                }
            }
            return LeftRightPair.of(pageDesc, jsonArray);
        } else {
            int fetchLimit = effectiveFetchLimit(dataOptContext, 0, readOptions.limit());
            // Oracle forbids FOR UPDATE inside the ROWNUM wrapper. Keep the lock query
            // intact and enforce the same budget (+1 sentinel) on the JDBC statement.
            boolean jdbcRowLimit = SqlStatementAnalyzer.isOracleLockQuery(qap.getQuery(), databaseInfo.getDBType());
            String query = fetchLimit > 0 && !jdbcRowLimit
                ? QueryUtils.buildLimitQuerySQL(qap.getQuery(), 0, fetchLimit, false, databaseInfo.getDBType())
                : qap.getQuery();
            JSONArray jsonArray = findObjectsByNamedSqlAsJSON(
                conn, query, paramsMap, dataOptContext, readOptions, jdbcRowLimit ? fetchLimit : 0);
            return LeftRightPair.of(PageDesc.createNotPaging(), jsonArray);
        }
    }

    private static int effectiveFetchLimit(DataOptContext context, int requested, int configuredLimit) {
        long max = context.getExecutionLimits() == null
            ? DataOptExecutionLimits.UNLIMITED : context.getExecutionLimits().getMaxOutputRows();
        long hard = max < 0 || max == Long.MAX_VALUE ? Integer.MAX_VALUE : max + 1L;
        if (requested > 0) {
            hard = Math.min(hard, requested);
        }
        if (configuredLimit > 0) {
            hard = Math.min(hard, configuredLimit + 1L);
        }
        return (int) Math.min(Integer.MAX_VALUE, hard);
    }

    private static JSONArray findObjectsByNamedSqlAsJSON(Connection conn, String sql,
                                                          Map<String, Object> values,
                                                          DataOptContext context,
                                                          SqlReadOptions readOptions) throws Exception {
        return findObjectsByNamedSqlAsJSON(conn, sql, values, context, readOptions, 0);
    }

    private static JSONArray findObjectsByNamedSqlAsJSON(Connection conn, String sql,
                                                          Map<String, Object> values,
                                                          DataOptContext context,
                                                          SqlReadOptions readOptions, int maxRows) throws Exception {
        QueryAndParams qap = QueryAndParams.createFromQueryAndNamedParams(
            new QueryAndNamedParams(sql, values));
        try (PreparedStatement stmt = conn.prepareStatement(qap.getQuery())) {
            configureStatement(stmt, context, readOptions);
            if (maxRows > 0) {
                stmt.setMaxRows(maxRows);
            }
            DatabaseAccess.setQueryStmtParameters(stmt, qap.getParams());
            try (ResultSet rs = stmt.executeQuery()) {
                return DatabaseAccess.fetchResultSetToJSONArray(rs, null);
            }
        }
    }

    private static Object getScalarObjectQuery(Connection conn, String sql,
                                                Map<String, Object> values,
                                                DataOptContext context,
                                                SqlReadOptions readOptions) throws Exception {
        QueryAndParams qap = QueryAndParams.createFromQueryAndNamedParams(
            new QueryAndNamedParams(sql, values));
        try (PreparedStatement stmt = conn.prepareStatement(qap.getQuery())) {
            configureStatement(stmt, context, readOptions);
            DatabaseAccess.setQueryStmtParameters(stmt, qap.getParams());
            try (ResultSet rs = stmt.executeQuery()) {
                return rs.next() ? rs.getObject(1) : null;
            }
        }
    }

    /**
     * SQL翻译：数据权限过滤 + 参数绑定 + debug日志
     */
    private QueryAndNamedParams translateSql(String sqlSen, Map<String, Object> params,
                                             OptNode bizOptNode, DataOptContext dataOptContext) {
        QueryAndNamedParams qap = DataScopePowerUtil.translateSqlWithDataScope(
                dataScopePowerManager, sqlSen, params, dataOptContext);
        if (qap == null) {
            qap = ParamsDrivenSQL.translateQuery(sqlSen, params);
        }
        // Parameter-driven SQL can emit a different statement. Validate the actual JDBC input
        // before paging/count wrapping or the shared offline-export path uses it.
        qap = new QueryAndNamedParams(validateReadOnlySql(qap.getQuery()), qap.getParams());
        if (params != null && Boolean.parseBoolean(StringBaseOpt.castObjectToString(params.get("__debugSql"), "false"))) {
            // 调用方显式要求的 SQL 调试输出，用 info 而非 error，避免污染错误监控
            logger.info("SqlQuery debug apiId={}, nodeId={}, rawSql={}, mergedParamNames={}, translatedSql={}, translatedParamNames={}",
                    dataOptContext.getOptApiInfo().getOptApiId(), bizOptNode.getId(),
                    SensitiveDataRedactor.redactSql(sqlSen), SensitiveDataRedactor.parameterNames(params),
                    SensitiveDataRedactor.redactSql(qap.getQuery()),
                    SensitiveDataRedactor.parameterNames(qap.getParams()));
        }
        // getLogLevel() 返回包装类型 Integer，未配置时为 null：先判空再比较，避免拆箱 NPE
        Integer apiLogLevel = dataOptContext.getLogLevel();
        if ( ConstantValue.RUN_TYPE_DEBUG.equals(dataOptContext.getRunType()) ||
                (apiLogLevel != null && (apiLogLevel == ConstantValue.LOGLEVEL_TYPE_DEBUG
                        || (apiLogLevel == ConstantValue.LOGLEVEL_TYPE_INFO
                                && ConstantValue.LOGLEVEL_TYPE_DEBUG == bizOptNode.getLogLevel()))) ) {
            CallApiLogDetail detailLog = BizOptUtil.createLogDetail(bizOptNode, dataOptContext);
            detailLog.setLogInfo("sql=" + SensitiveDataRedactor.redactSql(qap.getQuery())
                + ", parameterNames=" + SensitiveDataRedactor.parameterNames(qap.getParams()));
        }
        return qap;
    }

    /**
     * 将SQL查询结果流式写入临时文件，返回 FileDataSet
     */
    private FileDataSet queryDatabaseToFile(DataService databaseInfo, String sqlSen, Map<String, Object> params,
                                            String fileFormat, OptNode bizOptNode, DataOptContext dataOptContext,
                                            SqlReadOptions readOptions) throws Exception {
        Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
        QueryAndNamedParams qnp = translateSql(sqlSen, params, bizOptNode, dataOptContext);

        QueryAndParams qap = QueryAndParams.createFromQueryAndNamedParams(qnp);
        try (PreparedStatement stmt = conn.prepareStatement(qap.getQuery())) {
            configureStatement(stmt, dataOptContext, readOptions);
            DatabaseAccess.setQueryStmtParameters(stmt, qap.getParams());
            String tempFilePath = null;
            try (ResultSet rs = stmt.executeQuery()) {
                ResultSetMetaData metaData = rs.getMetaData();
                int columnCount = metaData.getColumnCount();
                String[] fieldNames = new String[columnCount];
                for (int i = 0; i < columnCount; i++) {
                    fieldNames[i] = FieldType.mapPropName(metaData.getColumnLabel(i + 1));
                }
                String ext = resolveFileExtension(fileFormat);
                tempFilePath = SystemTempFileUtils.getRandomTempFilePath(ext);

                long rowCount = switch (fileFormat.toLowerCase()) {
                    case "json" -> writeResultSetToJson(
                        rs, fieldNames, columnCount, tempFilePath, dataOptContext, readOptions);
                    case "excel" -> writeResultSetToExcel(
                        rs, fieldNames, columnCount, tempFilePath, dataOptContext, readOptions);
                    default -> writeResultSetToCsv(
                        rs, fieldNames, columnCount, tempFilePath, dataOptContext, readOptions);
                };

                File tempFile = new File(tempFilePath);
                String fileName = "query_" + DatetimeOpt.convertDateToString(
                        DatetimeOpt.currentUtilDate(), "yyyyMMdd_HHmmss") + "." + ext;
                long fileSize = tempFile.length();
                // 先以文件引用形态完成唯一一次输出限额检查，再打开流对外发布。
                // 超限或后续打开失败时删除临时文件，避免泄漏；不对文件内容做 JSON 序列化。
                FileDataSet fileDataSet = new FileDataSet();
                fileDataSet.setFileContent(fileName, fileSize, null);
                try {
                    dataOptContext.markOutputChecked(fileDataSet.getData(), 1, fileSize);
                    fileDataSet.setFileData(new FileInputStream(tempFile));
                } catch (Exception e) {
                    deleteTempFile(tempFile, e);
                    throw e;
                }
                logger.info("离线文件查询完成 - format: {}, rows: {}, file: {}", fileFormat, rowCount, tempFilePath);
                return fileDataSet;
            } catch (Exception e) {
                // 生成/限额阶段失败时不留下不可见的临时文件。
                if (tempFilePath != null) {
                    deleteTempFile(new File(tempFilePath), e);
                }
                throw e;
            }
        }
    }

    private static void deleteTempFile(File tempFile, Exception failure) {
        try {
            Files.deleteIfExists(tempFile.toPath());
        } catch (IOException cleanupException) {
            failure.addSuppressed(cleanupException);
        }
    }

    private static String resolveFileExtension(String fileFormat) {
        return switch (fileFormat.toLowerCase()) {
            case "json" -> "json";
            case "excel" -> "xlsx";
            default -> "csv";
        };
    }

    private long writeResultSetToCsv(ResultSet rs, String[] fieldNames, int columnCount,
                                     String filePath, DataOptContext context,
                                     SqlReadOptions readOptions) throws Exception {
        long rowCount = 0;
        try (BufferedWriter writer = new BufferedWriter(
                new OutputStreamWriter(new FileOutputStream(filePath), StandardCharsets.UTF_8));
             CSVPrinter csvPrinter = CSVFormat.EXCEL.print(writer)) {
            csvPrinter.printRecord((Object[]) fieldNames);
            Object[] values = new Object[columnCount];
            while (rs.next()) {
                if (readOptions.limit() > 0 && rowCount >= readOptions.limit()) {
                    context.recordCurrentTruncated(true);
                    break;
                }
                context.checkOutputRows(rowCount + 1);
                for (int i = 0; i < columnCount; i++) {
                    values[i] = StringBaseOpt.castObjectToString(rs.getObject(i + 1), "");
                }
                csvPrinter.printRecord(values);
                rowCount++;
            }
        }
        return rowCount;
    }

    private long writeResultSetToJson(ResultSet rs, String[] fieldNames, int columnCount,
                                      String filePath, DataOptContext context,
                                      SqlReadOptions readOptions) throws Exception {
        long rowCount = 0;
        try (BufferedWriter writer = new BufferedWriter(
                new OutputStreamWriter(new FileOutputStream(filePath), StandardCharsets.UTF_8))) {
            writer.write('[');
            while (rs.next()) {
                if (readOptions.limit() > 0 && rowCount >= readOptions.limit()) {
                    context.recordCurrentTruncated(true);
                    break;
                }
                context.checkOutputRows(rowCount + 1);
                if (rowCount > 0) {
                    writer.write(',');
                }
                JSONObject row = new JSONObject();
                for (int i = 0; i < columnCount; i++) {
                    Object val = rs.getObject(i + 1);
                    if (val != null) {
                        if (val instanceof java.time.LocalDateTime || val instanceof java.time.LocalDate) {
                            row.put(fieldNames[i], DatetimeOpt.castObjectToDate(val));
                        } else {
                            row.put(fieldNames[i], val);
                        }
                    }
                }
                writer.write(row.toJSONString());
                rowCount++;
            }
            writer.write(']');
        }
        return rowCount;
    }

    private long writeResultSetToExcel(ResultSet rs, String[] fieldNames, int columnCount,
                                       String filePath, DataOptContext context,
                                       SqlReadOptions readOptions) throws Exception {
        long rowCount = 0;
        try (SXSSFWorkbook workbook = new SXSSFWorkbook(200)) {
            SXSSFSheet sheet = workbook.createSheet("Sheet1");
            Row headerRow = sheet.createRow(0);
            for (int i = 0; i < columnCount; i++) {
                Cell cell = headerRow.createCell(i);
                cell.setCellValue(fieldNames[i]);
            }
            while (rs.next()) {
                if (readOptions.limit() > 0 && rowCount >= readOptions.limit()) {
                    context.recordCurrentTruncated(true);
                    break;
                }
                context.checkOutputRows(rowCount + 1);
                Row dataRow = sheet.createRow((int) rowCount + 1);
                for (int i = 0; i < columnCount; i++) {
                    Cell cell = dataRow.createCell(i);
                    ExcelExportUtil.setCellValue(cell, rs.getObject(i + 1));
                }
                rowCount++;
            }
            try (FileOutputStream fos = new FileOutputStream(filePath)) {
                workbook.write(fos);
            }
        }
        return rowCount;
    }
}
