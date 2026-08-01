package net.locode.platform.dde.engine.bizopt.file;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.metadata.JdbcMetadata;
import com.centit.support.database.metadata.SimpleTableInfo;
import com.centit.support.database.utils.DatabaseAccess;
import com.centit.support.database.utils.FieldType;
import com.centit.support.database.utils.QueryUtils;
import com.centit.support.file.FileIOOpt;
import com.centit.support.file.FileSystemOpt;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.dde.utils.SensitiveDataRedactor;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;
import org.sqlite.JDBC;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.List;
import java.util.Properties;


/**
 * type: sqliteIn
     * SQLite 文件导入操作
 * 支持从 SQLite 数据库文件中读取数据
 * @author codefan@sina.com
 */
@Service("sqliteImportOperation")
public class SqliteImportOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(SqliteImportOperation.class);

    @Autowired
    private ApplicationProperties applicationProperties;

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * SQLite 文件导入操作
     * file: "SQLite 数据库文件",
     * readType: "读取类型: singleTable(单表)、sql(SQL查询)、multiTables(多表)、allTables(所有表,默认)",
     * tableName: "表名，readType=singleTable 时使用",
     * querySQL: "查询SQL，readType=sql 时使用",
     * tableNames: "表名列表(逗号分隔)，readType=multiTables 时使用"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 单表返回 JSONArray，多表返回 JSONObject
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        FileDataSet fileInfo = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "file");
        if (fileInfo == null) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"file"}, dataOptContext.getLocale()));
        }
        String dbFileName =applicationProperties.getApp().getFileDbDir() + File.separatorChar
                + "SQL" + UuidOpt.randomString(16) + ".db";
        Object resObj = null;
        try (InputStream inputStream = fileInfo.getFileInputStream()) {
            if (inputStream == null) {
                return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                        messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"file"}, dataOptContext.getLocale()));
            }
            // 创建数据库文件
            FileIOOpt.writeInputStreamToFile(inputStream, dbFileName);
            String readType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "readType", "allTables");
            if ("singleTable".equals(readType)) {
                String tableName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "tableName", null);
                if (StringUtils.isBlank(tableName)) {
                    return ResponseData.makeErrorMessage(
                            ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"tableName"}, dataOptContext.getLocale()));
                }
                resObj = readDataFormTable(dbFileName, tableName);
            } else if ("sql".equals(readType)) {
                String querySQL = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "querySQL", null);
                if (StringUtils.isBlank(querySQL)) {
                    return ResponseData.makeErrorMessage(
                            ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"querySQL"}, dataOptContext.getLocale()));
                }
                resObj = readDataUsingSql(dbFileName, querySQL);
            } else if ("multiTables".equals(readType)) {
                String tableNames = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "tableNames", null);
                if (StringUtils.isBlank(tableNames)) {
                    return ResponseData.makeErrorMessage(
                            ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.field_is_blank", new String[]{"tableNames"}, dataOptContext.getLocale()));
                }
                resObj = readDataFormTables(dbFileName, tableNames);
            } else { // allTables
                resObj = readDataFormTables(dbFileName);
            }
            bizModel.putDataSet(bizOptNode.getId(), resObj);
            return BizOptUtil.createResponseSuccessData(DataSetOptUtil.fetchDataSize(resObj));
        } catch (SQLException | IOException e) {
            logger.error("Failed to import SQLite database: {}", dbFileName, e);
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_PROCESS_FAILED, e.getMessage());
        } finally {
            FileSystemOpt.deleteFile(dbFileName);
        }
    }

    private JSONArray readDataFormTable(String dbFileName, String tableName) throws SQLException, IOException {
        try (Connection connection = JDBC.createConnection("jdbc:sqlite:" + dbFileName, new Properties())) {
            //避免sql注入
            String sql = "SELECT * FROM \"" + QueryUtils.trimSqlIdentifier(tableName)+"\"";
            logger.debug("Reading data from table: {}", tableName);
            return DatabaseAccess.findObjectsAsJSON(connection, sql);
        }
    }

    private void validateSqlStatement(String sql) {
        // 只允许 SELECT 查询
        String normalizedSql = sql.trim().toUpperCase();
        if (!normalizedSql.startsWith("SELECT")) {
            throw new ObjectException("Only SELECT queries are allowed");
        }
        // 禁止危险关键字
        String[] dangerousKeywords = {
                "ATTACH", "DETACH", "PRAGMA", "CREATE", "DROP", "ALTER",
                "INSERT", "UPDATE", "DELETE", "EXEC", "EXECUTE", "LOAD_EXTENSION"
        };
        for (String keyword : dangerousKeywords) {
            if (normalizedSql.contains(keyword)) {
                throw new ObjectException("SQL contains forbidden keyword: " + keyword);
            }
        }
        // 禁止多语句执行
        if (sql.contains(";")) {
            throw new ObjectException("Multiple statements are not allowed");
        }
    }

    private JSONArray readDataUsingSql(String dbFileName, String sqlSen) throws SQLException, IOException {
        // 1. 验证 SQL 语句安全性
        validateSqlStatement(sqlSen);
        try (Connection connection = JDBC.createConnection("jdbc:sqlite:" + dbFileName, new Properties())) {
            logger.debug("Executing SQL query: {}", SensitiveDataRedactor.redactSql(sqlSen));
            return DatabaseAccess.findObjectsAsJSON(connection, sqlSen);
        }
    }

    private JSONObject readDataFormTables(String dbFileName, String tableNames) throws SQLException, IOException {
        JSONObject object = new JSONObject();
        String[] tabNames = tableNames.split(",");
        if (tabNames.length == 0) {
            return object;
        }
        try (Connection connection = JDBC.createConnection("jdbc:sqlite:" + dbFileName, new Properties())) {
            for (String tn : tabNames) {
                String tableName = QueryUtils.trimSqlIdentifier(tn);
                if (StringUtils.isNotBlank(tableName)) {
                    JSONArray dataList = DatabaseAccess.findObjectsAsJSON(connection,
                        "SELECT * FROM \"" + tableName + "\"");
                    object.put(FieldType.mapPropName(tableName), dataList);
                    logger.debug("Read {} rows from table: {}", dataList.size(), tableName);
                }
            }
            return object;
        }
    }

    private JSONObject readDataFormTables(String dbFileName) throws SQLException, IOException {
        JSONObject object = new JSONObject();
        try (Connection connection = JDBC.createConnection("jdbc:sqlite:" + dbFileName, new Properties())) {
            JdbcMetadata metadata = new JdbcMetadata();
            metadata.setDBConfig(connection);
            List<SimpleTableInfo> tableInfos = metadata.listTables(false, null);
            if (tableInfos != null && !tableInfos.isEmpty()) {
                for (SimpleTableInfo ti : tableInfos) {
                    JSONArray dataList = DatabaseAccess.findObjectsAsJSON(connection,
                        "SELECT * FROM \"" + ti.getTableName() + "\"");
                    object.put(FieldType.mapPropName(ti.getTableName()), dataList);
                    logger.debug("Read {} rows from table: {}", dataList.size(), ti.getTableName());
                }
            }
            return object;
        }
    }
}
