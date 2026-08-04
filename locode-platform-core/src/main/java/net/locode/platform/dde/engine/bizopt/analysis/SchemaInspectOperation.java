package net.locode.platform.dde.engine.bizopt.analysis;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.apache.commons.lang3.StringUtils;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;


@Service("schemaInspectOperation")
public class SchemaInspectOperation implements BizOperation {

    public static final String ALGORITHM_VERSION = "schema-inspect-v1";
    private static final int DEFAULT_MAX_OBJECTS = 200;
    private static final int HARD_MAX_OBJECTS = 2000;
    private static final Set<String> SYSTEM_SCHEMAS = new HashSet<>(Arrays.asList(
        "information_schema", "mysql", "performance_schema", "sys",
        "pg_catalog", "pg_toast", "PUBLIC"));

    private final MetaDataCache metaDataCache;
    private final MessageSource messageSource;

    public SchemaInspectOperation(MetaDataCache metaDataCache, MessageSource messageSource) {
        this.metaDataCache = metaDataCache;
        this.messageSource = messageSource;
    }

    /**
     * type: schemaInspect
     * 任意数据源结构探查；只读，不依赖 MetaTable，不开启写。通过 JDBC DatabaseMetaData 跨库获取
     * 表/视图、列、主键、外键、索引信息。
     * databaseId : "数据库资源ID，必填",
     * schema : "可选，schema 名过滤；省略时探查当前连接可访问的全部 schema（系统库默认排除）",
     * objectName : "可选，对象名过滤，支持 % 通配，默认 %",
     * objectTypes : "可选，对象类型，逗号分隔，如 TABLE,VIEW；默认 TABLE",
     * maxObjects : "可选，最大对象数，默认 200，上限 2000；超过截断并标记 truncated=true",
     * includeColumns : "true|false, 可选，默认 true；是否输出列、主键",
     * includeIndexes : "true|false, 可选，默认 true；是否输出索引",
     * includeForeignKeys : "true|false, 可选，默认 true；是否输出外键",
     * includeSystemSchema : "true|false, 可选，默认 false；是否包含 information_schema/mysql/pg_catalog 等系统 schema",
     * 节点数据集输出 {databaseCode, schema, summary:{dialect,objectTotal,returned,inaccessibleCount,inaccessibleObjects:[{name,part,reason}],elapsedMillis}, tables:[{name,schema,type,remarks,columns,primaryKey,foreignKeys,indexes}], tableCount, truncated}。
     * 单个对象的列/主键/外键/索引无权限或异常时记入 summary.inaccessibleObjects，继续处理其它对象，不整体失败、不泄露连接凭据。
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        dataOptContext.recordCurrentInputCount(0);
        dataOptContext.setCurrentAlgorithmVersion(ALGORITHM_VERSION);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        String databaseCode = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "databaseId", null);
        if (StringUtils.isBlank(databaseCode)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                messageSource.getMessage("error.701.field_is_blank", new String[]{"databaseId"}, dataOptContext.getLocale()));
        }
        String schema = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "schema", null);
        String objectName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "objectName", "%");
        if (StringUtils.isBlank(objectName)) {
            objectName = "%";
        }
        String objectTypesRaw = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "objectTypes", "TABLE");
        String[] objectTypes = Arrays.stream(objectTypesRaw.split(","))
            .map(String::trim).filter(StringUtils::isNotBlank).toArray(String[]::new);
        int maxObjects = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "maxObjects", DEFAULT_MAX_OBJECTS);
        if (maxObjects <= 0 || maxObjects > HARD_MAX_OBJECTS) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                "schemaInspect 的 maxObjects 必须在 1~" + HARD_MAX_OBJECTS + " 之间");
        }
        boolean includeColumns = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "includeColumns", true);
        boolean includeIndexes = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "includeIndexes", true);
        boolean includeForeignKeys = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "includeForeignKeys", true);
        boolean includeSystemSchema = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "includeSystemSchema", false);

        DataService databaseInfo = metaDataCache.getDataService(databaseCode);
        if (databaseInfo == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PRECONDITION_FAILED,
                "schemaInspect 数据库资源不存在: " + databaseCode);
        }
        if (!StringUtils.equalsIgnoreCase(DataService.TYPE_DATABASE, databaseInfo.getServiceType())) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                "schemaInspect 只支持关系型数据库资源");
        }
        String topUnit = dataOptContext.fetchTopUnit();
        String resourceTopUnit = databaseInfo.getTopUnit();
        if (StringUtils.isBlank(topUnit) || StringUtils.isBlank(resourceTopUnit)
            || (!StringUtils.equals(topUnit, resourceTopUnit)
            && !ConstValueRepo.SYSTEM_TENANT_TOP_UNIT.equals(resourceTopUnit)
            && !ConstValueRepo.SYSTEM_TENANT_TOP_UNIT.equals(topUnit))) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_BAD_PROCESS_DATASCOPE,
                "schemaInspect 无权访问该数据库资源");
        }
        dataOptContext.checkExecutionAllowed();
        Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(databaseInfo);

        long startMillis = System.currentTimeMillis();
        JSONArray tables = new JSONArray();
        JSONArray inaccessibleObjects = new JSONArray();
        int tableCount = 0;
        boolean truncated = false;
        String dialect = null;
        try {
            DatabaseMetaData md = conn.getMetaData();
            dialect = md.getDatabaseProductName();
            try (ResultSet rs = md.getTables(null, schema, objectName, objectTypes)) {
                while (rs.next()) {
                    dataOptContext.checkExecutionAllowed();
                    String tableSchema = rs.getString("TABLE_SCHEM");
                    String tableCatalog = rs.getString("TABLE_CAT");
                    if (!includeSystemSchema && (isSystemName(tableSchema) || isSystemName(tableCatalog))) {
                        continue;
                    }
                    if (tableCount >= maxObjects) {
                        truncated = true;
                        break;
                    }
                    String tableName = rs.getString("TABLE_NAME");
                    JSONObject tableObj = new JSONObject(new LinkedHashMap<>());
                    tableObj.put("name", tableName);
                    tableObj.put("schema", tableSchema);
                    tableObj.put("catalog", tableCatalog);
                    tableObj.put("type", rs.getString("TABLE_TYPE"));
                    tableObj.put("remarks", rs.getString("REMARKS"));
                    // 每个对象的明细独立收集：单个对象无权限或异常时记入错误明细，不中断其它对象。
                    if (includeColumns) {
                        try {
                            tableObj.put("columns", collectColumns(md, tableCatalog, tableSchema, tableName));
                            tableObj.put("primaryKey", collectPrimaryKey(md, tableCatalog, tableSchema, tableName));
                        } catch (SQLException colEx) {
                            inaccessibleObjects.add(inaccessible(tableName, "columns", colEx));
                        }
                    }
                    if (includeForeignKeys) {
                        try {
                            tableObj.put("foreignKeys", collectForeignKeys(md, tableCatalog, tableSchema, tableName));
                        } catch (SQLException fkEx) {
                            inaccessibleObjects.add(inaccessible(tableName, "foreignKeys", fkEx));
                        }
                    }
                    if (includeIndexes) {
                        try {
                            tableObj.put("indexes", collectIndexes(md, tableCatalog, tableSchema, tableName));
                        } catch (SQLException idxEx) {
                            inaccessibleObjects.add(inaccessible(tableName, "indexes", idxEx));
                        }
                    }
                    dataOptContext.checkOutputRows(tableCount + 1);
                    tables.add(tableObj);
                    tableCount++;
                }
            }
        } catch (SQLException e) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED,
                "schemaInspect 读取结构失败：" + safeMessage(e));
        }
        long elapsedMillis = System.currentTimeMillis() - startMillis;

        JSONObject summary = new JSONObject(new LinkedHashMap<>());
        summary.put("dialect", dialect);
        summary.put("objectTotal", tableCount);
        summary.put("returned", tableCount);
        summary.put("totalKnown", !truncated);
        summary.put("inaccessibleCount", inaccessibleObjects.size());
        summary.put("inaccessibleObjects", inaccessibleObjects);
        summary.put("elapsedMillis", elapsedMillis);

        JSONObject result = new JSONObject(new LinkedHashMap<>());
        result.put("databaseCode", databaseCode);
        result.put("schema", schema);
        result.put("summary", summary);
        result.put("tables", tables);
        result.put("tableCount", tableCount);
        result.put("truncated", truncated);
        dataOptContext.recordCurrentTruncated(truncated);
        dataOptContext.checkOutputForPublication(result, 1);
        bizModel.putDataSet(bizOptNode.getId(), result);
        return BizOptUtil.createResponseSuccessData(tableCount);
    }

    private static boolean isSystemName(String name) {
        if (StringUtils.isBlank(name)) {
            return false;
        }
        return SYSTEM_SCHEMAS.contains(name.toLowerCase(Locale.ROOT));
    }

    private static JSONArray collectColumns(DatabaseMetaData md, String catalog, String schema, String table) throws SQLException {
        JSONArray columns = new JSONArray();
        try (ResultSet rs = md.getColumns(catalog, schema, table, "%")) {
            while (rs.next()) {
                JSONObject col = new JSONObject(new LinkedHashMap<>());
                col.put("name", rs.getString("COLUMN_NAME"));
                col.put("typeName", rs.getString("TYPE_NAME"));
                col.put("dataType", rs.getInt("DATA_TYPE"));
                col.put("length", rs.getInt("COLUMN_SIZE"));
                col.put("nullable", rs.getInt("NULLABLE") == DatabaseMetaData.columnNullable);
                col.put("defaultValue", rs.getString("COLUMN_DEF"));
                col.put("remarks", rs.getString("REMARKS"));
                col.put("ordinal", rs.getInt("ORDINAL_POSITION"));
                columns.add(col);
            }
        }
        return columns;
    }

    private static List<String> collectPrimaryKey(DatabaseMetaData md, String catalog, String schema, String table) throws SQLException {
        List<String> pk = new ArrayList<>();
        try (ResultSet rs = md.getPrimaryKeys(catalog, schema, table)) {
            while (rs.next()) {
                pk.add(rs.getString("COLUMN_NAME"));
            }
        }
        return pk;
    }

    private static JSONArray collectForeignKeys(DatabaseMetaData md, String catalog, String schema, String table) throws SQLException {
        JSONArray fks = new JSONArray();
        try (ResultSet rs = md.getImportedKeys(catalog, schema, table)) {
            while (rs.next()) {
                JSONObject fk = new JSONObject(new LinkedHashMap<>());
                fk.put("name", rs.getString("FK_NAME"));
                fk.put("columnName", rs.getString("FKCOLUMN_NAME"));
                fk.put("referencesSchema", rs.getString("PKTABLE_SCHEM"));
                fk.put("referencesTable", rs.getString("PKTABLE_NAME"));
                fk.put("referencesColumn", rs.getString("PKCOLUMN_NAME"));
                fks.add(fk);
            }
        }
        return fks;
    }

    private static JSONArray collectIndexes(DatabaseMetaData md, String catalog, String schema, String table) throws SQLException {
        // indexInfoByTable -> 同一索引多列会多次返回，按索引名聚合
        Map<String, JSONObject> indexMap = new LinkedHashMap<>();
        try (ResultSet rs = md.getIndexInfo(catalog, schema, table, false, true)) {
            while (rs.next()) {
                String indexName = rs.getString("INDEX_NAME");
                if (indexName == null) {
                    continue;
                }
                JSONObject idx = indexMap.computeIfAbsent(indexName, k -> {
                    JSONObject o = new JSONObject(new LinkedHashMap<>());
                    o.put("name", k);
                    o.put("unique", true);
                    o.put("columns", new JSONArray());
                    return o;
                });
                String col = rs.getString("COLUMN_NAME");
                if (col != null) {
                    ((JSONArray) idx.get("columns")).add(col);
                }
                if (rs.getBoolean("NON_UNIQUE")) {
                    idx.put("unique", false);
                }
            }
        }
        return new JSONArray(indexMap.values());
    }

    /** 安全的错误消息：不暴露连接字符串/凭据，仅保留 SQLState 与简短文本 */
    private static String safeMessage(SQLException e) {
        String msg = e.getMessage();
        if (msg != null && msg.length() > 200) {
            msg = msg.substring(0, 200);
        }
        return "SQLState=" + e.getSQLState() + ", " + msg;
    }

    /** 构造单个不可访问对象的错误明细（不含连接凭据）。 */
    private static JSONObject inaccessible(String tableName, String part, SQLException e) {
        JSONObject obj = new JSONObject(new LinkedHashMap<>());
        obj.put("name", tableName);
        obj.put("part", part);
        obj.put("reason", safeMessage(e));
        return obj;
    }
}
