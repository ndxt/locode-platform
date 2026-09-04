package net.locode.platform.dde.engine.bizopt.data;

import com.alibaba.fastjson2.JSON;
import com.centit.support.algorithm.*;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.metadata.TableInfo;
import com.centit.support.database.utils.DatabaseAccess;
import com.centit.support.database.utils.FieldType;
import com.centit.support.database.utils.ParamsDrivenSQL;
import com.centit.support.database.utils.QueryLogUtils;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.bizopt.logic.MapDataOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.service.DataScopePowerManager;
import net.locode.platform.dde.utils.*;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.TransactionOutcome;
import net.locode.platform.resource.transaction.TransactionOutcomeException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.sql.*;
import java.util.*;

/**
 * type: sqlWrite
 * 数据写入操作，支持 insert / update / merge / insertIgnore
 */
@Service("writeSqlOperation")
public class WriteSqlOperation implements BizOperation {
    public static final String ALGORITHM_VERSION = "sql-write-v1";
    private static final String WRITER_RESULT_TAG = "__rmdb_writer_result";
    private static final String WRITER_RESULT_MSG_TAG = "__rmdb_writer_result_msg";
    private static final int INT_BATCH_NUM = 1000;
    private static final int MAX_BATCH_NUM = 10000;
    private static final Logger logger = LoggerFactory.getLogger(WriteSqlOperation.class);

    @Autowired
    private MetaDataCache metaDataCache;
    @Autowired
    private MessageSource messageSource;
    @Autowired
    private DataScopePowerManager dataScopePowerManager;

    // ======================== 内部辅助类 ========================
    /** 写入操作的上下文，封装多个方法间传递的公共参数 */
    private static class WriteContext {
        final BizModelJSONTransform varTrans;
        final OptNode bizOptNode;
        final DataService databaseInfo;
        final MetaTable tableInfo;
        final List<Map<String, Object>> optData;
        final Map<String, String> fieldMap;
        final DataOptContext dataOptContext;
        final int batchSize;
        /** true=merge（存在则更新），false=insertIgnore（存在则跳过） */
        final boolean mergeData;

        WriteContext(BizModelJSONTransform varTrans, OptNode bizOptNode,
                     DataService databaseInfo, MetaTable tableInfo,
                     List<Map<String, Object>> optData, Map<String, String> fieldMap,
                     boolean mergeData, int batchSize, DataOptContext dataOptContext) {
            this.varTrans = varTrans;
            this.bizOptNode = bizOptNode;
            this.databaseInfo = databaseInfo;
            this.tableInfo = tableInfo;
            this.optData = optData;
            this.fieldMap = fieldMap;
            this.mergeData = mergeData;
            this.batchSize = batchSize;
            this.dataOptContext = dataOptContext;
        }

        Connection fetchConnection() throws SQLException {
            return AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
        }

        WriteContext withData(List<Map<String, Object>> batchData) {
            return new WriteContext(varTrans, bizOptNode, databaseInfo, tableInfo,
                batchData, fieldMap, mergeData, batchSize, dataOptContext);
        }
    }

    /** 写入操作的结果 */
    private static class WriteResult {
        final int savedCount;
        final String message;
        final List<String> committedSegments;
        final String transactionStatus;

        private WriteResult(int savedCount, String message) {
            this(savedCount, message, List.of(), null);
        }

        private WriteResult(int savedCount, String message,
                            List<String> committedSegments, String transactionStatus) {
            this.savedCount = savedCount;
            this.message = message;
            this.committedSegments = List.copyOf(committedSegments);
            this.transactionStatus = transactionStatus;
        }

        static WriteResult success(int count) {
            return new WriteResult(count, null);
        }

        static WriteResult partial(int savedCount, String message) {
            return new WriteResult(savedCount, message);
        }

        WriteResult withCommittedSegments(List<String> segments, String status) {
            return new WriteResult(savedCount, message, segments, status);
        }

        ResponseData toResponse(int dataSize) {
            Map<String, Object> response = new LinkedHashMap<>();
            response.put("success", savedCount);
            response.put("error", dataSize - savedCount);
            if (!committedSegments.isEmpty()) {
                response.put("committedSegments", committedSegments);
            }
            if (transactionStatus != null) {
                response.put("transactionStatus", transactionStatus);
            }
            if (message != null) {
                return ResponseData.makeErrorMessageWithData(response,
                    dataSize == savedCount ? ResponseData.RESULT_OK : ResponseData.ERROR_PROCESS_ERROR,
                    message);
            }
            return ResponseData.makeResponseData(response);
        }
    }

    /** 逐条写入的行操作接口，用于统一 insert/update/merge 的逐条处理逻辑 */
    @FunctionalInterface
    private interface SingleRowWriter {
        void write(Connection conn, Map<String, Object> object) throws SQLException;
    }

