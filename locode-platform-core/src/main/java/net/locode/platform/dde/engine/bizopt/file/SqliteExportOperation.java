package net.locode.platform.dde.engine.bizopt.file;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.ddl.SqliteDDLOperations;
import com.centit.support.database.jsonmaptable.SqliteJsonObjectDao;
import com.centit.support.database.metadata.SimpleTableInfo;
import com.centit.support.database.utils.DatabaseAccess;
import com.centit.support.database.utils.FieldType;
import com.centit.support.file.FileIOOpt;
import com.centit.support.file.FileSystemOpt;
import com.centit.support.file.FileType;
import com.centit.support.json.JSONTransformer;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.MutablePair;
import org.apache.commons.lang3.tuple.Pair;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;
import org.sqlite.JDBC;

import java.io.File;
import java.io.IOException;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.Properties;

/**
 * type: sqliteOut
     * SQLite 数据库导出操作
 * 将数据集导出为 SQLite 数据库文件
 * @author codefan@sina.com
 */
@Service("sqliteExportOperation")
public class SqliteExportOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(SqliteExportOperation.class);

    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    private MessageSource messageSource;

    /**
     * 将数据集导出为 SQLite 数据库文件
     * data: "数据源，支持单表或多表数据",
     * dataModel: "数据模型类型，single(默认) - 列表作为表, multiTables - 多表模式",
     * tableName: "表名，单表模式 时必填",
     * primaryKey： "表主键，支持逗号分隔的复合主键，默认为 'id' 单表模式 时必填",
     * primaryKeyMap:{ //"主键字段名，多表模式",
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "表名"，
     *        value: "主键名，支持逗号分隔的复合主键",
     *      }
     *    ]
     * }
     * defaultPrimaryKey: "默认主键字段名，multiTables 模式下使用，默认为 'id'",
     * fileName: "导出的数据库文件名，支持动态模板"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 SQLite 数据库文件
     * @throws Exception SQL 异常或 IO 异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        // 获取数据源
        Object dataSet = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        if (dataSet == null) {
            logger.error("Data set '{}' not found in bizModel", "data");
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found", null, dataOptContext.getLocale()));
        }
        // 创建临时数据库文件
        String dbFileName = applicationProperties.getApp().getFileDbDir() + File.separatorChar
                + "SQL" + UuidOpt.randomString(16) + ".db";
        logger.debug("Creating temporary SQLite database: {}", dbFileName);
        String dataModel = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "dataModel", "single");
        try {
            if ("multiTables".equals(dataModel)) {
                // 多表模式
                String defaultKey = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "defaultPrimaryKey", "id");
                Map<String, String> mapInfo = OptNodeParamUtil.getStringMapParam(bizOptNode, varTrans, "primaryKeyMap");
                writeTablesData2DB(dbFileName, CollectionsOpt.objectToMap(dataSet), mapInfo, defaultKey);
                logger.info("Exported data to SQLite in multiTables mode with {} table mappings", mapInfo.size());
            } else {
                // 单表模式（默认）
                String tableName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "tableName", null);
                if (StringUtils.isBlank(tableName)) {
                    logger.error("Table name is required for listAsTable mode");
                    return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"tableName"}, dataOptContext.getLocale()));
                }
                String primaryKey = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "primaryKey", "id");
                writeTableData2DB(dbFileName, DataSetOptUtil.objectToDataList(dataSet), tableName, primaryKey);
                logger.info("Exported data to SQLite table '{}' with {} rows", tableName, DataSetOptUtil.fetchDataSize(dataSet));
            }
            // 生成文件名
            String fileName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "fileName", null);
            if (StringUtils.isNotBlank(fileName)) {
                fileName = StringBaseOpt.castObjectToString(JSONTransformer.transformer(
                        fileName, new BizModelJSONTransform(bizModel, dataSet)));
            }
            if (StringUtils.isBlank(fileName)) {
                fileName = DatetimeOpt.convertDateToString(DatetimeOpt.currentUtilDate(), "yyyyMMdd_HHmm") + ".db";
            } else if (!"db".equalsIgnoreCase(FileType.getFileExtName(fileName))) {
                fileName = fileName + ".db";
            }
            // 读取数据库文件内容
            byte[] fileBytes = FileIOOpt.readBytesFromFile(dbFileName);
            FileSystemOpt.deleteFile(dbFileName);
            logger.debug("Temporary database file deleted: {}", dbFileName);
            // 创建文件数据集
            FileDataSet fileDataSet = new FileDataSet(fileName, fileBytes.length, fileBytes);
            bizModel.putDataSet(bizOptNode.getId(), fileDataSet.getData());
            logger.info("SQLite export completed successfully, file: {}, size: {} bytes", fileName, fileBytes.length);
            return BizOptUtil.createResponseSuccessData(1);
        } catch (SQLException e) {
            logger.error("SQL error during SQLite export: {}", e.getMessage(), e);
            FileSystemOpt.deleteFile(dbFileName);
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_PROCESS_FAILED,
                    messageSource.getMessage("error.database.sql_error", new String[]{e.getMessage()}, dataOptContext.getLocale()));
        } catch (IOException e) {
            logger.error("IO error during SQLite export: {}", e.getMessage(), e);
            FileSystemOpt.deleteFile(dbFileName);
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_PROCESS_FAILED,
                    messageSource.getMessage("error.file.io_error", new String[]{e.getMessage()}, dataOptContext.getLocale()));

        }
    }

    /**
     * 设置表的主键
     *
     * @param tableInfo 表信息对象
     * @param primaryKey 主键字段名，支持逗号分隔的复合主键
     */
    private void setTablePrimaryKey(SimpleTableInfo tableInfo, String primaryKey) {
        if (StringUtils.isNotBlank(primaryKey)) {
            if (primaryKey.indexOf(',') > 0) {
                String[] keys = primaryKey.split(",");
                for (String pk : keys) {
                    SqliteDDLOperations.setTablePrimaryKey(tableInfo, pk.trim(), false);
                }
                logger.debug("Set composite primary key for table '{}': {}", tableInfo.getTableName(), primaryKey);
            } else {
                SqliteDDLOperations.setTablePrimaryKey(tableInfo, primaryKey, false);
                logger.debug("Set primary key for table '{}': {}", tableInfo.getTableName(), primaryKey);
            }
        }
    }


    /**
     * 将数据写入数据库文件
     *
     * @param dbFileName 数据库文件路径
     * @param data 数据列表
     * @param tableName 表名
     * @param primaryKey 主键
     * @throws SQLException SQL 异常
     * @throws IOException IO 异常
     */
    private void writeTableData2DB(String dbFileName, List<Map<String, Object>> data, String tableName, String primaryKey)
            throws SQLException, IOException {
        try (Connection connection = JDBC.createConnection("jdbc:sqlite:" + dbFileName, new Properties())) {
            writeTableData(connection, data, tableName, primaryKey);
        }
    }

    /**
     * 获取表名和主键配置
     *
     * @param propertyName 属性名 蛇形命名自动换为小驼峰命名方式
     * @param pkMap 主键映射
     * @param defaultKey 默认主键
     * @return 表名和主键对
     */
    public Pair<String, String> fetchTableNameAndPrimaryKey(String propertyName, Map<String, String> pkMap, String defaultKey) {
        if (propertyName.indexOf('_') > 0) {
            for (Map.Entry<String, String> entry : pkMap.entrySet()) {
                if (StringUtils.equalsIgnoreCase(entry.getKey(), propertyName)) {
                    return new MutablePair<>(entry.getKey(), entry.getValue());
                }
            }
            return new MutablePair<>(propertyName, defaultKey);
        }

        String tableName = FieldType.humpNameToColumn(propertyName, true);
        for (Map.Entry<String, String> entry : pkMap.entrySet()) {
            if (StringUtils.equalsIgnoreCase(entry.getKey(), tableName)) {
                return new MutablePair<>(entry.getKey(), entry.getValue());
            }
            if (StringUtils.equalsIgnoreCase(entry.getKey(), propertyName)) {
                if (StringUtils.equals(propertyName, propertyName.toLowerCase())) {
                    return new MutablePair<>(entry.getKey(), entry.getValue());
                }
                return new MutablePair<>(tableName, entry.getValue());
            }
        }

        if (StringUtils.equals(propertyName, propertyName.toLowerCase())) {
            return new MutablePair<>(propertyName, defaultKey);
        }
        return new MutablePair<>(tableName, defaultKey);
    }

    /**
     * 将 JSONArray 数据写入数据库
     *
     * @param connection 数据库连接
     * @param objArray JSON 数组
     * @param tableName 表名
     * @param primaryKey 主键
     * @throws SQLException SQL 异常
     * @throws IOException IO 异常
     */
    private void writeTableData(Connection connection, JSONArray objArray, String tableName, String primaryKey)
            throws SQLException, IOException {
        SimpleTableInfo tableInfo = SqliteDDLOperations.mapTableInfo(objArray, tableName);
        setTablePrimaryKey(tableInfo, primaryKey);
        SqliteDDLOperations operations = new SqliteDDLOperations();
        DatabaseAccess.doExecuteSql(connection, operations.makeCreateTableSql(tableInfo));
        SqliteJsonObjectDao jsonObjectDao = new SqliteJsonObjectDao(connection, tableInfo);
        for (Object object : objArray) {
            if (object instanceof JSONObject) {
                jsonObjectDao.saveNewObject((JSONObject) object);
            }
        }
        logger.debug("Inserted {} rows into table '{}'", objArray.size(), tableName);
    }

    /**
     * 将数据写入数据库连接
     *
     * @param connection 数据库连接
     * @param data 数据列表
     * @param tableName 表名
     * @param primaryKey 主键
     * @throws SQLException SQL 异常
     * @throws IOException IO 异常
     */
    private void writeTableData(Connection connection, List<Map<String, Object>> data, String tableName, String primaryKey)
            throws SQLException, IOException {
        SimpleTableInfo tableInfo = SqliteDDLOperations.mapTableInfo(data, tableName);
        setTablePrimaryKey(tableInfo, primaryKey);
        SqliteDDLOperations operations = new SqliteDDLOperations();
        DatabaseAccess.doExecuteSql(connection, operations.makeCreateTableSql(tableInfo));
        SqliteJsonObjectDao jsonObjectDao = new SqliteJsonObjectDao(connection, tableInfo);
        for (Map<String, Object> object : data) {
            jsonObjectDao.saveNewObject(object);
        }
        logger.debug("Inserted {} rows into table '{}'", data.size(), tableName);
    }
    /**
     * 将多表数据写入数据库文件
     *
     * @param dbFileName 数据库文件路径
     * @param datasMap 多表数据
     * @param pkMap 主键映射
     * @param defaultKey 默认主键
     * @throws SQLException SQL 异常
     * @throws IOException IO 异常
     */
    private void writeTablesData2DB(String dbFileName, Map<String, Object> datasMap, Map<String, String> pkMap, String defaultKey)
            throws SQLException, IOException {
        try (Connection connection = JDBC.createConnection("jdbc:sqlite:" + dbFileName, new Properties())) {
            for (Map.Entry<String, Object> ent : datasMap.entrySet()) {
                Pair<String, String> tableNameAndKey = fetchTableNameAndPrimaryKey(ent.getKey(), pkMap, defaultKey);
                if (ent.getValue() instanceof JSONArray tbArray) {
                    writeTableData(connection, tbArray, tableNameAndKey.getLeft(), tableNameAndKey.getRight());
                } else if (ent.getValue() instanceof List) {
                    JSONArray tbArray = JSONArray.from(ent.getValue());
                    writeTableData(connection, tbArray, tableNameAndKey.getLeft(), tableNameAndKey.getRight());
                } else if (ent.getValue() instanceof Map) {
                    JSONArray tbArray = new JSONArray();
                    JSONObject object = JSONObject.from(ent.getValue());
                    tbArray.add(object);
                    writeTableData(connection, tbArray, tableNameAndKey.getLeft(), tableNameAndKey.getRight());
                }
            }
            logger.info("Successfully exported {} tables to SQLite database", datasMap.size());
        }
    }
}
