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
import com.centit.support.database.utils.QueryLogUtils;
import com.centit.support.database.utils.QueryUtils;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.bizopt.logic.MapDataOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaColumn;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.sql.*;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * type: sqlWrite
 * 数据写入操作，支持 insert / update / merge / insertIgnore
 */
@Service("writeSqlOperation")
public class WriteSqlOperation implements BizOperation {
    private static final String WRITER_RESULT_TAG = "__rmdb_writer_result";
    private static final String WRITER_RESULT_MSG_TAG = "__rmdb_writer_result_msg";
    private static final int INT_BATCH_NUM = 1000;
    private static final Logger logger = LoggerFactory.getLogger(WriteSqlOperation.class);

    @Autowired
    private MetaDataCache metaDataCache;
    @Autowired
    private MessageSource messageSource;

    // ======================== 内部辅助类 ========================
    /** 写入操作的上下文，封装多个方法间传递的公共参数 */
    private static class WriteContext {
        final BizModelJSONTransform varTrans;
        final OptNode bizOptNode;
        final DataService databaseInfo;
        final MetaTable tableInfo;
        final List<Map<String, Object>> optData;
        final Map<String, String> fieldMap;
        /** true=merge（存在则更新），false=insertIgnore（存在则跳过） */
        final boolean mergeData;

        WriteContext(BizModelJSONTransform varTrans, OptNode bizOptNode,
                     DataService databaseInfo, MetaTable tableInfo,
                     List<Map<String, Object>> optData, Map<String, String> fieldMap,
                     boolean mergeData) {
            this.varTrans = varTrans;
            this.bizOptNode = bizOptNode;
            this.databaseInfo = databaseInfo;
            this.tableInfo = tableInfo;
            this.optData = optData;
            this.fieldMap = fieldMap;
            this.mergeData = mergeData;
        }

        Connection fetchConnection() throws SQLException {
            return AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
        }
    }

    /** 写入操作的结果 */
    private static class WriteResult {
        final int savedCount;
        final String message;

        private WriteResult(int savedCount, String message) {
            this.savedCount = savedCount;
            this.message = message;
        }

        static WriteResult success(int count) {
            return new WriteResult(count, null);
        }

        static WriteResult partial(int savedCount, String message) {
            return new WriteResult(savedCount, message);
        }