    // ======================== 主入口 ========================
    /**
     * 使用sql更改数据库中的数据
     * databaseId : "数据库资源ID, 不需要显示指定，跟随tableId",
     * tableId : "元数据表ID",
     * writeType : "insert | merge | update | insertIgnore",
     * saveAsWhole : "true | false , 整体提交，还是逐条提交",
     * batchSize : "可选 JDBC batch 大小，默认1000，范围1-10000",
     * transactionMode : "可选 flow | batch；省略时由 saveAsWhole 推导，flow 为整个流程事务，batch 为每批事务",
     * errorPolicy : "可选 stop | continue；批次事务 continue 时失败批次回滚并继续，flow + continue 非法",
     * resultTag : "写入结果标记项， saveAsWhole = false 有效",
     * resultMsgTag : "写入结果信息标记项，一般错误时会添加， saveAsWhole = false 有效",
     * data:{
     *    "__type__": "variable",
     *    "value": "变量， 数据集就用这个",
     *}，
     * 未配置新增批策略参数时，完全保留 saveAsWhole 的既有事务和逐行结果语义；显式策略冲突时失败。
     * 输入为对象或数组时输出保持同形，自动生成主键回写输入对象；错误消息不携带完整数据行。
     * fieldMap:{
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "数据库中的字段"，
     *        value: "数据中的字段, 或者表达式，可以为空 ",
     *      }
     *    ]
     *}，
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 写入后的数据，如果数据有自动增长字段，则数据会有变化，如果没有不会变化
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        dataOptContext.recordCurrentTruncated(false);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        // 1. 参数提取和校验
        String tableId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "tableId", null);
        MetaTable tableInfo = metaDataCache.getTableInfoWithRelations(tableId);
        if (tableInfo == null) {
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.table_not_found", new String[]{tableId}, dataOptContext.getLocale()));
        }
        DataService databaseInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        if (databaseInfo == null) {
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.database_not_found", new String[]{tableInfo.getServiceId()}, dataOptContext.getLocale()));
        }
        Object writeData = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        if (writeData == null) {
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"data"}, dataOptContext.getLocale()));
        }
        Map<String, String> fieldMap = OptNodeParamUtil.getStringMapParam(bizOptNode, varTrans, "fieldMap");
        if (fieldMap == null || fieldMap.isEmpty()) {
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.PARAMETER_NOT_CORRECT,
                    messageSource.getMessage("dde.614.parameter_not_correct", new String[]{"fieldMap"}, dataOptContext.getLocale()));
        }
        // 2. 构建上下文
        List<Map<String, Object>> optData = DataSetOptUtil.objectToDataList(writeData);
        int inputCount = optData.size();
        dataOptContext.recordCurrentInputCount(inputCount);
        dataOptContext.checkInputRows(inputCount);
        dataOptContext.checkOutputRows(inputCount);
        // 数据范围权限：写入前按 writeType 分派行级校验（insert 校验新行 / update 校验数据库旧行 /
        // merge 按存在性拆分），不在范围内的数据拒绝写入
        String writeType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "writeType", "merge");
        DataScopePowerUtil.ResolvedDataScope scope = DataScopePowerUtil.resolveDataScopeFilter(
                dataScopePowerManager, null, dataOptContext);
        if (scope != null) {
            checkWriteDataScope(writeType, tableInfo, databaseInfo, varTrans, fieldMap,
                    optData, scope, dataOptContext);
        }
        // 写入过程中可能回填主键/逐行结果，无法无复制地提前证明最终字节数。
        dataOptContext.rejectInPlaceMaxBytes("sqlWrite");
        boolean saveAsWhole = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "saveAsWhole", false);
        int batchSize;
        try {
            batchSize = resolveBatchSize(
                OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "batchSize", INT_BATCH_NUM));
        } catch (ObjectException invalidBatchSize) {
            return BizOptUtil.createResponseData(0, 1, ObjectException.PARAMETER_NOT_CORRECT,
                invalidBatchSize.getMessage());
        }
        boolean explicitBatchPolicy = hasConfiguredParam(bizOptNode, "transactionMode")
            || hasConfiguredParam(bizOptNode, "errorPolicy");
        String transactionMode = normalizePolicy(
            OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "transactionMode", null));
        String errorPolicy = normalizePolicy(
            OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "errorPolicy", null));
        if (explicitBatchPolicy) {
            if (transactionMode == null) {
                transactionMode = saveAsWhole ? "flow" : "batch";
            }
            if (errorPolicy == null) {
                errorPolicy = saveAsWhole ? "stop" : "continue";
            }
            if (!"flow".equals(transactionMode) && !"batch".equals(transactionMode)) {
                return invalidWritePolicy(messageSource, dataOptContext, "transactionMode");
            }
            if (!"stop".equals(errorPolicy) && !"continue".equals(errorPolicy)) {
                return invalidWritePolicy(messageSource, dataOptContext, "errorPolicy");
            }
            if ("flow".equals(transactionMode) && "continue".equals(errorPolicy)) {
                return invalidWritePolicy(messageSource, dataOptContext, "flow + continue");
            }
            if (saveAsWhole && "batch".equals(transactionMode)) {
                return invalidWritePolicy(messageSource, dataOptContext,
                    "saveAsWhole=true 与 transactionMode=batch");
            }
        }
        WriteContext ctx = new WriteContext(varTrans, bizOptNode, databaseInfo,
                tableInfo, optData, fieldMap, "merge".equals(writeType), batchSize, dataOptContext);
        // 3. 按写入类型和提交策略分发
        int dataSize = DataSetOptUtil.fetchDataSize(optData);
        long nodeTimeout = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "timeOut", -1);
        long resourceTimeout = com.centit.support.algorithm.NumberBaseOpt.castObjectToLong(
            databaseInfo.getExtProp("timeout"), -1L);
        try (DdeJdbcTimeouts.NetworkTimeoutScope ignored =
                 DdeJdbcTimeouts.applyNetworkTimeout(databaseInfo, dataOptContext,
                     dataOptContext.effectiveTimeoutMillis(nodeTimeout, resourceTimeout))) {
            WriteResult result;
            if (explicitBatchPolicy) {
                result = "flow".equals(transactionMode)
                    ? runWholeBatch(ctx, writeType)
                    : runCommittedBatches(ctx, writeType, "continue".equals(errorPolicy));
            } else {
                result = switch (writeType) {
                    case "insert" -> saveAsWhole ? batchInsert(ctx) : insertOneByOne(ctx);
                    case "update" -> saveAsWhole ? batchUpdate(ctx) : updateOneByOne(ctx);
                    default -> // merge ｜ insertIgnore
                            saveAsWhole ? batchMerge(ctx) : mergeOneByOne(ctx);
                };
            }
            // 4. 统一写回结果；不在逐行循环中发布。
            dataOptContext.checkExecutionAllowed();
            // 保持节点数据集与 data 输入的顶层形态一致；optData 中的 Map 仍是原记录引用。
            bizModel.putDataSet(bizOptNode.getId(), writeData);
            return result.toResponse(dataSize);
        }
    }

    private static boolean hasConfiguredParam(OptNode node, String name) {
        return node.getCallParams() != null && node.getCallParams().containsKey(name);
    }

    static int resolveBatchSize(int batchSize) {
        if (batchSize < 1 || batchSize > MAX_BATCH_NUM) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                I18nSupport.getMessage("dde.614.batch_size_range", MAX_BATCH_NUM));
        }
        return batchSize;
    }

    private static String normalizePolicy(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim().toLowerCase(java.util.Locale.ROOT);
    }

    private static ResponseData invalidWritePolicy(MessageSource messageSource,
                                                   DataOptContext context, String parameter) {
        return ResponseData.makeErrorMessage(ObjectException.PARAMETER_NOT_CORRECT,
            messageSource.getMessage("dde.614.parameter_not_correct",
                new Object[]{parameter}, context.getLocale()));
    }

    private static WriteResult runWholeBatch(WriteContext context, String writeType) throws SQLException {
        return switch (writeType) {
            case "insert" -> batchInsert(context);
            case "update" -> batchUpdate(context);
            default -> batchMerge(context);
        };
    }

    private static WriteResult runCommittedBatches(WriteContext context, String writeType,
                                                   boolean continueOnError) throws SQLException {
        int savedCount = 0;
        StringBuilder errors = new StringBuilder();
        List<String> committedSegments = new ArrayList<>();
        for (int start = 0; start < context.optData.size(); start += context.batchSize) {
            int end = Math.min(context.optData.size(), start + context.batchSize);
            WriteContext batchContext = context.withData(context.optData.subList(start, end));
            Connection connection = batchContext.fetchConnection();
            WriteResult result;
            try {
                result = runWholeBatch(batchContext, writeType);
            } catch (SQLException exception) {
                try {
                    connection.rollback();
                } catch (SQLException rollbackException) {
                    exception.addSuppressed(rollbackException);
                    throw rollbackFailedOutcome(context, exception,
                        "rows:" + start + "-" + (end - 1));
                }
                if (!continueOnError) {
                    throw exception;
                }
                errors.append("sqlWrite batch failed: rows ")
                    .append(start).append('-').append(end - 1).append("\n");
                continue;
            }
            try {
                connection.commit();
                savedCount += result.savedCount;
                committedSegments.add("rows:" + start + "-" + (end - 1));
            } catch (SQLException commitException) {
                AbstractSourceConnectThreadHolder.markInDoubt(context.databaseInfo, commitException);
                throw inDoubtOutcome(context, commitException, committedSegments,
                    "rows:" + start + "-" + (end - 1));
            }
        }
        WriteResult result = errors.isEmpty() ? WriteResult.success(savedCount)
            : WriteResult.partial(savedCount, errors.toString());
        return result.withCommittedSegments(committedSegments,
            committedSegments.isEmpty() ? (errors.isEmpty() ? "COMMITTED" : "ROLLED_BACK")
                : (errors.isEmpty() ? "COMMITTED" : "PARTIALLY_COMMITTED"));
    }

    private static TransactionOutcomeException inDoubtOutcome(WriteContext context,
                                                               SQLException cause,
                                                               List<String> committedSegments,
                                                               String attemptedSegment) {
        List<String> committed = new ArrayList<>(committedSegments);
        List<String> inDoubt = List.of(resourceKey(context.databaseInfo) + "(" +
            (cause.getMessage() == null ? "commit failed" : cause.getMessage()) + ")");
        TransactionOutcome outcome = new TransactionOutcome("commit", "IN_DOUBT",
            List.of(resourceKey(context.databaseInfo)), committed.isEmpty()
                ? List.of() : List.of(resourceKey(context.databaseInfo)), List.of(),
            List.of(attemptedSegment), inDoubt, committed);
        return new TransactionOutcomeException(outcome, cause);
    }

    private static TransactionOutcomeException rollbackFailedOutcome(WriteContext context,
                                                                       SQLException cause,
                                                                       String attemptedSegment) {
        TransactionOutcome outcome = new TransactionOutcome("rollback", "ROLLBACK_FAILED",
            List.of(resourceKey(context.databaseInfo)), List.of(), List.of(),
            List.of(attemptedSegment), List.of(), List.of());
        return new TransactionOutcomeException(outcome, cause);
    }

    private static String resourceKey(DataService service) {
        return service.getServiceType() + ":" + service.getDatabaseCode();
    }

    // ======================== 数据类型转换 ========================
    private static Map<String, Object> prepareObjectForSave(TableInfo tableInfo, Map<String, Object> object) {
        for (TableField col : tableInfo.getColumns()) {
            Object fieldValue = object.get(col.getPropertyName());
            if (fieldValue != null) {
                switch (col.getFieldType()) {
                    case FieldType.DATE, FieldType.DATETIME ->
                        object.put(col.getPropertyName(), DatetimeOpt.castObjectToDate(fieldValue));
                    case FieldType.TIMESTAMP ->
                        object.put(col.getPropertyName(), DatetimeOpt.castObjectToSqlTimestamp(fieldValue));
                    case FieldType.INTEGER, FieldType.LONG ->
                        object.put(col.getPropertyName(), NumberBaseOpt.castObjectToLong(fieldValue));
                    case FieldType.MONEY ->
                        object.put(col.getPropertyName(), NumberBaseOpt.castObjectToBigDecimal(fieldValue));
                    case FieldType.FLOAT, FieldType.DOUBLE, FieldType.NUMBER ->
                        object.put(col.getPropertyName(), NumberBaseOpt.castObjectToNumber(fieldValue));
                    case FieldType.STRING, FieldType.TEXT ->
                        object.put(col.getPropertyName(), StringBaseOpt.castObjectToString(fieldValue));
                    case FieldType.BOOLEAN ->
                        object.put(col.getPropertyName(),
                                BooleanBaseOpt.castObjectToBoolean(fieldValue, false) ?
                                        BooleanBaseOpt.ONE_CHAR_TRUE : BooleanBaseOpt.ONE_CHAR_FALSE);
                    case FieldType.BYTE_ARRAY, FieldType.FILE ->
                        object.put(col.getPropertyName(), ByteBaseOpt.castObjectToBytes(fieldValue));
                    default -> { }
                }
            }
        }
        return object;
    }

    /** 准备单行数据：字段映射 + 类型转换 */
    private static Map<String, Object> prepareRow(WriteContext ctx,
            Map<String, Object> object, int rowIndex, int rowCount) {
        return prepareObjectForSave(ctx.tableInfo,
                MapDataOperation.mapDataRow(ctx.varTrans, object, rowIndex, rowCount, ctx.fieldMap.entrySet()));
    }

