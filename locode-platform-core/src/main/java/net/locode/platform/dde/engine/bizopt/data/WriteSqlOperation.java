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
     * 数据写入操作， insert update merge
 *
 */
@Service("writeSqlOperation")
public class WriteSqlOperation implements BizOperation {

    private static final String WRITER_RESULT_TAG = "__rmdb_writer_result";
    private static final String WRITER_RESULT_MSG_TAG = "__rmdb_writer_result_msg";
    private static final int INT_BATCH_NUM = 1000;

    private static final Logger logger = LoggerFactory.getLogger(WriteSqlOperation.class);

    @Autowired
    private DataScopePowerManager dataScopePowerManager;

    @Autowired
    private MetaDataCache metaDataCache;

    @Autowired
    private MessageSource messageSource;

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

        List<Map<String, Object>> optData = DataSetOptUtil.objectToDataList(writeData);
        String writeType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "writeType", "merge");
        boolean saveAsWhole = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "saveAsWhole", false);
        int dataSize = DataSetOptUtil.fetchDataSize(optData);
        if("insert".equals(writeType)){
            if(saveAsWhole){
                int saveCount = batchInsertObjects(varTrans, bizOptNode, databaseInfo, tableInfo, optData, fieldMap);
                bizModel.putDataSet(bizOptNode.getId(), optData);
                //整体写入，出错报异常
                return BizOptUtil.createResponseSuccessData(saveCount);
            }else{
                LeftRightPair<Integer, String> res = insertObjectOneByOne(varTrans, bizOptNode, databaseInfo, tableInfo, optData, fieldMap);
                bizModel.putDataSet(bizOptNode.getId(), optData);
                return BizOptUtil.createResponseData(res.getLeft(), dataSize - res.getLeft(),
                        dataSize == res.getLeft()? ResponseData.RESULT_OK : ResponseData.ERROR_PROCESS_ERROR,  res.getRight());
            }
        } else if("update".equals(writeType)){
            if(saveAsWhole){
                int saveCount = batchUpdateObjects(varTrans, bizOptNode, databaseInfo, tableInfo, optData, fieldMap);
                bizModel.putDataSet(bizOptNode.getId(), optData);
                //整体写入，出错报异常
                return BizOptUtil.createResponseSuccessData(saveCount);
            }else{
                LeftRightPair<Integer, String> res = updateObjectOneByOne(varTrans, bizOptNode, databaseInfo, tableInfo, optData, fieldMap);
                bizModel.putDataSet(bizOptNode.getId(), optData);
                return BizOptUtil.createResponseData(res.getLeft(), dataSize - res.getLeft(),
                        dataSize == res.getLeft()? ResponseData.RESULT_OK : ResponseData.ERROR_PROCESS_ERROR,  res.getRight());
            }
        } else { // merge ｜ insertIgnore
            boolean mergeData = "merge".equals(writeType);
            if(saveAsWhole){
                int saveCount = batchMergeObjects(varTrans, databaseInfo, tableInfo, mergeData, optData, fieldMap);
                bizModel.putDataSet(bizOptNode.getId(), optData);
                //整体写入，出错报异常
                return BizOptUtil.createResponseSuccessData(saveCount);
            }else{
                LeftRightPair<Integer, String> res = mergeObjectOneByOne(varTrans, bizOptNode, databaseInfo,
                        tableInfo, mergeData, optData, fieldMap);
                bizModel.putDataSet(bizOptNode.getId(), optData);
                return BizOptUtil.createResponseData(res.getLeft(), dataSize - res.getLeft(),
                        dataSize == res.getLeft()? ResponseData.RESULT_OK : ResponseData.ERROR_PROCESS_ERROR,  res.getRight());
            }
        }
    }

    private static Map<String, Object> prepareObjectForSave(TableInfo tableInfo, Map<String, Object> object) {
        for (TableField col : tableInfo.getColumns()) {
            Object fieldValue = object.get(col.getPropertyName());
            if (fieldValue != null) {
                switch (col.getFieldType()) {
                    case FieldType.DATE:
                        /*object.put(col.getPropertyName(), DatetimeOpt.castObjectToSqlDate(fieldValue));
                        break;*/
                    case FieldType.DATETIME:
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
                        object.put(col.getPropertyName(), NumberBaseOpt.castObjectToDouble(fieldValue));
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

    private static int batchInsertObjects(final BizModelJSONTransform varTrans, final OptNode bizOptNode,
                                          final DataService databaseInfo, final MetaTable tableInfo,
                                          final List<Map<String, Object>> objects, final Map<String, String> fieldMap) throws SQLException {
        String insertSql = GeneralJsonObjectDao.buildInsertSql(tableInfo, fieldMap.keySet());
        Connection connection = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
        LeftRightPair<String, List<String>> sqlPair = QueryUtils.transNamedParamSqlToParamSql(insertSql);

        int rowIndex = 0;
        int rowCount = objects.size();
        QueryLogUtils.printSql(logger, sqlPair.getLeft(), sqlPair.getRight());
        Map<String, Object> currentOptData = null;
        if(tableInfo.hasGeneratedKeys()){ //批量插入 并找回主键
            MetaColumn column = tableInfo.fetchGeneratedKey();
            List<Map<String, Object>> batchErrorObjects = new ArrayList<>(INT_BATCH_NUM);
            try (PreparedStatement stmt = connection.prepareStatement(sqlPair.getLeft(), Statement.RETURN_GENERATED_KEYS)) {
                List<Map<String, Object>> savedObjects = new ArrayList<>(INT_BATCH_NUM);
                for (Map<String, Object> object : objects) {
                    Map<String, Object> objectForSave =
                            prepareObjectForSave(tableInfo,
                                    MapDataOperation.mapDataRow(varTrans, object, rowIndex, rowCount, fieldMap.entrySet()));
                    savedObjects.add(object);
                    currentOptData = objectForSave;
                    batchErrorObjects.add(objectForSave);
                    DatabaseAccess.setQueryStmtParameters(stmt, sqlPair.getRight(), objectForSave);
                    rowIndex++;
                    stmt.addBatch();
                    if (rowIndex % INT_BATCH_NUM == 0) {
                        try {
                            stmt.executeBatch();
                        } catch (SQLException e) {
                            currentOptData = locateFailingObject(e, batchErrorObjects);
                            throw e;
                        }
                        ResultSet rs = stmt.getGeneratedKeys();
                        fetchObjectsId(savedObjects, rs, column);
                        savedObjects.clear();
                        stmt.clearBatch();
                    }
                }
                if(rowIndex % INT_BATCH_NUM > 0) {
                    try {
                        stmt.executeBatch();
                    } catch (SQLException e) {
                        currentOptData = locateFailingObject(e, batchErrorObjects);
                        throw e;
                    }
                    ResultSet rs = stmt.getGeneratedKeys();
                    fetchObjectsId(savedObjects, rs, column);
                    savedObjects.clear();
                    stmt.clearBatch();
                }
            } catch (SQLException e) {
                throw DatabaseAccess.createAccessExceptionWithData(sqlPair.getLeft(), e, currentOptData);
            }
        } else { //批量插入
            List<Map<String, Object>> batchErrorObjects = new ArrayList<>(INT_BATCH_NUM);
            try (PreparedStatement stmt = connection.prepareStatement(sqlPair.getLeft())) {
                for (Map<String, Object> object : objects) {
                    Map<String, Object> objectForSave =
                            prepareObjectForSave(tableInfo,
                                    MapDataOperation.mapDataRow(varTrans, object, rowIndex, rowCount, fieldMap.entrySet()));
                    currentOptData = objectForSave;
                    batchErrorObjects.add(objectForSave);
                    DatabaseAccess.setQueryStmtParameters(stmt, sqlPair.getRight(), objectForSave);
                    rowIndex++;
                    stmt.addBatch();
                    if (rowIndex % INT_BATCH_NUM == 0) {
                        try {
                            stmt.executeBatch();
                        } catch (SQLException e) {
                            currentOptData = locateFailingObject(e, batchErrorObjects);
                            throw e;
                        }
                        stmt.clearBatch();
                    }
                }
                if (rowIndex % INT_BATCH_NUM > 0) {
                    try {
                        stmt.executeBatch();
                    } catch (SQLException e) {
                        currentOptData = locateFailingObject(e, batchErrorObjects);
                        throw e;
                    }
                    stmt.clearBatch();
                }
            } catch (SQLException e) {
                throw DatabaseAccess.createAccessExceptionWithData(sqlPair.getLeft(), e, currentOptData);
            }
        }
        return rowIndex;
    }

    private static void insertObject(final BizModelJSONTransform varTrans, final Connection conn,
                                   final MetaTable tableInfo, final Map<String, String> fieldMap,
                                   final Map<String, Object> object,
                                   final LeftRightPair<String, List<String>> sqlPair) throws SQLException {

        Map<String, Object> objectForSave =
                prepareObjectForSave(tableInfo,
                        MapDataOperation.mapDataRow(varTrans, object, 0, 1, fieldMap.entrySet()));
        if(tableInfo.hasGeneratedKeys()){ //插入 并找回主键
            MetaColumn column = tableInfo.fetchGeneratedKey();
            try (PreparedStatement stmt = conn.prepareStatement(sqlPair.getLeft(), Statement.RETURN_GENERATED_KEYS)) {
                DatabaseAccess.setQueryStmtParameters(stmt, sqlPair.getRight(), objectForSave);
                stmt.executeUpdate();
                ResultSet rs = stmt.getGeneratedKeys();
                if(rs !=null && rs.next()) {
                    object.put(column.getPropertyName(), rs.getObject(1));
                    rs.close();
                }
            }
        } else { //插入
            try (PreparedStatement stmt = conn.prepareStatement(sqlPair.getLeft())) {
                DatabaseAccess.setQueryStmtParameters(stmt, sqlPair.getRight(), objectForSave);
                stmt.executeUpdate();
            }
        }
    }

    private static LeftRightPair<Integer, String> insertObjectOneByOne(final BizModelJSONTransform varTrans, final OptNode bizOptNode,
                                                                       final DataService databaseInfo, final MetaTable tableInfo,
                                                                       final List<Map<String, Object>> objects, final Map<String, String> fieldMap) throws SQLException {
        String resultMsgTag = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "resultMsgTag", WRITER_RESULT_MSG_TAG);
        String resultTag = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"resultTag", WRITER_RESULT_TAG);
        String insertSql = GeneralJsonObjectDao.buildInsertSql(tableInfo, fieldMap.keySet());
        Connection connection = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
        LeftRightPair<String, List<String>> sqlPair = QueryUtils.transNamedParamSqlToParamSql(insertSql);
        StringBuilder operateMessage = new StringBuilder(); //保存operateMessage
        int savedCount = 0;
        for (Map<String, Object> object : objects) {
            try {
                insertObject(varTrans, connection,
                        tableInfo, fieldMap, object, sqlPair);
                connection.commit();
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
        return LeftRightPair.of(savedCount, operateMessage.toString());
    }

    private static void mergeObject(final BizModelJSONTransform varTrans, final Connection conn,
                                  final MetaTable tableInfo, final Map<String, String> fieldMap,
                                  final Map<String, Object> object, final boolean mergeData,
                                  final LeftRightPair<String, List<String>> checkSqlPair,
                                  final LeftRightPair<String, List<String>> insertSqlPair,
                                  final LeftRightPair<String, List<String>> updateSqlPair) throws SQLException {
        try (PreparedStatement checkStmt = conn.prepareStatement(checkSqlPair.getLeft())) {
            Map<String, Object> objectForSave =
                    prepareObjectForSave(tableInfo,
                            MapDataOperation.mapDataRow(varTrans, object, 0, 1, fieldMap.entrySet()));

            DatabaseAccess.setQueryStmtParameters(checkStmt, checkSqlPair.getRight(), objectForSave);
            ResultSet rs = checkStmt.executeQuery();
            boolean exists = false;
            try {
                Object obj = DatabaseAccess.fetchScalarObject(DatabaseAccess.fetchResultSetToObjectsList(rs));
                if (obj != null) {
                    exists = NumberBaseOpt.castObjectToInteger(obj, 0) > 0;
                }
            } catch (IOException e) {
                logger.error("mergeObject error:{}", e.getMessage(), e);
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
                    try (PreparedStatement insertStmt = conn.prepareStatement(insertSqlPair.getLeft(), Statement.RETURN_GENERATED_KEYS)) {
                        DatabaseAccess.setQueryStmtParameters(insertStmt, insertSqlPair.getRight(), objectForSave);
                        insertStmt.executeUpdate();
                        ResultSet idRs = insertStmt.getGeneratedKeys();
                        if(idRs !=null && idRs.next()) {
                            object.put(column.getPropertyName(), idRs.getObject(1));
                            idRs.close();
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

    private static LeftRightPair<Integer, String> mergeObjectOneByOne(final BizModelJSONTransform varTrans, final OptNode bizOptNode,
                                                                      final DataService databaseInfo, final MetaTable tableInfo, final boolean mergeData,
                                                                      final List<Map<String, Object>> objects, final Map<String, String> fieldMap) throws SQLException {
        String sql = "select count(*) as checkExists from " + tableInfo.getTableName()
                + " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(tableInfo, null);
        LeftRightPair<String, List<String>> checkSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);
        sql = GeneralJsonObjectDao.buildUpdateSql(tableInfo, fieldMap.keySet());
        sql += " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(tableInfo, null);
        LeftRightPair<String, List<String>> updateSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);
        sql = GeneralJsonObjectDao.buildInsertSql(tableInfo, fieldMap.keySet());
        LeftRightPair<String, List<String>> insertSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);

        String resultMsgTag = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "resultMsgTag", WRITER_RESULT_MSG_TAG);
        String resultTag = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"resultTag", WRITER_RESULT_TAG);
        Connection connection = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
        StringBuilder operateMessage = new StringBuilder(); //保存operateMessage
        int savedCount = 0;
        for (Map<String, Object> object : objects) {
            try {
                mergeObject(varTrans, connection,
                        tableInfo, fieldMap, object, mergeData, checkSqlPair, insertSqlPair, updateSqlPair);
                connection.commit();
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
        return LeftRightPair.of(savedCount, operateMessage.toString());
    }

    private static int batchMergeObjects(final BizModelJSONTransform varTrans,
                                         final DataService databaseInfo, final MetaTable tableInfo, final boolean mergeData,
                                         final List<Map<String, Object>> objects, final Map<String, String> fieldMap) throws SQLException {

        String sql = GeneralJsonObjectDao.buildInsertSql(tableInfo, fieldMap.keySet());
        LeftRightPair<String, List<String>> insertSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);
        sql = GeneralJsonObjectDao.buildUpdateSql(tableInfo, fieldMap.keySet())
             + " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(tableInfo, null);
        LeftRightPair<String, List<String>> updateSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);
        sql = "select count(*) as checkExists from " + tableInfo.getTableName()
                + " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(tableInfo, null);
        LeftRightPair<String, List<String>> checkSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);
        int n = 0, insert = 0, update = 0;
        boolean exists = false;
        PreparedStatement insertStmt = null;
        PreparedStatement updateStmt = null;
        Map<String, Object> currentOptData = null;
        MetaColumn column = tableInfo.fetchGeneratedKey();
        boolean needFetchId = tableInfo.hasGeneratedKeys() && column!=null;
        String lastErrorSql = null;
        List<Map<String, Object>> updateBatchObjects = new ArrayList<>(INT_BATCH_NUM);
        List<Map<String, Object>> insertBatchObjects = new ArrayList<>(INT_BATCH_NUM);
        Connection connection = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
        try (PreparedStatement checkStmt = connection.prepareStatement(checkSqlPair.getLeft())) {
            if(needFetchId){
                insertStmt = connection.prepareStatement(insertSqlPair.getLeft(), Statement.RETURN_GENERATED_KEYS);
            } else {
                insertStmt = connection.prepareStatement(insertSqlPair.getLeft());
            }
            updateStmt = connection.prepareStatement(updateSqlPair.getLeft());
            List<Map<String, Object>> savedObjects = new ArrayList<>(INT_BATCH_NUM);
            int rowCount = objects.size();
            int rowIndex = 0;
            for (Map<String, Object> object : objects) {

                Map<String, Object> objectForSave =
                        prepareObjectForSave(tableInfo,
                                MapDataOperation.mapDataRow(varTrans, object, rowIndex, rowCount, fieldMap.entrySet()));
                currentOptData = objectForSave;
                rowIndex++;
                DatabaseAccess.setQueryStmtParameters(checkStmt, checkSqlPair.getRight(), objectForSave);
                ResultSet rs = checkStmt.executeQuery();
                exists = false;
                try {
                    Object obj = DatabaseAccess.fetchScalarObject(DatabaseAccess.fetchResultSetToObjectsList(rs));
                    if (obj != null) {
                        exists = NumberBaseOpt.castObjectToInteger(obj, 0) > 0;
                    }
                } catch (IOException e) {
                    logger.error("mergeObject error:{}", e.getMessage(), e);
                }
                n++;
                if (exists) {
                    if(mergeData) {
                        DatabaseAccess.setQueryStmtParameters(updateStmt, updateSqlPair.getRight(), objectForSave);
                        update++;
                        updateStmt.addBatch();
                        if (update % INT_BATCH_NUM == 0) {
                            try {
                                updateStmt.executeBatch();
                            } catch (SQLException e) {
                                currentOptData = locateFailingObject(e, updateBatchObjects);
                                lastErrorSql = updateSqlPair.getLeft();
                                throw e;
                            }
                            updateStmt.clearBatch();
                        }
                    }
                } else {
                    DatabaseAccess.setQueryStmtParameters(insertStmt, insertSqlPair.getRight(), objectForSave);
                    if(needFetchId){
                        savedObjects.add(object);
                    }
                    insert++;
                    insertStmt.addBatch();
                    if (insert % INT_BATCH_NUM == 0) {
                        try {
                            insertStmt.executeBatch();
                        } catch (SQLException e) {
                            currentOptData = locateFailingObject(e, insertBatchObjects);
                            lastErrorSql = insertSqlPair.getLeft();
                            throw e;
                        }
                        if(needFetchId){
                            ResultSet idRs = insertStmt.getGeneratedKeys();
                            fetchObjectsId(savedObjects, idRs, column);
                            savedObjects.clear();
                        }
                        insertStmt.clearBatch();
                    }
                }
            }
            if (update % INT_BATCH_NUM > 0){
                try {
                    updateStmt.executeBatch();
                } catch (SQLException e) {
                    currentOptData = locateFailingObject(e, updateBatchObjects);
                    lastErrorSql = updateSqlPair.getLeft();
                    throw e;
                }
                updateStmt.clearBatch();
            }
            if (insert % INT_BATCH_NUM > 0){
                try {
                    insertStmt.executeBatch();
                } catch (SQLException e) {
                    currentOptData = locateFailingObject(e, insertBatchObjects);
                    lastErrorSql = insertSqlPair.getLeft();
                    throw e;
                }
                if(needFetchId){
                    ResultSet idRs = insertStmt.getGeneratedKeys();
                    fetchObjectsId(savedObjects, idRs, column);
                    savedObjects.clear();
                }
                insertStmt.clearBatch();
            }
        } catch (SQLException e) {
            if (lastErrorSql != null) {
                throw DatabaseAccess.createAccessExceptionWithData(lastErrorSql, e, currentOptData);
            }
            if (exists) {
                throw DatabaseAccess.createAccessExceptionWithData(updateSqlPair.getLeft(), e, currentOptData);
            } else {
                throw DatabaseAccess.createAccessExceptionWithData(insertSqlPair.getLeft(), e, currentOptData);
            }
        }finally {
            if (updateStmt != null){
                try {
                    updateStmt.close();
                } catch (SQLException e) {
                    logger.error("mergeObject error:{}", e.getMessage(), e);
                }
            }
            if (insertStmt != null){
                try {
                    insertStmt.close();
                } catch (SQLException e) {
                    logger.error("mergeObject error:{}", e.getMessage(), e);
                }
            }
        }
        return n;
    }

    private static LeftRightPair<Integer, String> updateObjectOneByOne(final BizModelJSONTransform varTrans, final OptNode bizOptNode,
                                                                       final DataService databaseInfo, final MetaTable tableInfo,
                                                                       final List<Map<String, Object>> objects, final Map<String, String> fieldMap) throws SQLException {
        String sql = GeneralJsonObjectDao.buildUpdateSql(tableInfo, fieldMap.keySet()) +
                " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(tableInfo, null);
        LeftRightPair<String, List<String>> updateSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);
        String resultMsgTag = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "resultMsgTag", WRITER_RESULT_MSG_TAG);
        String resultTag = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"resultTag", WRITER_RESULT_TAG);
        Connection connection = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
        StringBuilder operateMessage = new StringBuilder(); //保存operateMessage
        int savedCount = 0;
        for (Map<String, Object> object : objects) {
            try (PreparedStatement updateStmt = connection.prepareStatement(updateSqlPair.getLeft())) {
                Map<String, Object> objectForSave =
                        prepareObjectForSave(tableInfo,
                                MapDataOperation.mapDataRow(varTrans, object, 0, 1, fieldMap.entrySet()));
                DatabaseAccess.setQueryStmtParameters(updateStmt, updateSqlPair.getRight(), objectForSave);
                updateStmt.executeUpdate();
                connection.commit();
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
        return LeftRightPair.of(savedCount, operateMessage.toString());
    }

    private static int batchUpdateObjects(final BizModelJSONTransform varTrans, final OptNode bizOptNode,
                                          final DataService databaseInfo, final MetaTable tableInfo,
                                          final List<Map<String, Object>> objects, final Map<String, String> fieldMap) throws SQLException {

        String sql = GeneralJsonObjectDao.buildUpdateSql(tableInfo, fieldMap.keySet())
                + " where " + GeneralJsonObjectDao.buildFilterSqlByPkUseColumnName(tableInfo, null);
        LeftRightPair<String, List<String>> updateSqlPair = QueryUtils.transNamedParamSqlToParamSql(sql);
        int rowCount = objects.size();
        int rowIndex = 0, update=0;
        Connection connection = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);
        Map<String, Object> currentOptData = null;
        List<Map<String, Object>> batchErrorObjects = new ArrayList<>(INT_BATCH_NUM);
        try (PreparedStatement updateStmt = connection.prepareStatement(updateSqlPair.getLeft())) {
            for (Map<String, Object> object : objects) {
                currentOptData =
                        prepareObjectForSave(tableInfo,
                                MapDataOperation.mapDataRow(varTrans, object, rowIndex, rowCount, fieldMap.entrySet()));
                DatabaseAccess.setQueryStmtParameters(updateStmt, updateSqlPair.getRight(), currentOptData);
                update++;
                updateStmt.addBatch();
                if (update % INT_BATCH_NUM == 0) {
                    try {
                        updateStmt.executeBatch();
                    } catch (SQLException e) {
                        currentOptData = locateFailingObject(e, batchErrorObjects);
                        throw e;
                    }
                    updateStmt.clearBatch();
                }
            }
            if (updateStmt != null && update % INT_BATCH_NUM > 0){
                try {
                    updateStmt.executeBatch();
                } catch (SQLException e) {
                    currentOptData = locateFailingObject(e, batchErrorObjects);
                    throw e;
                }
                updateStmt.clearBatch();
            }
        }  catch (SQLException e) {
            throw DatabaseAccess.createAccessExceptionWithData(updateSqlPair.getLeft(), e, currentOptData);
        }
        return update;
    }

    private static void fetchObjectsId(final List<Map<String, Object>> objects, ResultSet rs, MetaColumn column) throws SQLException {
        if(rs==null) return;
        int i = 0, l = objects.size();
        while(rs.next() && i<l){
            objects.get(i).put(column.getPropertyName(), rs.getObject(1));
            i++;
        }
        rs.close();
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

}
