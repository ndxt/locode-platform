package net.locode.platform.dde.engine.bizopt.hub;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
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
    /** 单个对象每种明细（列/索引/外键）的采集上限：防宽表/多索引导致内存爆炸。 */
    private static final int DEFAULT_MAX_DETAILS = 500;
    private static final int HARD_MAX_DETAILS = 5000;
    /** flattenDetails 的总扁平行上限；避免把宽表/多索引一次性展开到 BizModel。 */
    private static final int DEFAULT_MAX_FLAT_DETAILS = 5000;
    private static final int HARD_MAX_FLAT_DETAILS = 20000;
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
     * catalog : "可选，catalog 名过滤（MySQL 中 catalog 即 database）；省略时探查所有 catalog，MySQL 会跨库",
     * requiredCatalogs : "可选，调用方声明本次必须可见的 catalog 列表；数据库元数据未返回其中任一 catalog 时，将其记入 inaccessibleObjects 并令 totalKnown=false，避免权限过滤被误判为对象删除",
     * schema : "可选，schema 名过滤；省略时探查当前连接可访问的全部 schema（系统库默认排除）",
     * objectName : "可选，对象名过滤，支持 % 通配，默认 %",
     * objectTypes : "可选，对象类型，逗号分隔，如 TABLE,VIEW；默认 TABLE",
     * maxObjects : "可选，最大对象数，默认 200，上限 2000；超过截断并标记 truncated=true",
     * includeColumns : "true|false, 可选，默认 true；是否输出列、主键",
     * includeIndexes : "true|false, 可选，默认 true；是否输出索引",
     * includeForeignKeys : "true|false, 可选，默认 true；是否输出外键",
     * includeSystemSchema : "true|false, 可选，默认 false；是否包含 information_schema/mysql/pg_catalog 等系统 schema",
     * maxDetailsPerObject : "可选，单个对象每种明细(列/索引/外键)的采集上限，默认 500，上限 5000；超过截断并在该对象 truncatedDetails 标记对应类型",
     * flattenDetails: "true|false, 可选，默认 false；为 true 时附加有界的 indexSummaries/indexColumns/foreignKeyRelations/detailIssues 扁平数组，便于通用 cycle/map 逐行投影，不改变 tables 原有结构",
     * maxFlatDetails: "可选，flattenDetails 所有扁平数组共享的总行上限，默认 5000，上限 20000；超限时 flatTruncated=true 并按部分扫描处理"。
     * 节点数据集输出 {databaseCode, schema, summary:{dialect,objectTotal,returned,inaccessibleCount,inaccessibleObjects:[{name,part,reason}],objectDetailTruncated,elapsedMillis}, tables:[{name,schema,type,remarks,columns,primaryKey,foreignKeys,indexes,truncatedDetails}], tableCount, truncated}。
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
        String catalog = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "catalog", null);
        List<String> requiredCatalogs = normalizeRequiredNames(
            OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "requiredCatalogs"));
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
        boolean flattenDetails = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "flattenDetails", false);
        int maxDetails = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "maxDetailsPerObject", DEFAULT_MAX_DETAILS);
        if (maxDetails <= 0 || maxDetails > HARD_MAX_DETAILS) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                "schemaInspect 的 maxDetailsPerObject 必须在 1~" + HARD_MAX_DETAILS + " 之间");
        }
        int maxFlatDetails = OptNodeParamUtil.getIntParam(bizOptNode, varTrans,
            "maxFlatDetails", DEFAULT_MAX_FLAT_DETAILS);
        if (flattenDetails && (maxFlatDetails <= 0 || maxFlatDetails > HARD_MAX_FLAT_DETAILS)) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                "schemaInspect 的 maxFlatDetails 必须在 1~" + HARD_MAX_FLAT_DETAILS + " 之间");
        }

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
        JSONArray indexSummaries = new JSONArray();
        JSONArray indexColumns = new JSONArray();
        JSONArray foreignKeyRelations = new JSONArray();
        JSONArray detailIssues = new JSONArray();
        FlatDetailBudget flatBudget = flattenDetails ? new FlatDetailBudget(maxFlatDetails) : null;
        int tableCount = 0;
        boolean truncated = false;
        int objectDetailTruncated = 0;
        String dialect = null;
        Set<String> visibleCatalogs = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
        try {
            DatabaseMetaData md = conn.getMetaData();
            dialect = md.getDatabaseProductName();
            // 只有调用方声明必需 catalog 时才枚举 JDBC catalogs；保持旧流程在
            // 未声明 requiredCatalogs 时的性能和驱动兼容性。
            if (!requiredCatalogs.isEmpty()) {
                // getTables 可能因对象过滤为空，不能仅用返回行推断 catalog 是否可见；
                // JDBC catalog 枚举用于区分“可见但无匹配对象”和“权限不可见”。
                try (ResultSet catalogs = md.getCatalogs()) {
                    while (catalogs.next()) {
                        String visibleCatalog = catalogs.getString("TABLE_CAT");
                        if (StringUtils.isNotBlank(visibleCatalog)) {
                            visibleCatalogs.add(visibleCatalog);
                        }
                    }
                }
            }
            try (ResultSet rs = md.getTables(catalog, schema, objectName, objectTypes)) {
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
                    if (StringUtils.isNotBlank(tableCatalog)) {
                        visibleCatalogs.add(tableCatalog);
                    }
                    JSONObject tableObj = new JSONObject(new LinkedHashMap<>());
                    tableObj.put("name", tableName);
                    tableObj.put("schema", tableSchema);
                    tableObj.put("catalog", tableCatalog);
                    tableObj.put("type", rs.getString("TABLE_TYPE"));
                    tableObj.put("remarks", rs.getString("REMARKS"));
                    // 每个对象的明细独立收集：单个对象无权限或异常时记入错误明细，不中断其它对象。
                    List<String> truncatedDetails = new ArrayList<>();
                    if (includeColumns) {
                        try {
                            DetailCollectResult cols = collectColumns(md, tableCatalog, tableSchema, tableName, maxDetails);
                            tableObj.put("columns", cols.data());
                            if (cols.truncated()) {
                                truncatedDetails.add("columns");
                                if (flattenDetails) {
                                    flatBudget.add(detailIssues,
                                        truncatedIssue(tableName, "columns", maxDetails));
                                }
                            }
                            tableObj.put("primaryKey", collectPrimaryKey(md, tableCatalog, tableSchema, tableName));
                        } catch (SQLException colEx) {
                            JSONObject issue = inaccessible(tableName, "columns", colEx);
                            inaccessibleObjects.add(issue);
                            if (flattenDetails) {
                                flatBudget.add(detailIssues, issue);
                            }
                        }
                    }
                    if (includeForeignKeys) {
                        try {
                            DetailCollectResult fks = collectForeignKeys(md, tableCatalog, tableSchema, tableName, maxDetails);
                            tableObj.put("foreignKeys", fks.data());
                            if (fks.truncated()) {
                                truncatedDetails.add("foreignKeys");
                                if (flattenDetails) {
                                    flatBudget.add(detailIssues,
                                        truncatedIssue(tableName, "foreignKeys", maxDetails));
                                }
                            }
                            if (flattenDetails) {
                                appendForeignKeyRows(flatBudget, foreignKeyRelations, databaseCode,
                                    tableCatalog, tableSchema, tableName, rsTableType(tableObj),
                                    (JSONArray) tableObj.get("foreignKeys"));
                            }
                        } catch (SQLException fkEx) {
                            JSONObject issue = inaccessible(tableName, "foreignKeys", fkEx);
                            inaccessibleObjects.add(issue);
                            if (flattenDetails) {
                                flatBudget.add(detailIssues, issue);
                            }
                        }
                    }
                    if (includeIndexes) {
                        try {
                            DetailCollectResult idx = collectIndexes(md, tableCatalog, tableSchema, tableName, maxDetails);
                            tableObj.put("indexes", idx.data());
                            if (idx.truncated()) {
                                truncatedDetails.add("indexes");
                                if (flattenDetails) {
                                    flatBudget.add(detailIssues,
                                        truncatedIssue(tableName, "indexes", maxDetails));
                                }
                            }
                            if (flattenDetails) {
                                appendIndexRows(flatBudget, indexSummaries, indexColumns, databaseCode,
                                    tableCatalog, tableSchema, tableName, rsTableType(tableObj),
                                    (JSONArray) tableObj.get("indexes"));
                            }
                        } catch (SQLException idxEx) {
                            JSONObject issue = inaccessible(tableName, "indexes", idxEx);
                            inaccessibleObjects.add(issue);
                            if (flattenDetails) {
                                flatBudget.add(detailIssues, issue);
                            }
                        }
                    }
                    if (!truncatedDetails.isEmpty()) {
                        tableObj.put("truncatedDetails", truncatedDetails);
                        objectDetailTruncated++;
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
        for (String requiredCatalog : requiredCatalogs) {
            if (!visibleCatalogs.contains(requiredCatalog)) {
                inaccessibleObjects.add(missingRequiredCatalog(requiredCatalog));
            }
        }
        long elapsedMillis = System.currentTimeMillis() - startMillis;

        JSONObject summary = new JSONObject(new LinkedHashMap<>());
        summary.put("dialect", dialect);
        summary.put("objectTotal", tableCount);
        summary.put("returned", tableCount);
        summary.put("totalKnown", !truncated && inaccessibleObjects.isEmpty());
        if (!requiredCatalogs.isEmpty()) {
            summary.put("visibleCatalogs", new JSONArray(visibleCatalogs));
            summary.put("requiredCatalogs", new JSONArray(requiredCatalogs));
        }
        summary.put("inaccessibleCount", inaccessibleObjects.size());
        summary.put("inaccessibleObjects", inaccessibleObjects);
        summary.put("objectDetailTruncated", objectDetailTruncated);
        summary.put("elapsedMillis", elapsedMillis);

        JSONObject result = new JSONObject(new LinkedHashMap<>());
        result.put("databaseCode", databaseCode);
        result.put("schema", schema);
        result.put("summary", summary);
        result.put("tables", tables);
        result.put("tableCount", tableCount);
        // 扁平输出也属于探查结果；达到总上限时不能被调用方误认为完整扫描。
        boolean flatTruncated = flatBudget != null && flatBudget.truncated();
        result.put("truncated", truncated || flatTruncated);
        if (flattenDetails) {
            result.put("indexSummaries", indexSummaries);
            result.put("indexColumns", indexColumns);
            result.put("foreignKeyRelations", foreignKeyRelations);
            result.put("detailIssues", detailIssues);
            result.put("flatTruncated", flatTruncated);
            summary.put("flatDetailTruncated", flatTruncated);
        }
        dataOptContext.recordCurrentTruncated(truncated || flatTruncated);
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

    private static List<String> normalizeRequiredNames(List<String> names) {
        if (names == null || names.isEmpty()) {
            return List.of();
        }
        Set<String> normalized = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
        for (String name : names) {
            if (StringUtils.isBlank(name)) continue;
            for (String value : name.split(",")) {
                String trimmed = value.trim();
                if (StringUtils.isNotBlank(trimmed)) normalized.add(trimmed);
            }
        }
        return new ArrayList<>(normalized);
    }

    private static JSONObject missingRequiredCatalog(String catalog) {
        JSONObject issue = new JSONObject(new LinkedHashMap<>());
        issue.put("name", catalog);
        issue.put("part", "catalog");
        issue.put("issueType", "INACCESSIBLE");
        issue.put("reason", "required catalog is not visible to the current database account");
        return issue;
    }

    private static DetailCollectResult collectColumns(DatabaseMetaData md, String catalog, String schema, String table, int max) throws SQLException {
        JSONArray columns = new JSONArray();
        boolean truncated = false;
        try (ResultSet rs = md.getColumns(catalog, schema, table, "%")) {
            while (rs.next()) {
                if (columns.size() >= max) {
                    truncated = true;
                    break;
                }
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
        return new DetailCollectResult(columns, truncated);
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

    private static DetailCollectResult collectForeignKeys(DatabaseMetaData md, String catalog, String schema, String table, int max) throws SQLException {
        JSONArray fks = new JSONArray();
        boolean truncated = false;
        try (ResultSet rs = md.getImportedKeys(catalog, schema, table)) {
            while (rs.next()) {
                if (fks.size() >= max) {
                    truncated = true;
                    break;
                }
                JSONObject fk = new JSONObject(new LinkedHashMap<>());
                fk.put("name", rs.getString("FK_NAME"));
                fk.put("columnName", rs.getString("FKCOLUMN_NAME"));
                fk.put("referencesSchema", rs.getString("PKTABLE_SCHEM"));
                fk.put("referencesTable", rs.getString("PKTABLE_NAME"));
                fk.put("referencesColumn", rs.getString("PKCOLUMN_NAME"));
                fks.add(fk);
            }
        }
        return new DetailCollectResult(fks, truncated);
    }

    private static DetailCollectResult collectIndexes(DatabaseMetaData md, String catalog, String schema, String table, int max) throws SQLException {
        // indexInfoByTable -> 同一索引多列会多次返回，按索引名聚合
        Map<String, JSONObject> indexMap = new LinkedHashMap<>();
        boolean truncated = false;
        try (ResultSet rs = md.getIndexInfo(catalog, schema, table, false, true)) {
            while (rs.next()) {
                String indexName = rs.getString("INDEX_NAME");
                if (indexName == null) {
                    continue;
                }
                // 仅在新索引且已达上限时截断，避免给已聚合索引追加列时误判
                if (!indexMap.containsKey(indexName) && indexMap.size() >= max) {
                    truncated = true;
                    break;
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
        return new DetailCollectResult(new JSONArray(indexMap.values()), truncated);
    }

    private static String rsTableType(JSONObject table) {
        return table == null ? null : table.getString("type");
    }

    private static void appendIndexRows(FlatDetailBudget budget, JSONArray summaries, JSONArray rows,
                                        String databaseCode, String catalog, String schema, String table,
                                        String tableType, JSONArray indexes) {
        if (indexes == null) return;
        for (Object value : indexes) {
            if (!(value instanceof JSONObject index)) continue;
            JSONArray columns = index.getJSONArray("columns");
            JSONObject summary = new JSONObject(new LinkedHashMap<>());
            summary.put("databaseCode", databaseCode);
            summary.put("catalog", catalog);
            summary.put("schema", schema);
            summary.put("tableName", table);
            summary.put("tableType", tableType);
            summary.put("objectKey", objectKey(databaseCode, catalog, schema, tableType, table));
            summary.put("indexName", index.getString("name"));
            summary.put("unique", index.getBooleanValue("unique"));
            summary.put("columns", columns == null ? new JSONArray() : columns);
            if (!budget.add(summaries, summary)) break;
            if (columns == null) continue;
            for (int i = 0; i < columns.size(); i++) {
                JSONObject row = new JSONObject(new LinkedHashMap<>());
                row.put("databaseCode", databaseCode);
                row.put("catalog", catalog);
                row.put("schema", schema);
                row.put("tableName", table);
                row.put("tableType", tableType);
                row.put("objectKey", objectKey(databaseCode, catalog, schema, tableType, table));
                row.put("indexName", index.getString("name"));
                row.put("unique", index.getBooleanValue("unique"));
                row.put("ordinal", i + 1);
                row.put("columnName", columns.get(i));
                if (!budget.add(rows, row)) break;
            }
            if (budget.truncated()) break;
        }
    }

    private static void appendForeignKeyRows(FlatDetailBudget budget, JSONArray rows, String databaseCode,
                                             String catalog, String schema, String table, String tableType,
                                             JSONArray foreignKeys) {
        if (foreignKeys == null) return;
        for (Object value : foreignKeys) {
            if (!(value instanceof JSONObject fk)) continue;
            JSONObject row = new JSONObject(new LinkedHashMap<>());
            row.put("databaseCode", databaseCode);
            row.put("catalog", catalog);
            row.put("schema", schema);
            row.put("tableName", table);
            row.put("tableType", tableType);
            row.put("childObjectKey", objectKey(databaseCode, catalog, schema, tableType, table));
            row.put("constraintName", fk.getString("name"));
            row.put("columnName", fk.getString("columnName"));
            row.put("referencesSchema", fk.getString("referencesSchema"));
            row.put("referencesTable", fk.getString("referencesTable"));
            row.put("referencesColumn", fk.getString("referencesColumn"));
            row.put("parentObjectKey", objectKey(databaseCode, catalog,
                fk.getString("referencesSchema"), "TABLE", fk.getString("referencesTable")));
            if (!budget.add(rows, row)) break;
        }
    }

    /** flattenDetails 的所有附加数组共享一个有界预算。 */
    private static final class FlatDetailBudget {
        private final int maxRows;
        private int usedRows;
        private boolean truncated;

        private FlatDetailBudget(int maxRows) {
            this.maxRows = maxRows;
        }

        private boolean add(JSONArray rows, JSONObject value) {
            if (usedRows >= maxRows) {
                truncated = true;
                return false;
            }
            rows.add(value);
            usedRows++;
            return true;
        }

        private boolean truncated() {
            return truncated;
        }
    }

    private static String objectKey(String databaseCode, String catalog, String schema,
                                    String tableType, String tableName) {
        return String.valueOf(databaseCode) + "|" + String.valueOf(catalog) + "|"
            + String.valueOf(schema) + "|" + String.valueOf(tableType) + "|"
            + String.valueOf(tableName);
    }

    private static JSONObject truncatedIssue(String tableName, String part, int maxDetails) {
        JSONObject issue = new JSONObject(new LinkedHashMap<>());
        issue.put("name", tableName);
        issue.put("part", part);
        issue.put("issueType", "TRUNCATED");
        issue.put("reason", "maxDetailsPerObject=" + maxDetails);
        return issue;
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

    /** 单类明细采集结果：数据 + 是否因达到 maxDetailsPerObject 上限而截断。 */
    private record DetailCollectResult(JSONArray data, boolean truncated) {
    }
}