    private static PreparedStatement prepareStatement(WriteContext ctx, Connection conn,
                                                       String sql) throws SQLException {
        PreparedStatement statement = conn.prepareStatement(sql);
        DdeJdbcTimeouts.apply(statement, ctx.dataOptContext);
        return statement;
    }

    private static PreparedStatement prepareGeneratedStatement(WriteContext ctx, Connection conn,
                                                                String sql) throws SQLException {
        PreparedStatement statement = conn.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS);
        DdeJdbcTimeouts.apply(statement, ctx.dataOptContext);
        return statement;
    }

    // ======================== 批量操作辅助方法 ========================
    /** 执行批量语句并回填自增主键ID。异常不在此方法内包装，由调用方统一处理。 */
    private static void executeBatchAndFetchIds(PreparedStatement stmt,
            List<Map<String, Object>> savedObjects, MetaColumn genKeyCol) throws SQLException {
        stmt.executeBatch();
        if (genKeyCol != null) {
            try (ResultSet rs = stmt.getGeneratedKeys()) {
                fetchObjectsId(savedObjects, rs, genKeyCol);
            }
        }
    }

    private static void fetchObjectsId(List<Map<String, Object>> objects, ResultSet rs, MetaColumn column) throws SQLException {
        if (rs == null) {
            throw new SQLException("generated keys result is unavailable");
        }
        int i = 0, l = objects.size();
        while (rs.next()) {
            if (i >= l) {
                throw new SQLException("generated keys count exceeds batch rows");
            }
            objects.get(i).put(column.getPropertyName(), rs.getObject(1));
            i++;
        }
        if (i != l) {
            throw new SQLException("generated keys count does not match batch rows");
        }
    }

    /**
     * 构造批量执行失败时的行号定位信息（1-based 全局行号），随异常消息输出用于排障。
     * 只含行号不含行数据：rewriteBatchedStatements 下 JDBC 批量被改写为多值语句、驱动无法按行归因，
     * 附带猜测的具体行反而可能误导；行号区间在任何驱动配置下都真实。
     *
     * @param stmtType  失败的语句类型（merge 场景区分 insert / update，其余传 null）
     * @param fromRow   失败批次覆盖的首行全局行号（含）
     * @param toRow     失败批次覆盖的末行全局行号（含）
     * @param totalRows 本次写入的总行数
     */
    private static Map<String, Object> batchFailureInfo(String stmtType, int fromRow, int toRow, int totalRows) {
        Map<String, Object> info = new LinkedHashMap<>(6);
        if (stmtType != null) {
            info.put("failedStmt", stmtType);
        }
        info.put("failedRows", fromRow == toRow ? String.valueOf(fromRow) : fromRow + "-" + toRow);
        info.put("totalRows", totalRows);
        return info;
    }

    // ======================== 批量写入（整体提交） ========================
    /** 批量插入 */
    private static WriteResult batchInsert(WriteContext ctx) throws SQLException {
        String insertSql = GeneralJsonObjectDao.buildInsertSql(ctx.tableInfo, ctx.fieldMap.keySet());
        Connection conn = ctx.fetchConnection();
        LeftRightPair<String, List<String>> sqlPair = ParamsDrivenSQL.transNamedParamSqlToParamSql(insertSql);
        boolean hasGenKeys = ctx.tableInfo.hasGeneratedKeys();
        MetaColumn genKeyCol = hasGenKeys ? ctx.tableInfo.fetchGeneratedKey() : null;
        int rowIndex = 0;
        int rowCount = ctx.optData.size();
        QueryLogUtils.printSql(logger, sqlPair.getLeft(), sqlPair.getRight());
        List<Map<String, Object>> savedObjects = new ArrayList<>(ctx.batchSize);
        Map<String, Object> failureInfo = null;
        try (PreparedStatement stmt = hasGenKeys
                ? prepareGeneratedStatement(ctx, conn, sqlPair.getLeft())
                : prepareStatement(ctx, conn, sqlPair.getLeft())) {
            for (Map<String, Object> object : ctx.optData) {
                ctx.dataOptContext.checkExecutionAllowed();
                Map<String, Object> row = prepareRow(ctx, object, rowIndex, rowCount);
                savedObjects.add(object);
                DatabaseAccess.setQueryStmtParameters(stmt, sqlPair.getRight(), row);
                rowIndex++;
                stmt.addBatch();
                if (rowIndex % ctx.batchSize == 0) {
                    try {
                        executeBatchAndFetchIds(stmt, savedObjects, genKeyCol);
                    } catch (SQLException e) {
                        failureInfo = batchFailureInfo(null, rowIndex - ctx.batchSize + 1, rowIndex, rowCount);
                        throw e;
                    }
                    savedObjects.clear();
                    stmt.clearBatch();
                }
            }
            if (rowIndex % ctx.batchSize > 0) {
                try {
                    executeBatchAndFetchIds(stmt, savedObjects, genKeyCol);
                } catch (SQLException e) {
                    failureInfo = batchFailureInfo(null, rowIndex - rowIndex % ctx.batchSize + 1, rowIndex, rowCount);
                    throw e;
                }
            }
        } catch (SQLException e) {
            if (failureInfo != null) {
                throw DatabaseAccess.createAccessExceptionWithData(sqlPair.getLeft(), e, failureInfo);
            }
            throw DatabaseAccess.createAccessExceptionWithData(sqlPair.getLeft(), e);
        }
        return WriteResult.success(rowIndex);
    }

    /** 批量更新 */
    private static WriteResult batchUpdate(WriteContext ctx) throws SQLException {
        String sql = GeneralJsonObjectDao.buildUpdateSql(ctx.tableInfo, ctx.fieldMap.keySet())
                + " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(ctx.tableInfo, null);
        LeftRightPair<String, List<String>> updateSqlPair = ParamsDrivenSQL.transNamedParamSqlToParamSql(sql);
        Connection conn = ctx.fetchConnection();
        int rowCount = ctx.optData.size();
        int rowIndex = 0;
        Map<String, Object> currentOptData = null;
        Map<String, Object> failureInfo = null;
        try (PreparedStatement updateStmt = prepareStatement(ctx, conn, updateSqlPair.getLeft())) {
            for (Map<String, Object> object : ctx.optData) {
                ctx.dataOptContext.checkExecutionAllowed();
                currentOptData = prepareRow(ctx, object, rowIndex, rowCount);
                DatabaseAccess.setQueryStmtParameters(updateStmt, updateSqlPair.getRight(), currentOptData);
                rowIndex++;
                updateStmt.addBatch();
                if (rowIndex % ctx.batchSize == 0) {
                    try {
                        updateStmt.executeBatch();
                    } catch (SQLException e) {
                        failureInfo = batchFailureInfo(null, rowIndex - ctx.batchSize + 1, rowIndex, rowCount);
                        throw e;
                    }
                    updateStmt.clearBatch();
                }
            }
            if (rowIndex % ctx.batchSize > 0) {
                try {
                    updateStmt.executeBatch();
                } catch (SQLException e) {
                    failureInfo = batchFailureInfo(null, rowIndex - rowIndex % ctx.batchSize + 1, rowIndex, rowCount);
                    throw e;
                }
                updateStmt.clearBatch();
            }
        } catch (SQLException e) {
            if (failureInfo != null) {
                throw DatabaseAccess.createAccessExceptionWithData(updateSqlPair.getLeft(), e, failureInfo);
            }
            throw DatabaseAccess.createAccessExceptionWithData(updateSqlPair.getLeft(), e);
        }
        return WriteResult.success(rowIndex);
    }

    /** 批量合并（merge / insertIgnore） */
    private static WriteResult batchMerge(WriteContext ctx) throws SQLException {
        String sql = GeneralJsonObjectDao.buildInsertSql(ctx.tableInfo, ctx.fieldMap.keySet());
        LeftRightPair<String, List<String>> insertSqlPair = ParamsDrivenSQL.transNamedParamSqlToParamSql(sql);
        sql = GeneralJsonObjectDao.buildUpdateSql(ctx.tableInfo, ctx.fieldMap.keySet())
                + " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(ctx.tableInfo, null);
        LeftRightPair<String, List<String>> updateSqlPair = ParamsDrivenSQL.transNamedParamSqlToParamSql(sql);
        Connection conn = ctx.fetchConnection();
        MetaColumn genKeyCol = ctx.tableInfo.fetchGeneratedKey();
        boolean needFetchId = ctx.tableInfo.hasGeneratedKeys() && genKeyCol != null;
        int rowCount = ctx.optData.size();
        // B 优化：批量 prepare + 批量存在性检查（IN 查询），消除 merge 逐行 select count 的 N+1。
        // 不改变写入语义（存在则 update / 不存在则 insert），仅把存在性判断从逐行改为每批一次。
        List<Map<String, Object>> preparedRows = new ArrayList<>(rowCount);
        for (int rowIndex = 0; rowIndex < rowCount; rowIndex++) {
            preparedRows.add(prepareRow(ctx, ctx.optData.get(rowIndex), rowIndex, rowCount));
        }
        List<String> pkPropertyNames = pkPropertyNames(ctx.tableInfo);
        Set<String> existsKeys = pkPropertyNames.isEmpty()
            ? Collections.emptySet()
            : batchCheckExists(ctx, conn, preparedRows, pkPropertyNames);
        try (PreparedStatement insertStmt = needFetchId
                     ? prepareGeneratedStatement(ctx, conn, insertSqlPair.getLeft())
                     : prepareStatement(ctx, conn, insertSqlPair.getLeft());
             PreparedStatement updateStmt = prepareStatement(ctx, conn, updateSqlPair.getLeft())) {
            int insertCount = 0, updateCount = 0;
            // 各语句类型当前未落库批次覆盖的全局行号范围（1-based），失败时用于定位行号区间
            int updateFromRow = 0, updateToRow = 0;
            int insertFromRow = 0, insertToRow = 0;
            List<Map<String, Object>> savedObjects = new ArrayList<>(ctx.batchSize);
            for (int rowIndex = 0; rowIndex < rowCount; rowIndex++) {
                ctx.dataOptContext.checkExecutionAllowed();
                Map<String, Object> object = ctx.optData.get(rowIndex);
                Map<String, Object> objectForSave = preparedRows.get(rowIndex);
                boolean exists = existsKeys.contains(pkKeyOf(objectForSave, pkPropertyNames));
                if (exists) {
                    if (ctx.mergeData) {
                        DatabaseAccess.setQueryStmtParameters(updateStmt, updateSqlPair.getRight(), objectForSave);
                        if (updateFromRow == 0) {
                            updateFromRow = rowIndex + 1;
                        }
                        updateToRow = rowIndex + 1;
                        updateCount++;
                        updateStmt.addBatch();
                        if (updateCount % ctx.batchSize == 0) {
                            try {
                                updateStmt.executeBatch();
                            } catch (SQLException e) {
                                throw DatabaseAccess.createAccessExceptionWithData(updateSqlPair.getLeft(), e,
                                        batchFailureInfo("update", updateFromRow, updateToRow, rowCount));
                            }
                            updateStmt.clearBatch();
                            updateFromRow = 0;
                        }
                    }
                } else {
                    DatabaseAccess.setQueryStmtParameters(insertStmt, insertSqlPair.getRight(), objectForSave);
                    if (insertFromRow == 0) {
                        insertFromRow = rowIndex + 1;
                    }
                    insertToRow = rowIndex + 1;
                    if (needFetchId) {
                        savedObjects.add(object);
                    }
                    insertCount++;
                    insertStmt.addBatch();
                    if (insertCount % ctx.batchSize == 0) {
                        try {
                            insertStmt.executeBatch();
                        } catch (SQLException e) {
                            throw DatabaseAccess.createAccessExceptionWithData(insertSqlPair.getLeft(), e,
                                    batchFailureInfo("insert", insertFromRow, insertToRow, rowCount));
                        }
                        if (needFetchId) {
                            try (ResultSet idRs = insertStmt.getGeneratedKeys()) {
                                fetchObjectsId(savedObjects, idRs, genKeyCol);
                            }
                            savedObjects.clear();
                        }
                        insertStmt.clearBatch();
                        insertFromRow = 0;
                    }
                }
            }
            // 处理残余批次
            if (updateCount % ctx.batchSize > 0) {
                try {
                    updateStmt.executeBatch();
                } catch (SQLException e) {
                    throw DatabaseAccess.createAccessExceptionWithData(updateSqlPair.getLeft(), e,
                            batchFailureInfo("update", updateFromRow, updateToRow, rowCount));
                }
                updateStmt.clearBatch();
            }
            if (insertCount % ctx.batchSize > 0) {
                try {
                    insertStmt.executeBatch();
                } catch (SQLException e) {
                    throw DatabaseAccess.createAccessExceptionWithData(insertSqlPair.getLeft(), e,
                            batchFailureInfo("insert", insertFromRow, insertToRow, rowCount));
                }
                if (needFetchId) {
                    try (ResultSet idRs = insertStmt.getGeneratedKeys()) {
                        fetchObjectsId(savedObjects, idRs, genKeyCol);
                    }
                    savedObjects.clear();
                }
                insertStmt.clearBatch();
            }
            return WriteResult.success(updateCount +  insertCount);
        }
    }

    // ======================== merge 批量存在性检查（B 优化：消除 N+1） ========================

    /**
     * 数据范围写保护（简化版 USING）：
     * insert 校验新行；update 校验数据库旧行（请求行可能不含归属字段、且新值可被篡改，
     * 只有旧行能证明越权；旧行不存在时更新本来就影响 0 行，跳过）；
     * merge / insertIgnore 按行拆分——主键已存在校验旧行，不存在校验新行。
     */
    private void checkWriteDataScope(String writeType, MetaTable tableInfo,
                                     DataService databaseInfo, BizModelJSONTransform varTrans,
                                     Map<String, String> fieldMap, List<Map<String, Object>> optData,
                                     DataScopePowerUtil.ResolvedDataScope scope,
                                     DataOptContext dataOptContext) throws SQLException {
        List<String> pkPropertyNames = pkPropertyNames(tableInfo);
        if (pkPropertyNames.isEmpty()) {
            throw new ObjectException(ResponseData.ERROR_BAD_PROCESS_DATASCOPE,
                    messageSource.getMessage("dde.707.bad_process_data_scope",
                            new Object[]{JSON.toJSONString(scope.filters())}, dataOptContext.getLocale())
                    + "：目标表没有主键，无法执行数据范围校验");
        }
        String scopeTableName = tableInfo.getTableName();
        int rowCount = optData.size();
        List<Map<String, Object>> preparedRows = new ArrayList<>(rowCount);
        for (int i = 0; i < rowCount; i++) {
            preparedRows.add(MapDataOperation.mapDataRow(varTrans, optData.get(i), i, rowCount,
                    fieldMap.entrySet()));
        }
        if ("insert".equals(writeType)) {
            checkRowsInDataScope(preparedRows, scopeTableName, scope, dataOptContext);
            return;
        }
        Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
        Map<String, Map<String, Object>> existingRows = batchLoadRows(tableInfo, conn,
                preparedRows, pkPropertyNames, dataOptContext);
        for (Map<String, Object> row : preparedRows) {
            Map<String, Object> oldRow = existingRows.get(pkKeyOf(row, pkPropertyNames));
            if (oldRow == null && "update".equals(writeType)) {
                continue; // 更新不存在的行影响 0 行，无越权效果
            }
            Map<String, Object> rowToCheck = oldRow != null ? oldRow : row;
            if (!scope.filter().checkObject(rowToCheck, scopeTableName, scope.filters())) {
                throw new ObjectException(ResponseData.ERROR_BAD_PROCESS_DATASCOPE,
                        messageSource.getMessage("dde.707.bad_process_data_scope",
                                new Object[]{JSON.toJSONString(scope.filters())}, dataOptContext.getLocale()));
            }
        }
    }

    /** 对新行列表做行级数据范围校验，任一行不在范围内即抛出异常拒绝写入。 */
    private void checkRowsInDataScope(List<Map<String, Object>> rows, String scopeTableName,
                                      DataScopePowerUtil.ResolvedDataScope scope,
                                      DataOptContext dataOptContext) {
        for (Map<String, Object> row : rows) {
            if (!scope.filter().checkObject(row, scopeTableName, scope.filters())) {
                throw new ObjectException(ResponseData.ERROR_BAD_PROCESS_DATASCOPE,
                        messageSource.getMessage("dde.707.bad_process_data_scope",
                                new Object[]{JSON.toJSONString(scope.filters())}, dataOptContext.getLocale()));
            }
        }
    }

    /**
     * 按主键批量查询数据库中的完整旧行，返回 主键键 → 旧行 的映射。
     * 行键用列值拼接（与 {@link #pkKeyOf} 一致），供数据范围写保护校验旧行归属。
     */
    private static Map<String, Map<String, Object>> batchLoadRows(MetaTable tableInfo, Connection conn,
                                                                   List<Map<String, Object>> preparedRows,
                                                                   List<String> pkPropertyNames,
                                                                   DataOptContext context) throws SQLException {
        Map<String, Map<String, Object>> rows = new HashMap<>();
        List<String> pkColumnNames = new ArrayList<>();
        for (MetaColumn col : tableInfo.getColumns()) {
            if (col.isPrimaryKey()) {
                pkColumnNames.add(col.getColumnName());
            }
        }
        int colCount = pkColumnNames.size();
        int batchSize = INT_BATCH_NUM;
        for (int start = 0; start < preparedRows.size(); start += batchSize) {
            int end = Math.min(preparedRows.size(), start + batchSize);
            int n = end - start;
            StringBuilder inSql = new StringBuilder("select * from ")
                .append(tableInfo.getTableName())
                .append(" where (").append(String.join(",", pkColumnNames)).append(") in (");
            for (int i = 0; i < n; i++) {
                if (i > 0) {
                    inSql.append(",");
                }
                inSql.append("(");
                for (int j = 0; j < colCount; j++) {
                    if (j > 0) {
                        inSql.append(",");
                    }
                    inSql.append("?");
                }
                inSql.append(")");
            }
            inSql.append(")");
            try (PreparedStatement stmt = conn.prepareStatement(inSql.toString())) {
                DdeJdbcTimeouts.apply(stmt, context);
                int paramIdx = 1;
                for (int i = start; i < end; i++) {
                    Map<String, Object> row = preparedRows.get(i);
                    for (String propName : pkPropertyNames) {
                        stmt.setObject(paramIdx++, fetchMappedValue(row, propName));
                    }
                }
                try (ResultSet rs = stmt.executeQuery()) {
                    ResultSetMetaData meta = rs.getMetaData();
                    int columnCount = meta.getColumnCount();
                    while (rs.next()) {
                        Map<String, Object> row = new HashMap<>(columnCount);
                        for (int c = 1; c <= columnCount; c++) {
                            row.put(meta.getColumnLabel(c), rs.getObject(c));
                        }
                        StringBuilder key = new StringBuilder();
                        for (String columnName : pkColumnNames) {
                            key.append(row.get(columnName)).append('\0');
                        }
                        rows.put(key.toString(), row);
                    }
                }
            }
        }
        return rows;
    }

    /** 主键属性名列表（按列顺序）；无主键返回空列表。 */
    private static List<String> pkPropertyNames(MetaTable table) {
        List<String> names = new ArrayList<>();
        if (table != null && table.getColumns() != null) {
            for (MetaColumn col : table.getColumns()) {
                if (col.isPrimaryKey()) {
                    names.add(col.getPropertyName());
                }
            }
        }
        return names;
    }

    /** 用主键属性值拼接稳定键，用于存在性集合匹配。 */
    private static String pkKeyOf(Map<String, Object> row, List<String> pkPropertyNames) {
        if (pkPropertyNames.isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        for (String name : pkPropertyNames) {
            sb.append(fetchMappedValue(row, name)).append('\0');
        }
        return sb.toString();
    }

    /**
     * fieldMap 允许使用数据库列名（snake_case），而 MetaColumn 主键属性名为 camelCase。
     * merge 的批量存在性检查必须同时识别两种命名，否则会把已存在主键绑定成 NULL。
     */
    private static Object fetchMappedValue(Map<String, Object> row, String propertyName) {
        if (row.containsKey(propertyName)) {
            return row.get(propertyName);
        }
        for (Map.Entry<String, Object> entry : row.entrySet()) {
            if (propertyName.equals(FieldType.mapPropName(entry.getKey()))) {
                return entry.getValue();
            }
        }
        return null;
    }

    /**
     * 批量查询主键存在性：按 batchSize 分批用 IN 查询，返回已存在的主键键集合。
     * 将原先每行一次 select count(*) 的 N+1 压缩为每批一次 IN 查询；不改变写入语义。
     */
    private static Set<String> batchCheckExists(WriteContext ctx, Connection conn,
                                                List<Map<String, Object>> preparedRows,
                                                List<String> pkPropertyNames) throws SQLException {
        Set<String> exists = new HashSet<>();
        List<String> pkColumnNames = new ArrayList<>();
        for (MetaColumn col : ctx.tableInfo.getColumns()) {
            if (col.isPrimaryKey()) {
                pkColumnNames.add(col.getColumnName());
            }
        }
        int colCount = pkColumnNames.size();
        int batchSize = Math.max(1, ctx.batchSize);
        for (int start = 0; start < preparedRows.size(); start += batchSize) {
            int end = Math.min(preparedRows.size(), start + batchSize);
            int n = end - start;
            StringBuilder inSql = new StringBuilder("select ")
                .append(String.join(",", pkColumnNames))
                .append(" from ").append(ctx.tableInfo.getTableName())
                .append(" where (").append(String.join(",", pkColumnNames)).append(") in (");
            for (int i = 0; i < n; i++) {
                if (i > 0) {
                    inSql.append(",");
                }
                inSql.append("(");
                for (int j = 0; j < colCount; j++) {
                    if (j > 0) {
                        inSql.append(",");
                    }
                    inSql.append("?");
                }
                inSql.append(")");
            }
            inSql.append(")");
            try (PreparedStatement stmt = conn.prepareStatement(inSql.toString())) {
                DdeJdbcTimeouts.apply(stmt, ctx.dataOptContext);
                int paramIdx = 1;
                for (int i = start; i < end; i++) {
                    Map<String, Object> row = preparedRows.get(i);
                    for (String propName : pkPropertyNames) {
                        stmt.setObject(paramIdx++, fetchMappedValue(row, propName));
                    }
                }
                try (ResultSet rs = stmt.executeQuery()) {
                    while (rs.next()) {
                        StringBuilder key = new StringBuilder();
                        for (int j = 0; j < colCount; j++) {
                            key.append(rs.getObject(j + 1)).append('\0');
                        }
                        exists.add(key.toString());
                    }
                }
            }
        }
        return exists;
    }

    // ======================== 逐条写入（逐条提交） ========================
    /** 统一的逐条写入模板方法：遍历数据集，逐条执行写入操作，标记每条结果 */
    private static WriteResult executeOneByOne(WriteContext ctx, SingleRowWriter rowWriter) throws SQLException {
        String resultMsgTag = OptNodeParamUtil.getStringParam(ctx.bizOptNode, ctx.varTrans,
                "resultMsgTag", WRITER_RESULT_MSG_TAG);
        String resultTag = OptNodeParamUtil.getStringParam(ctx.bizOptNode, ctx.varTrans,
                "resultTag", WRITER_RESULT_TAG);
        Connection conn = ctx.fetchConnection();
        StringBuilder operateMessage = new StringBuilder();
        List<String> committedSegments = new ArrayList<>();
        int savedCount = 0;
        int rowIndex = 0;
        for (Map<String, Object> object : ctx.optData) {
            ctx.dataOptContext.checkExecutionAllowed();
            try {
                rowWriter.write(conn, object);
            } catch (SQLException e) {
                // 错误消息截断并去除换行，避免暴露过长/多行数据库异常细节。
                String msg = e.getMessage() == null ? "" : e.getMessage().replaceAll("[\r\n]+", " ");
                if (msg.length() > 200) {
                    msg = msg.substring(0, 200);
                }
                object.put(resultTag, "F");
                object.put(resultMsgTag, msg);
                operateMessage.append(msg).append("\r\n")
                        .append("row=").append(rowIndex).append("\r\n");
                try {
                    conn.rollback();
                } catch (SQLException rollbackException) {
                    e.addSuppressed(rollbackException);
                    throw rollbackFailedOutcome(ctx, e, "row:" + rowIndex);
                }
                rowIndex++;
                continue;
            }
            try {
                conn.commit();
                savedCount++;
                committedSegments.add("row:" + rowIndex);
                object.put(resultTag, "T");
                object.put(resultMsgTag, "OK");
            } catch (SQLException commitException) {
                AbstractSourceConnectThreadHolder.markInDoubt(ctx.databaseInfo, commitException);
                throw inDoubtOutcome(ctx, commitException, committedSegments,
                    "row:" + rowIndex);
            }
            rowIndex++;
        }
        WriteResult result = WriteResult.partial(savedCount,
            !operateMessage.isEmpty() ? operateMessage.toString() : null);
        return result.withCommittedSegments(committedSegments,
            operateMessage.isEmpty() ? "COMMITTED" : "PARTIALLY_COMMITTED");
    }

    /** 逐条插入 */
    private static WriteResult insertOneByOne(WriteContext ctx) throws SQLException {
        String insertSql = GeneralJsonObjectDao.buildInsertSql(ctx.tableInfo, ctx.fieldMap.keySet());
        LeftRightPair<String, List<String>> sqlPair = ParamsDrivenSQL.transNamedParamSqlToParamSql(insertSql);
        return executeOneByOne(ctx, (conn, object) ->
                insertSingleRow(ctx, conn, object, sqlPair));
    }

    /** 逐条更新 */
    private static WriteResult updateOneByOne(WriteContext ctx) throws SQLException {
        String sql = GeneralJsonObjectDao.buildUpdateSql(ctx.tableInfo, ctx.fieldMap.keySet())
                + " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(ctx.tableInfo, null);
        LeftRightPair<String, List<String>> updateSqlPair = ParamsDrivenSQL.transNamedParamSqlToParamSql(sql);
        return executeOneByOne(ctx, (conn, object) -> {
            Map<String, Object> objectForSave = prepareObjectForSave(ctx.tableInfo,
                    MapDataOperation.mapDataRow(ctx.varTrans, object, 0, 1, ctx.fieldMap.entrySet()));
            try (PreparedStatement updateStmt = prepareStatement(ctx, conn, updateSqlPair.getLeft())) {
                DatabaseAccess.setQueryStmtParameters(updateStmt, updateSqlPair.getRight(), objectForSave);
                updateStmt.executeUpdate();
            }
        });
    }

    /** 逐条合并（merge / insertIgnore） */
    private static WriteResult mergeOneByOne(WriteContext ctx) throws SQLException {
        String sql = "select count(*) as checkExists from " + ctx.tableInfo.getTableName()
                + " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(ctx.tableInfo, null);
        LeftRightPair<String, List<String>> checkSqlPair = ParamsDrivenSQL.transNamedParamSqlToParamSql(sql);
        sql = GeneralJsonObjectDao.buildInsertSql(ctx.tableInfo, ctx.fieldMap.keySet());
        LeftRightPair<String, List<String>> insertSqlPair = ParamsDrivenSQL.transNamedParamSqlToParamSql(sql);
        sql = GeneralJsonObjectDao.buildUpdateSql(ctx.tableInfo, ctx.fieldMap.keySet())
                + " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(ctx.tableInfo, null);
        LeftRightPair<String, List<String>> updateSqlPair = ParamsDrivenSQL.transNamedParamSqlToParamSql(sql);
        return executeOneByOne(ctx, (conn, object) ->
                mergeSingleRow(ctx, conn, object,
                        ctx.mergeData, checkSqlPair, insertSqlPair, updateSqlPair));
    }

    // ======================== 单行写入操作 ========================
    /** 插入单行数据，如有自增主键则回填 */
    private static void insertSingleRow(WriteContext ctx, Connection conn,
            Map<String, Object> object,
            LeftRightPair<String, List<String>> sqlPair) throws SQLException {
        Map<String, Object> objectForSave =
                prepareObjectForSave(ctx.tableInfo,
                        MapDataOperation.mapDataRow(ctx.varTrans, object, 0, 1, ctx.fieldMap.entrySet()));
        if (ctx.tableInfo.hasGeneratedKeys()) {
            MetaColumn column = ctx.tableInfo.fetchGeneratedKey();
            try (PreparedStatement stmt = prepareGeneratedStatement(ctx, conn, sqlPair.getLeft())) {
                DatabaseAccess.setQueryStmtParameters(stmt, sqlPair.getRight(), objectForSave);
                stmt.executeUpdate();
                try (ResultSet rs = stmt.getGeneratedKeys()) {
                    if (rs != null && rs.next()) {
                        object.put(column.getPropertyName(), rs.getObject(1));
                    }
                }
            }
        } else {
            try (PreparedStatement stmt = prepareStatement(ctx, conn, sqlPair.getLeft())) {
                DatabaseAccess.setQueryStmtParameters(stmt, sqlPair.getRight(), objectForSave);
                stmt.executeUpdate();
            }
        }
    }

    /** 合并单行数据（存在则更新/跳过，不存在则插入） */
    private static void mergeSingleRow(WriteContext ctx, Connection conn,
            Map<String, Object> object, boolean mergeData,
            LeftRightPair<String, List<String>> checkSqlPair,
            LeftRightPair<String, List<String>> insertSqlPair,
            LeftRightPair<String, List<String>> updateSqlPair) throws SQLException {
        Map<String, Object> objectForSave =
                prepareObjectForSave(ctx.tableInfo,
                        MapDataOperation.mapDataRow(ctx.varTrans, object, 0, 1, ctx.fieldMap.entrySet()));
        try (PreparedStatement checkStmt = prepareStatement(ctx, conn, checkSqlPair.getLeft())) {
            DatabaseAccess.setQueryStmtParameters(checkStmt, checkSqlPair.getRight(), objectForSave);
            boolean exists = false;
            try (ResultSet rs = checkStmt.executeQuery()) {
                Object obj = DatabaseAccess.fetchScalarObject(DatabaseAccess.fetchResultSetToObjectsList(rs));
                if (obj != null) {
                    exists = NumberBaseOpt.castObjectToInteger(obj, 0) > 0;
                }
            } catch (IOException e) {
                throw new SQLException("merge existence check failed", e);
            }
            if (exists) {
                if (mergeData) {
                    try (PreparedStatement updateStmt = prepareStatement(ctx, conn, updateSqlPair.getLeft())) {
                        DatabaseAccess.setQueryStmtParameters(updateStmt, updateSqlPair.getRight(), objectForSave);
                        updateStmt.executeUpdate();
                    }
                }
            } else {
                MetaColumn column = ctx.tableInfo.fetchGeneratedKey();
                boolean needFetchId = ctx.tableInfo.hasGeneratedKeys() && column != null;
                if (needFetchId) {
                    try (PreparedStatement insertStmt = prepareGeneratedStatement(ctx, conn, insertSqlPair.getLeft())) {
                        DatabaseAccess.setQueryStmtParameters(insertStmt, insertSqlPair.getRight(), objectForSave);
                        insertStmt.executeUpdate();
                        try (ResultSet idRs = insertStmt.getGeneratedKeys()) {
                            if (idRs != null && idRs.next()) {
                                object.put(column.getPropertyName(), idRs.getObject(1));
                            }
                        }
                    }
                } else {
                    try (PreparedStatement insertStmt = prepareStatement(ctx, conn, insertSqlPair.getLeft())) {
                        DatabaseAccess.setQueryStmtParameters(insertStmt, insertSqlPair.getRight(), objectForSave);
                        insertStmt.executeUpdate();
                    }
                }
            }
        }
    }
}