        ResponseData toResponse(int dataSize) {
            if (message == null) {
                return BizOptUtil.createResponseSuccessData(savedCount);
            }
            return BizOptUtil.createResponseData(savedCount, dataSize - savedCount,
                    dataSize == savedCount ? ResponseData.RESULT_OK : ResponseData.ERROR_PROCESS_ERROR, message);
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
     * resultTag : "写入结果标记项， saveAsWhole = false 有效",
     * resultMsgTag : "写入结果信息标记项，一般错误时会添加， saveAsWhole = false 有效",
     * data:{
     *    "__type__": "variable",
     *    "value": "变量， 数据集就用这个",
     *}，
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
        String writeType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "writeType", "merge");
        boolean saveAsWhole = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "saveAsWhole", false);
        WriteContext ctx = new WriteContext(varTrans, bizOptNode, databaseInfo,
                tableInfo, optData, fieldMap, "merge".equals(writeType));
        // 3. 按写入类型和提交策略分发
        int dataSize = DataSetOptUtil.fetchDataSize(optData);
        WriteResult result = switch (writeType) {
            case "insert" -> saveAsWhole ? batchInsert(ctx) : insertOneByOne(ctx);
            case "update" -> saveAsWhole ? batchUpdate(ctx) : updateOneByOne(ctx);
            default -> // merge ｜ insertIgnore
                    saveAsWhole ? batchMerge(ctx) : mergeOneByOne(ctx);
        };
        // 4. 统一写回结果
        bizModel.putDataSet(bizOptNode.getId(), optData);
        return result.toResponse(dataSize);
    }

    // ======================== 数据类型转换 ========================
    private static Map<String, Object> prepareObjectForSave(TableInfo tableInfo, Map<String, Object> object) {
        for (TableField col : tableInfo.getColumns()) {
            Object fieldValue = object.get(col.getPropertyName());
            if (fieldValue != null) {
                switch (col.getFieldType()) {
                    case FieldType.DATE:
                    case FieldType.DATETIME:
                        object.put(col.getPropertyName(), DatetimeOpt.castObjectToDate(fieldValue));
                        break;
                    case FieldType.TIMESTAMP:
                        object.put(col.getPropertyName(), DatetimeOpt.castObjectToSqlTimestamp(fieldValue));
                        break;
                    case FieldType.INTEGER:
                    case FieldType.LONG:
                        object.put(col.getPropertyName(), NumberBaseOpt.castObjectToLong(fieldValue));
                        break;
                    case FieldType.MONEY:
                        object.put(col.getPropertyName(), NumberBaseOpt.castObjectToBigDecimal(fieldValue));
                        break;
                    case FieldType.FLOAT:
                    case FieldType.DOUBLE:
                    case FieldType.NUMBER:
                        object.put(col.getPropertyName(), NumberBaseOpt.castObjectToNumber(fieldValue));
                        break;
                    case FieldType.STRING:
                    case FieldType.TEXT:
                        object.put(col.getPropertyName(), StringBaseOpt.castObjectToString(fieldValue));
                        break;
                    case FieldType.BOOLEAN:
                        object.put(col.getPropertyName(),
                                BooleanBaseOpt.castObjectToBoolean(fieldValue, false) ?
                                        BooleanBaseOpt.ONE_CHAR_TRUE : BooleanBaseOpt.ONE_CHAR_FALSE);
                        break;
                    case FieldType.BYTE_ARRAY:
                    case FieldType.FILE:
                        object.put(col.getPropertyName(), ByteBaseOpt.castObjectToBytes(fieldValue));
                        break;
                    default:
                        break;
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

    /** 检查数据行在数据库中是否已存在 */
    private static boolean checkRowExists(PreparedStatement checkStmt,
            LeftRightPair<String, List<String>> checkSqlPair, Map<String, Object> objectForSave) {
        try {
            DatabaseAccess.setQueryStmtParameters(checkStmt, checkSqlPair.getRight(), objectForSave);
            try (ResultSet rs = checkStmt.executeQuery()) {
                Object obj = DatabaseAccess.fetchScalarObject(DatabaseAccess.fetchResultSetToObjectsList(rs));
                return obj != null && NumberBaseOpt.castObjectToInteger(obj, 0) > 0;
            }
        } catch (IOException | SQLException e) {
            logger.error("checkRowExists error:{}", e.getMessage(), e);
            return false;
        }
    }

    private static void fetchObjectsId(List<Map<String, Object>> objects, ResultSet rs, MetaColumn column) throws SQLException {
        if (rs == null) return;
        int i = 0, l = objects.size();
        while (rs.next() && i < l) {
            objects.get(i).put(column.getPropertyName(), rs.getObject(1));
            i++;
        }
    }

    private static Map<String, Object> locateFailingObject(SQLException batchException,
                                                            List<Map<String, Object>> batchObjects) {
        if (batchObjects.isEmpty()) {
            return null;
        }
        if (batchException instanceof BatchUpdateException) {
            int[] updateCounts = ((BatchUpdateException) batchException).getUpdateCounts();
            if (updateCounts != null && updateCounts.length > 0) {
                for (int i = 0; i < updateCounts.length && i < batchObjects.size(); i++) {
                    if (updateCounts[i] == Statement.EXECUTE_FAILED) {
                        return batchObjects.get(i);
                    }
                }
                return batchObjects.get(Math.min(updateCounts.length, batchObjects.size()) - 1);
            }
        }
        return batchObjects.get(batchObjects.size() - 1);
    }

    // ======================== 批量写入（整体提交） ========================
    /** 批量插入 */
    private static WriteResult batchInsert(WriteContext ctx) throws SQLException {
        String insertSql = GeneralJsonObjectDao.buildInsertSql(ctx.tableInfo, ctx.fieldMap.keySet());
        Connection conn = ctx.fetchConnection();
        LeftRightPair<String, List<String>> sqlPair = QueryUtils.transNamedParamSqlToParamSql(insertSql);
        boolean hasGenKeys = ctx.tableInfo.hasGeneratedKeys();
        MetaColumn genKeyCol = hasGenKeys ? ctx.tableInfo.fetchGeneratedKey() : null;
        int rowIndex = 0;
        int rowCount = ctx.optData.size();
        QueryLogUtils.printSql(logger, sqlPair.getLeft(), sqlPair.getRight());
        List<Map<String, Object>> savedObjects = new ArrayList<>(INT_BATCH_NUM);
        List<Map<String, Object>> batchErrorObjects = new ArrayList<>(INT_BATCH_NUM);
        Map<String, Object> currentOptData = null;
        try (PreparedStatement stmt = hasGenKeys
                ? conn.prepareStatement(sqlPair.getLeft(), Statement.RETURN_GENERATED_KEYS)
                : conn.prepareStatement(sqlPair.getLeft())) {
            for (Map<String, Object> object : ctx.optData) {
                Map<String, Object> row = prepareRow(ctx, object, rowIndex, rowCount);
                currentOptData = row;
                savedObjects.add(object);
                batchErrorObjects.add(row);
                DatabaseAccess.setQueryStmtParameters(stmt, sqlPair.getRight(), row);
                rowIndex++;
                stmt.addBatch();
                if (rowIndex % INT_BATCH_NUM == 0) {
                    try {
                        executeBatchAndFetchIds(stmt, savedObjects, genKeyCol);
                    } catch (SQLException e) {
                        currentOptData = locateFailingObject(e, batchErrorObjects);
                        throw e;
                    }
                    savedObjects.clear();
                    batchErrorObjects.clear();
                    stmt.clearBatch();
                }
            }
            if (rowIndex % INT_BATCH_NUM > 0) {
                try {
                    executeBatchAndFetchIds(stmt, savedObjects, genKeyCol);
                } catch (SQLException e) {
                    currentOptData = locateFailingObject(e, batchErrorObjects);
                    throw e;
                }
            }
        } catch (SQLException e) {
            throw DatabaseAccess.createAccessExceptionWithData(sqlPair.getLeft(), e, currentOptData);
        }
        return WriteResult.success(rowIndex);
    }

    /** 批量更新 */
    private static WriteResult batchUpdate(WriteContext ctx) throws SQLException {
        String sql = GeneralJsonObjectDao.buildUpdateSql(ctx.tableInfo, ctx.fieldMap.keySet())
                + " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(ctx.tableInfo, null);
        LeftRightPair<String, List<String>> updateSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);
        Connection conn = ctx.fetchConnection();
        int rowCount = ctx.optData.size();
        int rowIndex = 0;
        Map<String, Object> currentOptData = null;
        try (PreparedStatement updateStmt = conn.prepareStatement(updateSqlPair.getLeft())) {
            for (Map<String, Object> object : ctx.optData) {
                currentOptData = prepareRow(ctx, object, rowIndex, rowCount);
                DatabaseAccess.setQueryStmtParameters(updateStmt, updateSqlPair.getRight(), currentOptData);
                rowIndex++;
                updateStmt.addBatch();
                if (rowIndex % INT_BATCH_NUM == 0) {
                    updateStmt.executeBatch();
                    updateStmt.clearBatch();
                }
            }
            if (rowIndex % INT_BATCH_NUM > 0) {
                updateStmt.executeBatch();
                updateStmt.clearBatch();
            }
        } catch (SQLException e) {
            throw DatabaseAccess.createAccessExceptionWithData(updateSqlPair.getLeft(), e, currentOptData);
        }
        return WriteResult.success(rowIndex);
    }

    /** 批量合并（merge / insertIgnore） */
    private static WriteResult batchMerge(WriteContext ctx) throws SQLException {
        String sql = "select count(*) as checkExists from " + ctx.tableInfo.getTableName()
                + " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(ctx.tableInfo, null);
        LeftRightPair<String, List<String>> checkSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);
        sql = GeneralJsonObjectDao.buildInsertSql(ctx.tableInfo, ctx.fieldMap.keySet());
        LeftRightPair<String, List<String>> insertSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);
        sql = GeneralJsonObjectDao.buildUpdateSql(ctx.tableInfo, ctx.fieldMap.keySet())
                + " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(ctx.tableInfo, null);
        LeftRightPair<String, List<String>> updateSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);
        Connection conn = ctx.fetchConnection();
        MetaColumn genKeyCol = ctx.tableInfo.fetchGeneratedKey();
        boolean needFetchId = ctx.tableInfo.hasGeneratedKeys() && genKeyCol != null;
        int rowCount = ctx.optData.size();
        try (PreparedStatement checkStmt = conn.prepareStatement(checkSqlPair.getLeft());
             PreparedStatement insertStmt = needFetchId
                     ? conn.prepareStatement(insertSqlPair.getLeft(), Statement.RETURN_GENERATED_KEYS)
                     : conn.prepareStatement(insertSqlPair.getLeft());
             PreparedStatement updateStmt = conn.prepareStatement(updateSqlPair.getLeft())) {
            int insertCount = 0, updateCount = 0;
            List<Map<String, Object>> savedObjects = new ArrayList<>(INT_BATCH_NUM);
            List<Map<String, Object>> insertBatchObjects = new ArrayList<>(INT_BATCH_NUM);
            List<Map<String, Object>> updateBatchObjects = new ArrayList<>(INT_BATCH_NUM);
            Map<String, Object> currentOptData = null;
            for (int rowIndex = 0; rowIndex < rowCount; rowIndex++) {
                Map<String, Object> object = ctx.optData.get(rowIndex);
                Map<String, Object> objectForSave = prepareRow(ctx, object, rowIndex, rowCount);
                currentOptData = objectForSave;
                boolean exists = checkRowExists(checkStmt, checkSqlPair, objectForSave);
                if (exists) {
                    if (ctx.mergeData) {
                        DatabaseAccess.setQueryStmtParameters(updateStmt, updateSqlPair.getRight(), objectForSave);
                        updateBatchObjects.add(objectForSave);
                        updateCount++;
                        updateStmt.addBatch();
                        if (updateCount % INT_BATCH_NUM == 0) {
                            try {
                                updateStmt.executeBatch();
                            } catch (SQLException e) {
                                locateFailingObject(e, updateBatchObjects);
                                throw DatabaseAccess.createAccessExceptionWithData(updateSqlPair.getLeft(), e, currentOptData);
                            }
                            updateBatchObjects.clear();
                            updateStmt.clearBatch();
                        }
                    }
                } else {
                    DatabaseAccess.setQueryStmtParameters(insertStmt, insertSqlPair.getRight(), objectForSave);
                    insertBatchObjects.add(objectForSave);
                    if (needFetchId) {
                        savedObjects.add(object);
                    }
                    insertCount++;
                    insertStmt.addBatch();
                    if (insertCount % INT_BATCH_NUM == 0) {
                        try {
                            insertStmt.executeBatch();
                        } catch (SQLException e) {
                            locateFailingObject(e, insertBatchObjects);
                            throw DatabaseAccess.createAccessExceptionWithData(insertSqlPair.getLeft(), e, currentOptData);
                        }
                        if (needFetchId) {
                            try (ResultSet idRs = insertStmt.getGeneratedKeys()) {
                                fetchObjectsId(savedObjects, idRs, genKeyCol);
                            }
                            savedObjects.clear();
                        }
                        insertBatchObjects.clear();
                        insertStmt.clearBatch();
                    }
                }
            }
            // 处理残余批次
            if (updateCount % INT_BATCH_NUM > 0) {
                try {
                    updateStmt.executeBatch();
                } catch (SQLException e) {
                    locateFailingObject(e, updateBatchObjects);
                    throw DatabaseAccess.createAccessExceptionWithData(updateSqlPair.getLeft(), e, currentOptData);
                }
                updateStmt.clearBatch();
            }
            if (insertCount % INT_BATCH_NUM > 0) {
                try {
                    insertStmt.executeBatch();
                } catch (SQLException e) {
                    locateFailingObject(e, insertBatchObjects);
                    throw DatabaseAccess.createAccessExceptionWithData(insertSqlPair.getLeft(), e, currentOptData);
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

    // ======================== 逐条写入（逐条提交） ========================
    /** 统一的逐条写入模板方法：遍历数据集，逐条执行写入操作，标记每条结果 */
    private static WriteResult executeOneByOne(WriteContext ctx, SingleRowWriter rowWriter) throws SQLException {
        String resultMsgTag = OptNodeParamUtil.getStringParam(ctx.bizOptNode, ctx.varTrans,
                "resultMsgTag", WRITER_RESULT_MSG_TAG);
        String resultTag = OptNodeParamUtil.getStringParam(ctx.bizOptNode, ctx.varTrans,
                "resultTag", WRITER_RESULT_TAG);
        Connection conn = ctx.fetchConnection();
        StringBuilder operateMessage = new StringBuilder();
        int savedCount = 0;
        for (Map<String, Object> object : ctx.optData) {
            try {
                rowWriter.write(conn, object);
                conn.commit();
                savedCount++;
                object.put(resultTag, "T");
                object.put(resultMsgTag, "OK");
            } catch (SQLException e) {
                object.put(resultTag, "F");
                object.put(resultMsgTag, e.getMessage());
                operateMessage.append(e.getMessage()).append("\r\n")
                        .append(JSON.toJSONString(object)).append("\r\n");
            }
        }
        return WriteResult.partial(savedCount, !operateMessage.isEmpty() ? operateMessage.toString() : null);
    }

    /** 逐条插入 */
    private static WriteResult insertOneByOne(WriteContext ctx) throws SQLException {
        String insertSql = GeneralJsonObjectDao.buildInsertSql(ctx.tableInfo, ctx.fieldMap.keySet());
        LeftRightPair<String, List<String>> sqlPair = QueryUtils.transNamedParamSqlToParamSql(insertSql);
        return executeOneByOne(ctx, (conn, object) ->
                insertSingleRow(ctx.varTrans, conn, ctx.tableInfo, ctx.fieldMap, object, sqlPair));
    }

    /** 逐条更新 */
    private static WriteResult updateOneByOne(WriteContext ctx) throws SQLException {
        String sql = GeneralJsonObjectDao.buildUpdateSql(ctx.tableInfo, ctx.fieldMap.keySet())
                + " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(ctx.tableInfo, null);
        LeftRightPair<String, List<String>> updateSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);
        return executeOneByOne(ctx, (conn, object) -> {
            Map<String, Object> objectForSave = prepareObjectForSave(ctx.tableInfo,
                    MapDataOperation.mapDataRow(ctx.varTrans, object, 0, 1, ctx.fieldMap.entrySet()));
            try (PreparedStatement updateStmt = conn.prepareStatement(updateSqlPair.getLeft())) {
                DatabaseAccess.setQueryStmtParameters(updateStmt, updateSqlPair.getRight(), objectForSave);
                updateStmt.executeUpdate();
            }
        });
    }

    /** 逐条合并（merge / insertIgnore） */
    private static WriteResult mergeOneByOne(WriteContext ctx) throws SQLException {
        String sql = "select count(*) as checkExists from " + ctx.tableInfo.getTableName()
                + " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(ctx.tableInfo, null);
        LeftRightPair<String, List<String>> checkSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);
        sql = GeneralJsonObjectDao.buildInsertSql(ctx.tableInfo, ctx.fieldMap.keySet());
        LeftRightPair<String, List<String>> insertSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);
        sql = GeneralJsonObjectDao.buildUpdateSql(ctx.tableInfo, ctx.fieldMap.keySet())
                + " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(ctx.tableInfo, null);
        LeftRightPair<String, List<String>> updateSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);
        return executeOneByOne(ctx, (conn, object) ->
                mergeSingleRow(ctx.varTrans, conn, ctx.tableInfo, ctx.fieldMap, object,
                        ctx.mergeData, checkSqlPair, insertSqlPair, updateSqlPair));
    }

    // ======================== 单行写入操作 ========================
    /** 插入单行数据，如有自增主键则回填 */
    private static void insertSingleRow(BizModelJSONTransform varTrans, Connection conn,
            MetaTable tableInfo, Map<String, String> fieldMap,
            Map<String, Object> object,
            LeftRightPair<String, List<String>> sqlPair) throws SQLException {
        Map<String, Object> objectForSave =
                prepareObjectForSave(tableInfo,
                        MapDataOperation.mapDataRow(varTrans, object, 0, 1, fieldMap.entrySet()));
        if (tableInfo.hasGeneratedKeys()) {
            MetaColumn column = tableInfo.fetchGeneratedKey();
            try (PreparedStatement stmt = conn.prepareStatement(sqlPair.getLeft(), Statement.RETURN_GENERATED_KEYS)) {
                DatabaseAccess.setQueryStmtParameters(stmt, sqlPair.getRight(), objectForSave);
                stmt.executeUpdate();
                try (ResultSet rs = stmt.getGeneratedKeys()) {
                    if (rs != null && rs.next()) {
                        object.put(column.getPropertyName(), rs.getObject(1));
                    }
                }
            }
        } else {
            try (PreparedStatement stmt = conn.prepareStatement(sqlPair.getLeft())) {
                DatabaseAccess.setQueryStmtParameters(stmt, sqlPair.getRight(), objectForSave);
                stmt.executeUpdate();
            }
        }
    }

    /** 合并单行数据（存在则更新/跳过，不存在则插入） */
    private static void mergeSingleRow(BizModelJSONTransform varTrans, Connection conn,
            MetaTable tableInfo, Map<String, String> fieldMap,
            Map<String, Object> object, boolean mergeData,
            LeftRightPair<String, List<String>> checkSqlPair,
            LeftRightPair<String, List<String>> insertSqlPair,
            LeftRightPair<String, List<String>> updateSqlPair) throws SQLException {
        Map<String, Object> objectForSave =
                prepareObjectForSave(tableInfo,
                        MapDataOperation.mapDataRow(varTrans, object, 0, 1, fieldMap.entrySet()));
        try (PreparedStatement checkStmt = conn.prepareStatement(checkSqlPair.getLeft())) {
            DatabaseAccess.setQueryStmtParameters(checkStmt, checkSqlPair.getRight(), objectForSave);
            boolean exists = false;
            try (ResultSet rs = checkStmt.executeQuery()) {
                Object obj = DatabaseAccess.fetchScalarObject(DatabaseAccess.fetchResultSetToObjectsList(rs));
                if (obj != null) {
                    exists = NumberBaseOpt.castObjectToInteger(obj, 0) > 0;
                }
            } catch (IOException e) {
                logger.error("mergeSingleRow error:{}", e.getMessage(), e);
            }
            if (exists) {
                if (mergeData) {
                    try (PreparedStatement updateStmt = conn.prepareStatement(updateSqlPair.getLeft())) {
                        DatabaseAccess.setQueryStmtParameters(updateStmt, updateSqlPair.getRight(), objectForSave);
                        updateStmt.executeUpdate();
                    }
                }
            } else {
                MetaColumn column = tableInfo.fetchGeneratedKey();
                boolean needFetchId = tableInfo.hasGeneratedKeys() && column != null;
                if (needFetchId) {
                    try (PreparedStatement insertStmt = conn.prepareStatement(
                            insertSqlPair.getLeft(), Statement.RETURN_GENERATED_KEYS)) {
                        DatabaseAccess.setQueryStmtParameters(insertStmt, insertSqlPair.getRight(), objectForSave);
                        insertStmt.executeUpdate();
                        try (ResultSet idRs = insertStmt.getGeneratedKeys()) {
                            if (idRs != null && idRs.next()) {
                                object.put(column.getPropertyName(), idRs.getObject(1));
                            }
                        }
                    }
                } else {
                    try (PreparedStatement insertStmt = conn.prepareStatement(insertSqlPair.getLeft())) {
                        DatabaseAccess.setQueryStmtParameters(insertStmt, insertSqlPair.getRight(), objectForSave);
                        insertStmt.executeUpdate();
                    }
                }
            }
        }
    }
}
