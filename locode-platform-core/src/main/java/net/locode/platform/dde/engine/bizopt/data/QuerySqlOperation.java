package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.utils.*;
import com.centit.support.report.ExcelExportUtil;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.*;
import net.locode.platform.dde.po.CallApiLogDetail;
import net.locode.platform.dde.utils.*;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.system.po.UserInfo;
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
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.util.List;
import java.util.Map;

@Service("querySqlOperation")
public class QuerySqlOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(QuerySqlOperation.class);
    public static final String ALGORITHM_VERSION = "sql-query-v1";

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
     * pageNo : "页码",
     * pageSize : "每页记录数",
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
     * offlineFile : "true|false, 是否将查询结果输出为离线文件，减少大数据量查询的内存占用， 和分页属性互斥",
     * offlineFileFormat : "csv|json|excel, 离线文件格式，默认csv。offlineFile=true时有效",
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
        boolean isPaging = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isPaging", false);
        Map<String, Object> queryParams = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "queryParams");
        Map<String, Object> extraFilters = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "extraFilters");

        if (extraFilters != null && !extraFilters.isEmpty()) {
            String extendSql = " and " + GeneralJsonObjectDao.buildFilterSql(null, null, extraFilters);
            querySql = querySql.replaceAll("\\{condition}", extendSql);
            logger.info(querySql);
            queryParams = CollectionsOpt.unionTwoMap(queryParams, extraFilters);
        }
        if(OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isAppendRequestParams", false)) {
            Object requestParams = bizModel.getStackData(ConstantValue.REQUEST_PARAMS_TAG);
            queryParams = CollectionsOpt.unionTwoMap(CollectionsOpt.objectToMap(requestParams), queryParams);
        }
        boolean offlineFile = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "offlineFile", false);
        if (offlineFile) {
            String fileFormat = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "offlineFileFormat", "csv");
            FileDataSet fileDataSet = queryDatabaseToFile(databaseCode, querySql, queryParams, fileFormat, bizOptNode, dataOptContext);
            bizModel.putDataSet(bizOptNode.getId(), fileDataSet.getData());
            return BizOptUtil.createResponseSuccessData(1);
        }
        if(isPaging){
            boolean isReturnPageInfo = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isReturnPageInfo", false);
            LeftRightPair<PageDesc, JSONArray> result =
                        queryDatabase(databaseCode, querySql, queryParams, true, isReturnPageInfo, bizOptNode,dataOptContext);
            if(isReturnPageInfo){
                JSONObject jsonObj = new JSONObject();
                jsonObj.put(PageQueryResult.OBJECT_LIST_LABEL, result.getRight());
                jsonObj.put(PageQueryResult.PAGE_INFO_LABEL, result.getLeft());
                recordPagingTruncated(dataOptContext, result.getLeft(), result.getRight(),
                    result.getLeft().getPageSize());
                dataOptContext.checkOutputForPublication(jsonObj, result.getRight().size());
                bizModel.putDataSet(bizOptNode.getId(), jsonObj);
            }else{
                recordPagingTruncated(dataOptContext, result.getLeft(), result.getRight(),
                    result.getLeft().getPageSize());
                dataOptContext.checkOutputForPublication(result.getRight(), result.getRight().size());
                bizModel.putDataSet(bizOptNode.getId(), result.getRight());
            }
            return BizOptUtil.createResponseSuccessData(DataSetOptUtil.fetchDataSize(result.getRight()));
        }else{
            boolean firstRowAsObject = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "firstRowAsObject", false);
            LeftRightPair<PageDesc, JSONArray> result =
                    queryDatabase(databaseCode, querySql, queryParams, false, false, bizOptNode,dataOptContext);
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
                dataOptContext.recordCurrentTruncated(false);
                dataOptContext.checkOutputForPublication(result.getRight(), result.getRight().size());
                bizModel.putDataSet(bizOptNode.getId(), result.getRight());
                return BizOptUtil.createResponseSuccessData(DataSetOptUtil.fetchDataSize(result.getRight()));
            }
        }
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
            queryDatabase(final String databaseCode, final String sqlSen, final Map<String, Object> params,
                          final boolean isPaging, final boolean isReturnPageInfo,
                         final OptNode bizOptNode, final DataOptContext dataOptContext) throws Exception {

        DataService databaseInfo = metaDataCache.getDataService(databaseCode);
        Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
        QueryAndNamedParams qap = translateSql(sqlSen, params, bizOptNode, dataOptContext);
        Map<String, Object> paramsMap = CollectionsOpt.unionTwoMap(qap.getParams(), params);
        // 添加分页查询属性
        if(isPaging){
            int pn = NumberBaseOpt.castObjectToInteger(paramsMap.get("pageNo"),1);
            int ps = NumberBaseOpt.castObjectToInteger(paramsMap.get("pageSize"),20);
            PageDesc pageDesc = new PageDesc(pn, ps);

            String pagingSql = ps < 1 ? qap.getQuery() :
                    QueryUtils.buildLimitQuerySQL(qap.getQuery(), pageDesc.getRowStart(), pageDesc.getPageSize(),
                            false, databaseInfo.getDBType());

            int maxOutputRows = effectiveFetchLimit(dataOptContext, ps);
            if (maxOutputRows > 0 && (ps < 1 || maxOutputRows < ps)) {
                pagingSql = QueryUtils.buildLimitQuerySQL(qap.getQuery(), pageDesc.getRowStart(), maxOutputRows,
                    false, databaseInfo.getDBType());
            }
            JSONArray jsonArray = findObjectsByNamedSqlAsJSON(conn, pagingSql, paramsMap, dataOptContext);
            int resSize = jsonArray == null ? 0 : jsonArray.size();
            if(isReturnPageInfo) {
                // 分页，并且不是最后一页
                if (ps > 0 && resSize == ps) {
                    String sGetCountSql = QueryUtils.buildGetCountSQL(qap.getQuery());
                    Object obj = getScalarObjectQuery(conn, sGetCountSql, paramsMap, dataOptContext);
                    pageDesc.setTotalRows(NumberBaseOpt.castObjectToInteger(obj));
                } else {
                    if (ps > 0) { // 最后一页
                        pageDesc.setTotalRows((pn - 1) * ps + resSize);
                    } else { //错误的分页数据
                        pageDesc.setTotalRows(resSize);
                    }
                }
            }
            return LeftRightPair.of(pageDesc, jsonArray);
        } else {
            int fetchLimit = effectiveFetchLimit(dataOptContext, 0);
            String query = fetchLimit > 0
                ? QueryUtils.buildLimitQuerySQL(qap.getQuery(), 0, fetchLimit, false, databaseInfo.getDBType())
                : qap.getQuery();
            JSONArray jsonArray = findObjectsByNamedSqlAsJSON(conn, query, paramsMap, dataOptContext);
            return LeftRightPair.of(PageDesc.createNotPaging(), jsonArray);
        }
    }

    private static int effectiveFetchLimit(DataOptContext context, int requested) {
        long max = context.getExecutionLimits() == null
            ? DataOptExecutionLimits.UNLIMITED : context.getExecutionLimits().getMaxOutputRows();
        if (max < 0) {
            return requested;
        }
        long hard = max == Long.MAX_VALUE ? Integer.MAX_VALUE : max + 1L;
        if (requested > 0) {
            hard = Math.min(hard, requested);
        }
        return (int) Math.min(Integer.MAX_VALUE, hard);
    }

    private static JSONArray findObjectsByNamedSqlAsJSON(Connection conn, String sql,
                                                          Map<String, Object> values,
                                                          DataOptContext context) throws Exception {
        QueryAndParams qap = QueryAndParams.createFromQueryAndNamedParams(
            new QueryAndNamedParams(sql, values));
        try (PreparedStatement stmt = conn.prepareStatement(qap.getQuery())) {
            DdeJdbcTimeouts.apply(stmt, context);
            DatabaseAccess.setQueryStmtParameters(stmt, qap.getParams());
            try (ResultSet rs = stmt.executeQuery()) {
                return DatabaseAccess.fetchResultSetToJSONArray(rs, null);
            }
        }
    }

    private static Object getScalarObjectQuery(Connection conn, String sql,
                                                Map<String, Object> values,
                                                DataOptContext context) throws Exception {
        QueryAndParams qap = QueryAndParams.createFromQueryAndNamedParams(
            new QueryAndNamedParams(sql, values));
        try (PreparedStatement stmt = conn.prepareStatement(qap.getQuery())) {
            DdeJdbcTimeouts.apply(stmt, context);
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
        UserInfo userDetails = dataOptContext.getCurrentUser();
        String topUnit = dataOptContext.fetchTopUnit();
        QueryAndNamedParams qap = null;
        if (userDetails != null) {
            List<String> filters = dataScopePowerManager.listUserDataFiltersByApiId(topUnit,
                    userDetails.getUserCode(), dataOptContext.getOptApiInfo().getOptApiId());
            if (filters != null) {
                DataPowerFilter dataPowerFilter = dataScopePowerManager.createUserDataPowerFilter(userDetails, topUnit,
                        dataOptContext.getOptApiInfo().getApplicationId());
                dataPowerFilter.addSourceData(params);
                qap = dataPowerFilter.translateQuery(sqlSen, filters);
            }
        }
        if (qap == null) {
            qap = QueryUtils.translateQuery(sqlSen, params);
        }
        if (params != null && Boolean.parseBoolean(StringBaseOpt.castObjectToString(params.get("__debugSql"), "false"))) {
            logger.error("SqlQuery debug apiId={}, nodeId={}, rawSql={}, mergedParamNames={}, translatedSql={}, translatedParamNames={}",
                    dataOptContext.getOptApiInfo().getOptApiId(), bizOptNode.getId(),
                    SensitiveDataRedactor.redactSql(sqlSen), SensitiveDataRedactor.parameterNames(params),
                    SensitiveDataRedactor.redactSql(qap.getQuery()),
                    SensitiveDataRedactor.parameterNames(qap.getParams()));
        }
        if ( ConstantValue.RUN_TYPE_DEBUG.equals(dataOptContext.getRunType()) ||
                ConstantValue.LOGLEVEL_TYPE_DEBUG == dataOptContext.getLogLevel() ||
                (ConstantValue.LOGLEVEL_TYPE_INFO == dataOptContext.getLogLevel()
                        && ConstantValue.LOGLEVEL_TYPE_DEBUG == bizOptNode.getLogLevel()) ) {
            CallApiLogDetail detailLog = BizOptUtil.createLogDetail(bizOptNode, dataOptContext);
            detailLog.setLogInfo("sql=" + SensitiveDataRedactor.redactSql(qap.getQuery())
                + ", parameterNames=" + SensitiveDataRedactor.parameterNames(qap.getParams()));
        }
        return qap;
    }

    /**
     * 将SQL查询结果流式写入临时文件，返回 FileDataSet
     */
    private FileDataSet queryDatabaseToFile(String databaseCode, String sqlSen, Map<String, Object> params,
                                            String fileFormat, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        DataService databaseInfo = metaDataCache.getDataService(databaseCode);
        Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
        QueryAndNamedParams qnp = translateSql(sqlSen, params, bizOptNode, dataOptContext);

        QueryAndParams qap = QueryAndParams.createFromQueryAndNamedParams(qnp);
        try (PreparedStatement stmt = conn.prepareStatement(qap.getQuery())) {
            DdeJdbcTimeouts.apply(stmt, dataOptContext);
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
                    case "json" -> writeResultSetToJson(rs, fieldNames, columnCount, tempFilePath, dataOptContext);
                    case "excel" -> writeResultSetToExcel(rs, fieldNames, columnCount, tempFilePath, dataOptContext);
                    default -> writeResultSetToCsv(rs, fieldNames, columnCount, tempFilePath, dataOptContext);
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
                                     String filePath, DataOptContext context) throws Exception {
        long rowCount = 0;
        try (BufferedWriter writer = new BufferedWriter(
                new OutputStreamWriter(new FileOutputStream(filePath), StandardCharsets.UTF_8));
             CSVPrinter csvPrinter = CSVFormat.EXCEL.print(writer)) {
            csvPrinter.printRecord((Object[]) fieldNames);
            Object[] values = new Object[columnCount];
            while (rs.next()) {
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
                                      String filePath, DataOptContext context) throws Exception {
        long rowCount = 0;
        try (BufferedWriter writer = new BufferedWriter(
                new OutputStreamWriter(new FileOutputStream(filePath), StandardCharsets.UTF_8))) {
            writer.write('[');
            while (rs.next()) {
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
                                       String filePath, DataOptContext context) throws Exception {
        long rowCount = 0;
        try (SXSSFWorkbook workbook = new SXSSFWorkbook(200)) {
            SXSSFSheet sheet = workbook.createSheet("Sheet1");
            Row headerRow = sheet.createRow(0);
            for (int i = 0; i < columnCount; i++) {
                Cell cell = headerRow.createCell(i);
                cell.setCellValue(fieldNames[i]);
            }
            while (rs.next()) {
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
