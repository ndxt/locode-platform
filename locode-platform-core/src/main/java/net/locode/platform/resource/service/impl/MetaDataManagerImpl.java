package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.metadata.JdbcMetadata;
import com.centit.support.database.metadata.SimpleTableField;
import com.centit.support.database.metadata.SimpleTableInfo;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.FieldType;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.resource.dao.*;
import net.locode.platform.resource.po.*;
import net.locode.platform.resource.service.DictionaryManager;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaDataManager;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.utils.JdbcTableVerification;
import net.locode.platform.resource.utils.TableStructureState;
import net.locode.platform.resource.utils.TableBaselineReader;
import net.locode.platform.resource.vo.MetaTableCascade;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.commons.lang3.tuple.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.BeanWrapperImpl;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;

/**
 * @author zhf
 */
@Service
@Transactional
public class MetaDataManagerImpl implements MetaDataManager {
    private static final Logger logger = LoggerFactory.getLogger(MetaDataManagerImpl.class);
    private static final String CONTAIN_SCHEMA = "schema";
    private static final String CONTAIN_ORACLE = "oracle";
    private static final Set<String> TABLE_PROPS = Set.of("fulltextSearch", "writeOptLog", "deleteTagField", "checkVersionField", "accessType", "objectTitle", "tableLabelName", "tableComment");
    private static final Set<String> COLUMN_PROPS = Set.of("fieldLabelName", "columnComment", "accessType", "mandatory", "lazyFetch", "referenceType", "referenceData", "checkRuleId", "checkRuleParams", "autoCreateCondition", "autoCreateRule", "autoCreateParam", "sensitiveType");

    @Autowired
    private DataServiceDao dataServiceDao;

    @Autowired
    private MetaTableDao metaTableDao;

    @Autowired
    private MetaColumnDao metaColumnDao;

    @Autowired
    private MetaRelationDao metaRelationDao;

    @Autowired
    private TableStructDao tableStructDao;

    @Autowired
    private MetaDataCache metaDataCache;

    @Autowired
    private DictionaryManager dictionaryManager;

    @Autowired
    private ApplicationResourcesManager applicationResourcesManager;

    @Autowired
    private net.locode.platform.resource.service.TableBatchManager tableBatchManager;


    @Override
    public List<DataService> listDatabase(String applicationId) {
        return dataServiceDao.listServicesByAppId(applicationId);
    }

    @Override
    public JSONArray listMetaTables(Map<String, Object> filterMap, PageDesc pageDesc) {
        return metaTableDao.listObjectsByPropertiesAsJson(filterMap, pageDesc);
    }

    @Override
    public DataService getDatabaseInfo(String databaseCode) {
        return dataServiceDao.getDataServiceById(databaseCode);
    }

    @Override
    public JSONArray syncDb(String databaseCode, String recorder, String[] tableNames) {
        List<SimpleTableInfo> dbTables;
        List<MetaTable> metaTables;
        if (tableNames != null) {
            dbTables = getJdbcMetadata(databaseCode, true, tableNames);
            Set<String> selected = new HashSet<>();
            for (String name : tableNames) selected.add(net.locode.platform.resource.utils.TableStructureState.key(name));
            metaTables = new ArrayList<>(metaTableDao.listObjectsByProperties(Map.of("serviceId", databaseCode)));
            metaTables.removeIf(t -> !selected.contains(net.locode.platform.resource.utils.TableStructureState.key(t.getTableName())));
        } else {
            dbTables = getJdbcMetadata(databaseCode, true, null);
            metaTables = metaTableDao.listObjectsByProperties(Map.of("serviceId", databaseCode));
        }

        Triple<List<SimpleTableInfo>, List<Pair<MetaTable, SimpleTableInfo>>, List<MetaTable>> triple =
            compareMetaBetweenDbTables(metaTables, dbTables,  (o1, o2) ->
                    Strings.CS.compare(o1.getTableName().toUpperCase(), o2.getTableName().toUpperCase()));
        tableBatchManager.confirmMissing(databaseCode, triple.getRight());
        if (triple.getLeft() != null && !triple.getLeft().isEmpty()) {
            addSyncData(databaseCode, recorder, triple.getLeft());
        }
        if (triple.getRight() != null && !triple.getRight().isEmpty()) {
            markPendingRebuild(triple.getRight(), recorder);
        }
        if (triple.getMiddle() != null && !triple.getMiddle().isEmpty()) {
            updateSyncData(recorder, triple.getMiddle());
        }
        // 批量反向工程同步涉及多表增删改，整体 evict 最稳妥（sync 是低频管理操作）
        tableBatchManager.record(databaseCode, tableNames);
        metaDataCache.evictAll();
        if (tableNames == null) {
            Set<String> names = new java.util.LinkedHashSet<>();
            dbTables.forEach(table -> names.add(table.getTableName()));
            metaTables.forEach(table -> names.add(table.getTableName()));
            tableNames = names.toArray(String[]::new);
        }
        return buildSyncDbResult(databaseCode, tableNames, dbTables);
    }

    private List<SimpleTableInfo> getJdbcMetadata(String databaseCode, boolean withColumn, String[] tableNames) {
        DataService sourceInfo = metaDataCache.getDataService(databaseCode);
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(sourceInfo)) {
            JdbcMetadata jdbcMetadata = jdbcMetadata(sourceInfo, conn);
            List<SimpleTableInfo> tables = jdbcMetadata.listTables(withColumn, tableNames);
            appendBaseTables(jdbcMetadata, conn, tables, withColumn, tableNames);
            if (withColumn) for (SimpleTableInfo table : tables) normalizeJdbcColumns(conn, table, sourceInfo.getDBType());
            // 只读元数据查询：显式结束事务，避免连接带未提交事务归还池后被下一个借用者继承。
            conn.commit();
            return tables;
        } catch (SQLException  e) {
            logger.error("连接数据库【{}】出错", sourceInfo.getDatabaseName());
            throw new ObjectException(I18nSupport.getMessage("error.500.db_connect_failed", e.getMessage()), e);
        }
    }

    private JdbcMetadata jdbcMetadata(DataService sourceInfo, Connection connection) throws SQLException {
        JdbcMetadata metadata = new JdbcMetadata();
        metadata.setDBConfig(connection);
        if (sourceInfo.getExtProps() != null && sourceInfo.getExtProps().containsKey(CONTAIN_SCHEMA))
            metadata.setDBSchema(sourceInfo.getExtProps().getString(CONTAIN_SCHEMA));
        else if (Strings.CS.contains(sourceInfo.getDatabaseUrl(), CONTAIN_ORACLE))
            metadata.setDBSchema(sourceInfo.getUsername().toUpperCase(Locale.ROOT));
        return metadata;
    }

    private void normalizeJdbcColumns(Connection connection, SimpleTableInfo table, DBType dbType) throws SQLException {
        for (SimpleTableField column : table.getColumns())
            column.setFieldType(TableStructureState.databaseFieldType(column.getColumnType(), dbType));
        // 自增是 JDBC 事实，不从列名或主键推测；正式元数据也保留通用 identity 类型。
        try (ResultSet rows = connection.getMetaData().getColumns(connection.getCatalog(), table.getSchema(), table.getTableName(), null)) {
            while (rows.next()) {
                SimpleTableField column = table.findFieldByColumn(rows.getString("COLUMN_NAME"));
                if (column != null && "YES".equalsIgnoreCase(rows.getString("IS_AUTOINCREMENT")))
                    column.setFieldType(FieldType.IDENTITY);
            }
        }
    }

    @Override
    public JSONObject verifyRealTable(String databaseCode, String tableName) {
        try {
            return JdbcTableVerification.read(metaDataCache.getDataService(databaseCode), tableName);
        } catch (SQLException e) {
            logger.warn("Physical table verification failed for {}.{}", databaseCode, tableName, e);
            throw new ObjectException(ObjectException.DATABASE_OPERATE_EXCEPTION,
                    I18nSupport.getMessage("error.500.table_verification_failed", tableName), e);
        }
    }

    /**
     * 兼容 JDBC 驱动把普通表报告为 BASE TABLE 的场景。
     *
     * <p>H2 2.3.x 的 {@link DatabaseMetaData#getTables} 会将普通表的 TABLE_TYPE 返回为
     * BASE TABLE。当前公共 JdbcMetadata 只接收 TABLE/VIEW，导致已创建的 H2 表被静默过滤。
     * 这里补回被过滤的 BASE TABLE；等公共依赖完成兼容后仍会通过表名集合自动去重。</p>
     */
    private void appendBaseTables(JdbcMetadata jdbcMetadata, Connection conn,
                                  List<SimpleTableInfo> tables, boolean withColumn,
                                  String[] tableNames) throws SQLException {
        Set<String> requestedTableNames = null;
        if (tableNames != null) {
            requestedTableNames = new HashSet<>(tableNames.length * 2);
            for (String tableName : tableNames) {
                if (StringUtils.isNotBlank(tableName)) {
                    requestedTableNames.add(tableName.toUpperCase(Locale.ROOT));
                }
            }
        }

        Set<String> existingTableNames = new HashSet<>(tables.size() * 2 + 1);
        for (SimpleTableInfo table : tables) {
            if (table != null && StringUtils.isNotBlank(table.getTableName())) {
                existingTableNames.add(table.getTableName().toUpperCase(Locale.ROOT));
            }
        }

        DatabaseMetaData metadata = conn.getMetaData();
        Map<String, String> baseTableComments = new LinkedHashMap<>();
        try (ResultSet rows = metadata.getTables(
                jdbcMetadata.getDBCatalog(), jdbcMetadata.getDBSchema(), null,
                new String[]{"BASE TABLE"})) {
            while (rows.next()) {
                String tableName = rows.getString("TABLE_NAME");
                if (StringUtils.isBlank(tableName)) {
                    continue;
                }
                String normalizedTableName = tableName.toUpperCase(Locale.ROOT);
                if ((requestedTableNames != null && !requestedTableNames.contains(normalizedTableName))
                        || existingTableNames.contains(normalizedTableName)) {
                    continue;
                }
                baseTableComments.put(tableName, rows.getString("REMARKS"));
                existingTableNames.add(normalizedTableName);
            }
        }

        // 关闭表清单游标后再逐表读取列，避免少数 JDBC 驱动的嵌套元数据查询关闭外层游标。
        for (Map.Entry<String, String> baseTable : baseTableComments.entrySet()) {
            String tableName = baseTable.getKey();
            SimpleTableInfo table = withColumn
                    ? jdbcMetadata.getTableMetadata(tableName)
                    : new SimpleTableInfo(tableName);
            if (table == null) {
                continue;
            }
            table.setTableType("T");
            String tableComment = baseTable.getValue();
            table.setTableComment(tableComment);
            if (StringUtils.isBlank(table.getTableLabelName())) {
                table.setTableLabelName(StringUtils.substring(tableComment, 0, 80));
            }
            if (StringUtils.isNotBlank(jdbcMetadata.getDBSchema())) {
                table.setSchema(jdbcMetadata.getDBSchema().toUpperCase(Locale.ROOT));
            }
            tables.add(table);
        }
    }

    private JSONArray buildSyncDbResult(String databaseCode, String[] tableNames,
                                        List<SimpleTableInfo> physicalTables) {
        JSONArray result = new JSONArray();
        Map<String, SimpleTableInfo> physicalTableMap = new LinkedHashMap<>();
        if (physicalTables != null) {
            for (SimpleTableInfo physicalTable : physicalTables) {
                if (physicalTable != null && StringUtils.isNotBlank(physicalTable.getTableName())) {
                    physicalTableMap.put(normalizeTableNameKey(physicalTable.getTableName()), physicalTable);
                }
            }
        }

        Map<String, MetaTable> currentMetaTableMap = new LinkedHashMap<>();
        List<MetaTable> currentMetaTables = metaTableDao.listObjectsByProperties(
            CollectionsOpt.createHashMap("serviceId", databaseCode));
        if (currentMetaTables != null) {
            for (MetaTable metaTable : currentMetaTables) {
                if (metaTable != null && StringUtils.isNotBlank(metaTable.getTableName())) {
                    currentMetaTableMap.put(normalizeTableNameKey(metaTable.getTableName()), metaTable);
                }
            }
        }

        List<String> resultTableNames = new ArrayList<>();
        for (String tableName : tableNames) {
            addSyncResultTableName(resultTableNames, tableName);
        }

        for (String tableName : resultTableNames) {
            String tableKey = normalizeTableNameKey(tableName);
            SimpleTableInfo physicalTable = physicalTableMap.get(tableKey);
            MetaTable metaTable = currentMetaTableMap.get(tableKey);
            TableStruct tableStruct = tableStructDao.getTableByName(databaseCode, tableName);
            if (tableStruct != null) {
                tableStruct = tableStructDao.getObjectById(tableStruct.getTableId());
            }

            JSONObject tableResult = new JSONObject();
            tableResult.put("databaseId", databaseCode);
            tableResult.put("tableName", physicalTable != null ? physicalTable.getTableName() : tableName);
            tableResult.put("metadataTableId", metaTable != null ? metaTable.getTableId() : null);
            tableResult.put("draftTableId", tableStruct != null ? tableStruct.getTableId() : null);
            tableResult.put("syncStatus", buildSyncStatus(physicalTable, metaTable));
            tableResult.put("physical", physicalTable);
            tableResult.put("metadata", buildMetaTablePayload(metaTable));
            tableResult.put("draft", buildTableStructPayload(tableStruct));
            result.add(tableResult);
        }
        return result;
    }

    private void addSyncResultTableName(List<String> tableNames, String tableName) {
        if (StringUtils.isBlank(tableName)) {
            return;
        }
        for (String existsTableName : tableNames) {
            if (Strings.CI.equals(existsTableName, tableName)) {
                return;
            }
        }
        tableNames.add(tableName);
    }

    private String normalizeTableNameKey(String tableName) {
        return tableName.toLowerCase(Locale.ROOT);
    }

    private String buildSyncStatus(SimpleTableInfo physicalTable, MetaTable metaTable) {
        if (physicalTable == null) {
            return "physical_missing";
        }
        return metaTable == null ? "not_found" : "synced";
    }

    private JSONObject buildMetaTablePayload(MetaTable metaTable) {
        if (metaTable == null) {
            return null;
        }
        JSONObject json = new JSONObject();
        json.put("tableId", metaTable.getTableId());
        json.put("serviceId", metaTable.getServiceId());
        json.put("tableName", metaTable.getTableName());
        json.put("tableLabelName", metaTable.getTableLabelName());
        json.put("tableComment", metaTable.getTableComment());
        json.put("tableType", metaTable.getTableType());
        json.put("accessType", metaTable.getAccessType());
        json.put("lastUpdateTime", metaTable.getLastUpdateTime());
        json.put("lastUpdator", metaTable.getLastUpdator());
        json.put("fulltextSearch", metaTable.getFulltextSearch());
        json.put("writeOptLog", metaTable.getWriteOptLog());
        json.put("objectTitle", metaTable.getObjectTitle());
        json.put("tableState", metaTable.getTableState());
        json.put("deleteTagField", metaTable.getDeleteTagField());
        json.put("checkVersionField", metaTable.getCheckVersionField());
        json.put("tableSummary", metaTable.getTableSummary());
        json.put("columns", JSON.toJSON(metaColumnDao.listObjectsByProperties(
            CollectionsOpt.createHashMap("tableId", metaTable.getTableId()))));
        json.put("relations", JSON.toJSON(metaRelationDao.listObjectsByProperties(
            CollectionsOpt.createHashMap("parentTableId", metaTable.getTableId()))));
        return json;
    }

    private JSONObject buildTableStructPayload(TableStruct tableStruct) {
        if (tableStruct == null) {
            return null;
        }
        JSONObject json = new JSONObject();
        json.put("tableId", tableStruct.getTableId());
        json.put("serviceId", tableStruct.getServiceId());
        json.put("tableName", tableStruct.getTableName());
        json.put("tableLabelName", tableStruct.getTableLabelName());
        json.put("tableComment", tableStruct.getTableComment());
        json.put("tableType", tableStruct.getTableType());
        json.put("publishStatus", tableStruct.getPublishStatus());
        json.put("lastUpdateTime", tableStruct.getLastUpdateTime());
        json.put("lastUpdator", tableStruct.getLastUpdator());
        json.put("metadataJson", tableStruct.getMetadataJson());
        if (tableStruct.getMetadataJson() != null) {
            json.put("columns", tableStruct.getMetadataJson().getJSONArray("columns"));
            json.put("indexes", tableStruct.getMetadataJson().getJSONArray("indexes"));
            json.put("viewSql", tableStruct.getMetadataJson().getString("viewSql"));
        }
        return json;
    }

    @Override
    public List<SimpleTableInfo> listRealTablesWithoutColumn(String databaseCode) {
        List<SimpleTableInfo> dbTableInfo = getJdbcMetadata(databaseCode, false, null);
        dbTableInfo.sort(Comparator.comparing(SimpleTableInfo::getTableType));
        List<MetaTable> metaTables = metaTableDao.listObjectsByProperties(CollectionsOpt.createHashMap("serviceId", databaseCode));
        Triple<List<SimpleTableInfo>, List<Pair<MetaTable, SimpleTableInfo>>, List<MetaTable>> triple =
                compareMetaBetweenDbTables(metaTables, dbTableInfo, (o1, o2) ->
                        Strings.CS.compare(o1.getTableName().toUpperCase(), o2.getTableName().toUpperCase()));
        if (triple.getRight() != null && !triple.getRight().isEmpty()) {
            for (MetaTable metaTable : triple.getRight()) {
                SimpleTableInfo simpleTableInfo = new SimpleTableInfo();
                simpleTableInfo.setTableName(metaTable.getTableName());
                simpleTableInfo.setTableType("Z");
                dbTableInfo.add(simpleTableInfo);
            }
        }
        return dbTableInfo;
    }

    @Override
    public SimpleTableInfo getRealTableWithColumns(String databaseCode, String tableName) {
        List<SimpleTableInfo> tables = getJdbcMetadata(databaseCode, true, new String[]{tableName});
        if (tables != null && !tables.isEmpty()) {
            return tables.get(0);
        }
        return null;
    }

    @Override
    public JSONObject getRealTableDetails(String databaseCode, String tableName) {
        DataService resource = metaDataCache.getDataService(databaseCode);
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(resource)) {
            JdbcMetadata metadata = jdbcMetadata(resource, connection);
            String tableType = TableBaselineReader.tableType(connection, metadata.getDBSchema(), tableName);
            if (tableType == null) return null;
            SimpleTableInfo table = metadata.getTableMetadata(tableName);
            table.setTableType(tableType);
            normalizeJdbcColumns(connection, table, resource.getDBType());
            // 只投影数据库字段；SimpleTableField 的 BeanField/JavaType 是运行时反射对象。
            JSONObject result = JSONObject.of("tableName", table.getTableName(), "tableType", table.getTableType(),
                    "tableLabelName", table.getTableLabelName(), "tableComment", table.getTableComment(),
                    "pkName", table.getPkName(), "schema", table.getSchema());
            JSONArray fields = new JSONArray();
            for (SimpleTableField column : table.getColumns()) {
                fields.add(JSONObject.of("columnName", column.getColumnName(), "columnType", column.getColumnType(),
                        "fieldType", column.getFieldType(), "fieldLabelName", column.getFieldLabelName(),
                        "columnComment", column.getColumnComment(), "propertyName", column.getPropertyName(),
                        "maxLength", column.getMaxLength(), "scale", column.getScale(),
                        "mandatory", column.isMandatory(), "primaryKey", column.isPrimaryKey(),
                        "autoIncrement", FieldType.IDENTITY.equals(column.getFieldType()),
                        "defaultValue", column.getDefaultValue(), "lazyFetch", column.isLazyFetch()));
            }
            result.put("columns", fields);
            result.putAll(TableBaselineReader.read(connection, metadata.getDBSchema(), tableName, tableType));
            result.put("databaseType", resource.getDBType().name());
            connection.commit();
            return result;
        } catch (SQLException error) {
            throw new ObjectException(I18nSupport.getMessage("error.metadata.baseline_capture", error.getMessage()), error);
        }
    }

    public static <T, K extends T, V extends T> Triple<List<K>, List<Pair<V, K>>, List<V>>
    compareMetaBetweenDbTables(List<V> metaTables, List<K> simpleTableInfos, Comparator<T> comparator) {
        if (metaTables == null || metaTables.isEmpty()) {
            return new ImmutableTriple<>(
                simpleTableInfos, null, null);
        }
        if (simpleTableInfos == null || simpleTableInfos.isEmpty()) {
            return new ImmutableTriple<>(
                null, null, metaTables);
        }
        List<V> oldList = CollectionsOpt.cloneList(metaTables);
        List<K> newList = CollectionsOpt.cloneList(simpleTableInfos);
        oldList.sort(comparator);
        newList.sort(comparator);
        int i = 0;
        int sl = oldList.size();
        int j = 0;
        int dl = newList.size();
        List<K> insertList = new ArrayList<>();
        List<V> delList = new ArrayList<>();
        List<Pair<V, K>> updateList = new ArrayList<>();
        while (i < sl && j < dl) {
            int n = comparator.compare(oldList.get(i), newList.get(j));
            if (n < 0) {
                delList.add(oldList.get(i));
                i++;
            } else if (n == 0) {
                updateList.add(new ImmutablePair<>(oldList.get(i), newList.get(j)));
                i++;
                j++;
            } else {
                insertList.add(newList.get(j));
                j++;
            }
        }
        while (i < sl) {
            delList.add(oldList.get(i));
            i++;
        }
        while (j < dl) {
            insertList.add(newList.get(j));
            j++;
        }
        return new ImmutableTriple<>(insertList, updateList, delList);
    }

    private void addSyncSingleTable(String databaseCode, String recorder, SimpleTableInfo insertNewTable, String tableId) {
        // 1. 查优先：用业务键 serviceId + tableName 检查元数据是否已存在（修复原防重检查 key 写错的问题）
        MetaTable existingTable = metaTableDao.getMetaTableByName(databaseCode, insertNewTable.getTableName());
        if (existingTable != null) {
            // 已存在：复用 tableId 走更新逻辑，保证重复反向时不产生重复记录、tableId 一致
            logger.info("表 {} 已存在于数据库 {} 中，转为更新", insertNewTable.getTableName(), databaseCode);
            updateSyncData(recorder, CollectionsOpt.createList(new MutablePair<>(existingTable, insertNewTable)));
            return;
        }

        // 2. 新增场景
        MetaTable metaTable = new MetaTable().convertFromDbTable(insertNewTable);
        metaTable.setServiceId(databaseCode);
        if (StringUtils.isBlank(metaTable.getTableLabelName())) {
            metaTable.setTableLabelName(insertNewTable.getTableName());
        }
        metaTable.setLastUpdator(recorder);

        metaTable.setTableId(MetaTable.deterministicTableId(databaseCode, insertNewTable.getTableName()));

        // 4. 列
        List<SimpleTableField> columns = insertNewTable.getColumns();
        int colOrder = 0;
        for (SimpleTableField tableField : columns) {
            MetaColumn metaColumn = addSyncSingleTableColumn(recorder, metaTable, tableField, ++colOrder);
            metaTable.addColumn(metaColumn);
        }
        metaTable.makeTableSummary();
        metaTable.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        metaTableDao.saveNewObject(metaTable);

    }

    private void addSyncData(String databaseCode, String recorder, List<SimpleTableInfo> insertNewTables) {
        for (SimpleTableInfo table : insertNewTables) {
            addSyncSingleTable(databaseCode, recorder, table, null);
        }
    }

    private MetaColumn addSyncSingleTableColumn(String recorder, MetaTable oldTable, SimpleTableField tableField, int colOrder) {
        MetaColumn metaColumn = new MetaColumn().convertFromTableField(tableField);
        metaColumn.setTableId(oldTable.getTableId());
        metaColumn.setLastUpdator(recorder);
        metaColumn.setColumnOrder(colOrder);

        if (StringUtils.isBlank(metaColumn.getFieldLabelName())) {
            metaColumn.setFieldLabelName(metaColumn.getColumnName());
        }
        // 添加 自动填充插件
        /*if(syncDBPretreatment!=null){
            syncDBPretreatment.pretreatmentColumn(metaColumn);
        }*/
        metaColumn.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        metaColumnDao.saveNewObject(metaColumn);
        return metaColumn;
    }

    /**
     * 物理表已被外部删除：保留元数据与草稿内容，将元数据标记为待重建（table_state=W），
     * 草稿发布状态置为新建（N）；再次发布时按新建表生成 DDL 即可重建物理表。
     */
    private void markPendingRebuild(List<MetaTable> missingTables, String recorder) {
        for (MetaTable table : missingTables) {
            table.setTableState("W");
            table.setLastUpdator(recorder);
            metaTableDao.updateObject(new String[]{"tableState", "lastUpdator"}, table);
            TableStruct draft = tableStructDao.getTableByName(table.getServiceId(), table.getTableName());
            if (draft != null) tableStructDao.updatePublishStatus(draft.getTableId(), "N");
        }
    }

    private void updateSyncData(String recorder,  List<Pair<MetaTable, SimpleTableInfo>> updateTables) {
        for (Pair<MetaTable, SimpleTableInfo> pair : updateTables) {
            MetaTable oldTable = pair.getLeft();
            oldTable.setLastUpdator(recorder);
            SimpleTableInfo newTable = pair.getRight();
            MetaTable metaTable = oldTable.convertFromDbTable(newTable);
            oldTable = metaTableDao.fetchObjectReferences(oldTable);
            List<MetaColumn> oldColumns = oldTable.getColumns();
            List<SimpleTableField> newColumns = newTable.getColumns();
            DBType dbType = metaDataCache.getDataService(oldTable.getServiceId()).getDBType();
            Comparator<TableField> columnComparator = (o1, o2) ->
                    Strings.CS.compare(o1.getColumnName().toUpperCase(), o2.getColumnName().toUpperCase());
            Triple<List<SimpleTableField>, List<Pair<MetaColumn, SimpleTableField>>, List<MetaColumn>> columnCompared =
                    compareMetaBetweenDbTables(oldColumns, newColumns, columnComparator);
            metaTable.setColumns(new ArrayList<>( newColumns.size()+1));
            int colOrder = 0;
            if (columnCompared.getLeft() != null && !columnCompared.getLeft().isEmpty()) {
                //添加 自动填充插件
                for (SimpleTableField tableField : columnCompared.getLeft()) {
                    metaTable.addColumn(addSyncSingleTableColumn(recorder, oldTable, tableField, ++colOrder));
                }
            }
            if (columnCompared.getRight() != null && !columnCompared.getRight().isEmpty()) {
                for (MetaColumn metaColumn : columnCompared.getRight()) {
                    metaColumnDao.deleteObject(metaColumn);
                }
            }
            if (columnCompared.getMiddle() != null && !columnCompared.getMiddle().isEmpty()) {
                //添加 自动填充插件
                for (Pair<MetaColumn, SimpleTableField> columnPair : columnCompared.getMiddle()) {
                    MetaColumn oldColumn = columnPair.getLeft();
                    oldColumn.setLastUpdator(recorder);
                    oldColumn.setColumnOrder(++colOrder);
                    SimpleTableField newColumn = columnPair.getRight();
                    String logicalType = oldColumn.getFieldType();
                    boolean samePhysicalType = TableStructureState.sameDatabaseType(oldColumn, newColumn, dbType);
                    oldColumn.convertFromTableField(newColumn);
                    if (samePhysicalType) oldColumn.setFieldType(logicalType);
                    metaColumnDao.updateObject(oldColumn);
                    metaTable.addColumn(oldColumn);
                }
            }
            metaTable.makeTableSummary();
            metaTableDao.updateObject(metaTable);
    
        }
    }

    @Override
    public void updateMetaTable(MetaTable metaTable) {
        metaTableDao.updateObject(metaTable);
        metaDataCache.evictTableInfo(metaTable.getTableId());
        tableBatchManager.refreshDraftStatus(metaTable.getTableId());
    }

    @Override
    public MetaTable getMetaTable(String tableId) {
        return metaTableDao.getObjectById(tableId);
    }

    @Override
    public MetaTable getMetaTable(String databaseCode, String tableName) {
        return metaTableDao.getMetaTableByName(databaseCode, tableName);
    }

    @Override
    public MetaTable getMetaTableWithReferences(String tableId) {
       return metaTableDao.getObjectWithReferences(tableId);
    }

    @Override
    public MetaTable getMetaTableWithReferences(String databaseCode, String tableName) {
        MetaTable metaTable = metaTableDao.getMetaTableByName(databaseCode, tableName);
        metaTableDao.fetchObjectReferences(metaTable);
        return metaTable;
    }

    @Override
    public MetaRelation getMetaRelationById(String relationId) {
        return metaRelationDao.getObjectById(relationId);
    }

    @Override
    public List<MetaRelation> listMetaRelation(String tableId) {
        return metaRelationDao.listObjectsByProperties(
            CollectionsOpt.createHashMap("parentTableId", tableId));
    }

    @Override
    public MetaRelation getMetaRelationByName(String tableId, String relationName) {
        return metaRelationDao.getObjectByProperties(
            CollectionsOpt.createHashMap("parentTableId", tableId,
                "relationName", relationName)
        );
    }

    @Override
    public List<MetaColumn> listMetaColumns(String tableId) {
        return metaColumnDao.listObjectsByProperties(
            CollectionsOpt.createHashMap("tableId", tableId));
    }

    @Override
    public List<MetaRelation> listMetaRelation(Map<String, Object> condition, PageDesc pageDesc) {
        return metaRelationDao.listObjectsByProperties(
            condition, pageDesc);
    }

    @Override
    public List<MetaRelation> listMetaRelation(String tableId, PageDesc pageDesc) {
        return metaRelationDao.listObjectsByProperties(
            CollectionsOpt.createHashMap("parentTableId", tableId), pageDesc);
    }

    @Override
    public List<MetaColumn> listMetaColumns(Map<String, Object> condition, PageDesc pageDesc) {
        return metaColumnDao.listObjectsByProperties(
            condition, pageDesc);
    }

    @Override
    public void createRelation(MetaRelation relation) {
        assertRelationTables(relation);
        // Serialize publication on the parent row so repeated documents cannot create duplicates.
        metaTableDao.listObjectsBySql("select * from F_META_TABLE where TABLE_ID = ? for update",
                new Object[]{relation.getParentTableId()});
        MetaRelation existing = metaRelationDao.getRelationByName(relation.getParentTableId(),
                relation.getChildTableId(), relation.getRelationName());
        if (existing == null) {
            metaRelationDao.saveNewObject(relation);
        } else {
            relation.setRelationId(existing.getRelationId());
            metaRelationDao.updateObject(relation);
        }
        metaDataCache.evictTableInfo(relation.getParentTableId());
    }

    @Override
    public void updateRelation(MetaRelation relation) {
        assertRelationTables(relation);
        MetaRelation existing = metaRelationDao.getRelationByName(relation.getParentTableId(),
                relation.getChildTableId(), relation.getRelationName());
        if (existing != null && !StringUtils.equals(existing.getRelationId(), relation.getRelationId())) {
            throw invalid("invalid_patch", "relationName");
        }
        metaRelationDao.updateObject(relation);
        metaDataCache.evictTableInfo(relation.getParentTableId());
    }

    private void assertRelationTables(MetaRelation relation) {
        MetaTable parent = metaTableDao.getObjectById(relation.getParentTableId());
        MetaTable child = metaTableDao.getObjectById(relation.getChildTableId());
        if (parent == null || child == null) throw invalid("target_missing");
        if (!StringUtils.equals(parent.getServiceId(), child.getServiceId()))
            throw invalid("relation_cross_database");
    }

    @Override
    public void deleteRelation(String relationId) {
        MetaRelation relation = metaRelationDao.getObjectById(relationId);
        metaRelationDao.deleteObjectById(relationId);
        if(relation != null){
            metaDataCache.evictTableInfo(relation.getParentTableId());
        }
    }

    @Override
    public MetaColumn getMetaColumn(String tableId, String columnName) {
        return metaColumnDao.getObjectById(new MetaColumn(tableId, columnName));
    }

    @Override
    public void updateMetaColumn(MetaColumn metaColumn) {
        updateMetaColumn(metaColumn, false);
    }

    @Override
    public void updateMetaColumnWithNullField(MetaColumn metaColumn) {
        updateMetaColumn(metaColumn, true);
    }

    private void updateMetaColumn(MetaColumn metaColumn, boolean complete) {
        normalizeMetaColumnBehavior(metaColumn);
        MetaColumn persisted = validateMetaColumnBehavior(metaColumn, complete);
        if (complete) metaColumnDao.updateObjectWithNullField(metaColumn);
        else metaColumnDao.updateObject(metaColumn);
        copyChangedColumnBusinessProperties(persisted, metaColumn, complete);
        metaDataCache.evictTableInfo(metaColumn.getTableId());
        tableBatchManager.refreshDraftStatus(metaColumn.getTableId());
    }

    /** Keep submitted business changes in the shared draft so later publication cannot undo them. */
    private void copyChangedColumnBusinessProperties(MetaColumn before, MetaColumn after, boolean complete) {
        JSONObject changes = new JSONObject();
        BeanWrapperImpl oldValues = new BeanWrapperImpl(before);
        BeanWrapperImpl newValues = new BeanWrapperImpl(after);
        for (String property : COLUMN_PROPS) {
            // Mandatory is a physical structure property; leave the saved draft's structure intact.
            if ("mandatory".equals(property)) continue;
            Object value = newValues.getPropertyValue(property);
            if ((complete || value != null) && !Objects.equals(oldValues.getPropertyValue(property), value))
                changes.put(property, value);
        }
        if (changes.isEmpty()) return;
        MetaTable table = metaDataCache.getTableInfo(after.getTableId());
        TableStruct existing = tableStructDao.getTableByName(table.getServiceId(), table.getTableName());
        if (existing == null) return;
        TableStruct draft = tableStructDao.lockById(existing.getTableId());
        JSONArray columns = draft.getMetadataJson() == null ? null : draft.getMetadataJson().getJSONArray("columns");
        if (columns == null) return;
        for (Object value : columns) {
            if (value instanceof JSONObject column && TableStructureState.key(column.getString("columnName"))
                    .equals(TableStructureState.key(after.getColumnName()))) {
                column.putAll(changes);
                tableStructDao.updateObject(new String[]{"metadataJson"}, draft);
                return;
            }
        }
    }

    /** 按明确元数据 ID 批量修补表或同名汇总字段的白名单属性；列修补复用单列校验与落库路径。 */
    @Override
    public JSONArray patchMetadata(JSONObject form, String user, boolean columnPatch) {
        List<MetaTable> tables = new ArrayList<>();
        for (String id : ids(form)) {
            MetaTable table = metaTableDao.getObjectById(id);
            if (table == null) throw invalid("target_missing");
            tables.add(table);
        }
        for (MetaTable table : tables) applicationResourcesManager.assertDataServicePower(table.getServiceId(), user);
        JSONObject patch = form.getJSONObject("props");
        if (patch == null || patch.isEmpty()) throw invalid("invalid_patch", "props");
        String columnName = columnPatch ? patch.getString("columnName") : null;
        if (columnPatch && (columnName == null || columnName.isBlank())) throw invalid("invalid_patch", "columnName");
        Set<String> allowed = columnPatch ? COLUMN_PROPS : TABLE_PROPS;
        for (String key : patch.keySet()) if (!(columnPatch && "columnName".equals(key)) && !allowed.contains(key)) throw invalid("invalid_patch", key);
        JSONArray result = new JSONArray();
        for (MetaTable original : tables) {
            metaTableDao.listObjectsBySql("select * from F_META_TABLE where TABLE_ID = ? for update", new Object[]{original.getTableId()});
            MetaTable table = metaTableDao.getObjectWithReferences(original.getTableId());
            JSONObject item = identity(table.getServiceId(), table.getTableId(), table.getTableName());
            if (columnPatch) {
                MetaColumn column = table.getColumns().stream().filter(c -> TableStructureState.key(c.getColumnName()).equals(TableStructureState.key(columnName))).findFirst().orElse(null);
                if (column == null) { skip(item, "column_missing"); result.add(item); continue; }
                applyPatch(column, patch, COLUMN_PROPS);
                // Full current record, not a default-initialized partial PO; validation runs before persistence.
                updateMetaColumnWithNullField(column);
            } else {
                applyPatch(table, patch, TABLE_PROPS);
                metaTableDao.updateObject(patch.keySet().toArray(String[]::new), table);
                metaDataCache.evictTableInfo(table.getTableId());
                TableStruct draft = tableStructDao.getTableByName(table.getServiceId(), table.getTableName());
                if (draft != null) {
                    draft = tableStructDao.lockById(draft.getTableId());
                    JSONObject definition = draft.getMetadataJson() == null ? new JSONObject() : draft.getMetadataJson();
                    JSONObject orm = definition.getJSONObject("orm");
                    if (orm == null) orm = new JSONObject();
                    BeanWrapperImpl bean = new BeanWrapperImpl(table);
                    for (String property : patch.keySet()) orm.put(property, bean.getPropertyValue(property));
                    definition.put("orm", orm);
                    draft.setMetadataJson(definition);
                    if (patch.containsKey("tableLabelName")) draft.setTableLabelName(table.getTableLabelName());
                    if (patch.containsKey("tableComment")) draft.setTableComment(table.getTableComment());
                    tableStructDao.updateObject(new String[]{"metadataJson", "tableLabelName", "tableComment"}, draft);
                    tableStructDao.updatePublishStatus(draft.getTableId(), tableBatchManager.status(draft));
                }
            }
            item.put("status", "updated"); result.add(item);
        }
        return result;
    }

    private List<String> ids(JSONObject form) {
        JSONArray values = form.getJSONArray("tableIds");
        if (values == null || values.isEmpty() || values.size() > 100) throw invalid("targets_required");
        LinkedHashSet<String> ids = new LinkedHashSet<>();
        for (Object value : values) {
            if (!(value instanceof String id) || id.isBlank()) throw invalid("targets_required");
            ids.add(id);
        }
        return ids.stream().sorted().toList();
    }

    static void applyPatch(Object target, JSONObject patch, Set<String> allowed) {
        BeanWrapperImpl bean = new BeanWrapperImpl(target);
        for (String property : patch.keySet()) {
            if (!allowed.contains(property)) continue;
            Object value = patch.get(property);
            if (value instanceof String text && text.isBlank()) value = null;
            if (value != null && ("fulltextSearch".equals(property) || "writeOptLog".equals(property))) {
                Boolean flag = BooleanBaseOpt.castObjectToBoolean(value, null);
                if (flag == null) throw invalid("invalid_patch", property);
                value = flag ? "T" : "F";
            }
            if (value != null && ("mandatory".equals(property) || "lazyFetch".equals(property))) {
                value = BooleanBaseOpt.castObjectToBoolean(value, null);
                if (value == null) throw invalid("invalid_patch", property);
            }
            try { bean.setPropertyValue(property, value); }
            catch (RuntimeException e) { throw invalid("invalid_patch", property); }
        }
    }

    private static JSONObject identity(String resourceId, String tableId, String name) {
        return JSONObject.of("resourceId", resourceId, "tableId", tableId, "tableName", name);
    }
    private static void skip(JSONObject item, String reason) {
        item.put("status", "skipped"); item.put("reason", reason); item.put("message", I18nSupport.getMessage("error.metadata." + reason));
    }
    private static ObjectException invalid(String reason, Object... args) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata." + reason, args));
    }

    private void normalizeMetaColumnBehavior(MetaColumn metaColumn) {
        if (metaColumn == null) {
            return;
        }
        metaColumn.setAutoCreateRule(normalizeUpperCode(metaColumn.getAutoCreateRule()));
        metaColumn.setAutoCreateCondition(normalizeUpperCode(metaColumn.getAutoCreateCondition()));
        metaColumn.setReferenceType(normalizeUpperCode(metaColumn.getReferenceType()));
        if ("N".equals(metaColumn.getAutoCreateRule())) {
            metaColumn.setAutoCreateParam(null);
        }
        if ("0".equals(metaColumn.getReferenceType())) {
            metaColumn.setReferenceData(null);
        }
    }

    private MetaColumn validateMetaColumnBehavior(MetaColumn submitted, boolean complete) {
        if (submitted == null || StringUtils.isAnyBlank(
                submitted.getTableId(), submitted.getColumnName())) {
            throw validationError("字段元数据标识不能为空");
        }
        MetaColumn persisted = metaColumnDao.getObjectById(
                new MetaColumn(submitted.getTableId(), submitted.getColumnName()));
        if (persisted == null) {
            throw validationError("字段元数据不存在");
        }
        MetaTable table = metaDataCache.getTableInfo(submitted.getTableId());
        if (table == null) {
            throw validationError("表元数据不存在");
        }
        if (table.getColumns() == null) {
            metaTableDao.fetchObjectReferences(table);
        }
        DataService dataService = metaDataCache.getDataService(table.getServiceId());
        if (dataService == null) {
            throw validationError("字段所属数据源不存在");
        }

        String autoCreateRule = complete ? submitted.getAutoCreateRule() : firstNonNull(
                submitted.getAutoCreateRule(), persisted.getAutoCreateRule());
        String autoCreateCondition = complete ? submitted.getAutoCreateCondition() : firstNonNull(
                submitted.getAutoCreateCondition(), persisted.getAutoCreateCondition());
        String autoCreateParam = complete ? submitted.getAutoCreateParam() : firstNonNull(
                submitted.getAutoCreateParam(), persisted.getAutoCreateParam());
        String referenceType = complete ? submitted.getReferenceType() : firstNonNull(
                submitted.getReferenceType(), persisted.getReferenceType());
        String referenceData = complete ? submitted.getReferenceData() : firstNonNull(
                submitted.getReferenceData(), persisted.getReferenceData());

        validateAutoCreateBehavior(submitted, persisted, table, dataService,
                autoCreateRule, autoCreateCondition, autoCreateParam);
        validateReferenceBehavior(table, dataService,
                StringUtils.defaultIfBlank(submitted.getPropertyName(), persisted.getPropertyName()),
                referenceType, referenceData);
        return persisted;
    }

    private void validateAutoCreateBehavior(MetaColumn submitted, MetaColumn persisted,
                                            MetaTable table, DataService dataService,
                                            String autoCreateRule, String autoCreateCondition,
                                            String autoCreateParam) {
        String rule = StringUtils.defaultIfBlank(autoCreateRule, "N").toUpperCase(Locale.ROOT);
        if (!Strings.CS.equalsAny(rule, "N", "C", "F", "U", "S", "A", "O", "W")) {
            throw validationError("生成规则仅支持 N、C、F、U、S、A、O、W");
        }
        if (StringUtils.isNotBlank(autoCreateCondition)
                && !Strings.CS.equalsAny(autoCreateCondition.toUpperCase(Locale.ROOT), "N", "A")) {
            throw validationError("生成条件仅支持 N（缺失时生成）或 A（总是生成）");
        }
        if (Strings.CS.equalsAny(rule, "C", "F", "S") && StringUtils.isBlank(autoCreateParam)) {
            throw validationError(switch (rule) {
                case "C" -> "常量生成规则必须填写生成参数";
                case "F" -> "表达式生成规则必须填写生成参数";
                default -> "序列生成规则必须填写序列名称";
            });
        }

        // 生成规则属于已同步物理字段的运行行为，字段类型和主键属性不能由本次
        // 行为配置请求覆盖后再参与校验，否则调用方可伪造结构属性绕过限制。
        String fieldType = persisted.getFieldType();
        if ("U".equals(rule)) {
            if (!Strings.CI.equalsAny(fieldType, FieldType.STRING, FieldType.TEXT)) {
                throw validationError("UUID 生成规则只能用于字符字段");
            }
            int columnLength = persisted.getColumnLength();
            if (FieldType.STRING.equalsIgnoreCase(fieldType) && columnLength < 32) {
                throw validationError("UUID 生成字段长度不能小于 32");
            }
        }

        boolean primaryKey = persisted.isPrimaryKey();
        if ("A".equals(rule)) {
            if (!primaryKey) {
                throw validationError("数据库自增规则只能用于主键字段");
            }
            if (!isPhysicalAutoIncrementColumn(dataService, table, persisted.getColumnName())) {
                throw validationError("数据库自增规则只能用于真实物理自增主键");
            }
        }

        if ("O".equals(rule)) {
            int primaryKeyCount = 0;
            if (table.getColumns() != null) {
                for (MetaColumn column : table.getColumns()) {
                    if (Strings.CI.equals(column.getColumnName(), persisted.getColumnName())) {
                        if (primaryKey) {
                            primaryKeyCount++;
                        }
                    } else if (column.isPrimaryKey()) {
                        primaryKeyCount++;
                    }
                }
            }
            if (!primaryKey || primaryKeyCount < 2) {
                throw validationError("子表顺序生成规则必须用于复合主键字段");
            }
        }
    }

    private void validateReferenceBehavior(MetaTable table, DataService dataService,
                                           String propertyName, String referenceType,
                                           String referenceData) {
        String type = StringUtils.defaultIfBlank(referenceType, "0").toUpperCase(Locale.ROOT);
        if (!Strings.CS.equalsAny(type, "0", "1", "2", "3", "4", "Y", "M")) {
            throw validationError("引用类型仅支持 0、1、2、3、4、Y、M");
        }
        if ("0".equals(type) || Strings.CS.equalsAny(type, "Y", "M")) {
            return;
        }
        if (StringUtils.isBlank(referenceData)) {
            throw validationError("引用数据不能为空");
        }
        if (referenceData.length() > 256) {
            throw validationError("引用数据长度不能超过 256 个字符");
        }

        if ("1".equals(type)) {
            if (referenceData.trim().startsWith("{")) {
                Map<String, String> mappings = parseReferenceMappings(referenceData);
                for (Map.Entry<String, String> mapping : mappings.entrySet()) {
                    assertDerivedFieldNotPhysical(table, mapping.getKey());
                    assertDictionaryAccessible(dataService.getTopUnit(), mapping.getValue());
                }
            } else {
                assertDictionaryAccessible(dataService.getTopUnit(), referenceData.trim());
                assertDerivedFieldNotPhysical(table, propertyName + "Desc");
            }
            return;
        }
        if ("2".equals(type)) {
            parseJsonObject(referenceData, "JSON 引用数据必须是对象");
            assertDerivedFieldNotPhysical(table, propertyName + "Desc");
            return;
        }
        if ("3".equals(type)) {
            assertDerivedFieldNotPhysical(table, propertyName + "Desc");
            return;
        }
        if (!referenceData.trim().startsWith("{")) {
            assertDictionaryAccessible(dataService.getTopUnit(), referenceData.trim());
            assertDerivedFieldNotPhysical(table, propertyName + "Desc");
            return;
        }
        Map<String, String> mappings = parseReferenceMappings(referenceData);
        for (Map.Entry<String, String> mapping : mappings.entrySet()) {
            assertDerivedFieldNotPhysical(table, mapping.getKey());
            assertDictionaryAccessible(dataService.getTopUnit(), mapping.getValue());
        }
    }

    private Map<String, String> parseReferenceMappings(String referenceData) {
        JSONObject json = parseJsonObject(referenceData, "引用数据必须是字典字段到字典代码的 JSON 对象");
        if (json.isEmpty()) {
            throw validationError("引用数据映射不能为空");
        }
        Map<String, String> mappings = new LinkedHashMap<>();
        for (Map.Entry<String, Object> entry : json.entrySet()) {
            String catalogCode = entry.getValue() == null ? null : entry.getValue().toString();
            if (StringUtils.isAnyBlank(entry.getKey(), catalogCode)) {
                throw validationError("引用数据映射的字段名和字典代码不能为空");
            }
            if (!entry.getKey().matches("[A-Za-z_$][A-Za-z0-9_$]*")) {
                throw validationError("引用数据映射字段名不是合法属性名：" + entry.getKey());
            }
            mappings.put(entry.getKey(), catalogCode.trim());
        }
        return mappings;
    }

    private JSONObject parseJsonObject(String jsonText, String errorMessage) {
        try {
            Object parsed = JSON.parse(jsonText);
            if (parsed instanceof JSONObject jsonObject) {
                return jsonObject;
            }
        } catch (RuntimeException ignored) {
            // 统一转换为字段校验错误，避免把解析器实现异常暴露给调用方。
        }
        throw validationError(errorMessage);
    }

    private void assertDictionaryAccessible(String topUnit, String catalogCode) {
        if (StringUtils.isBlank(catalogCode)) {
            throw validationError("数据字典代码不能为空");
        }
        if (Strings.CS.equalsAny(catalogCode,
                CodeRepositoryUtil.USER_CODE_TAG, CodeRepositoryUtil.UNIT_CODE_TAG)) {
            return;
        }
        DataCatalog catalog = dictionaryManager.getDataCatalog(catalogCode);
        if (catalog == null) {
            catalog = dictionaryManager.getDataCatalog(mapTenantCatalogCode(topUnit, catalogCode));
        }
        if (catalog == null || !Strings.CS.equalsAny(catalog.getTopUnit(),
                topUnit, ConstValueRepo.SYSTEM_TENANT_TOP_UNIT)) {
            throw validationError("数据字典不存在或不属于字段数据源租户：" + catalogCode);
        }
    }

    private static String mapTenantCatalogCode(String topUnit, String catalogCode) {
        if (ConstValueRepo.DATA_CATALOG_UNIT_TYPE.equals(catalogCode)) {
            return topUnit + ConstValueRepo.DATA_CATALOG_UNIT_TYPE_SUFFIX;
        }
        if (ConstValueRepo.DATA_CATALOG_RANK.equals(catalogCode)) {
            return topUnit + ConstValueRepo.DATA_CATALOG_RANK_SUFFIX;
        }
        if (ConstValueRepo.DATA_CATALOG_STATION.equals(catalogCode)) {
            return topUnit + ConstValueRepo.DATA_CATALOG_STATION_SUFFIX;
        }
        if (ConstValueRepo.DATA_CATALOG_POSTRANK.equals(catalogCode)) {
            return topUnit + ConstValueRepo.DATA_CATALOG_POSTRANK_SUFFIX;
        }
        if (ConstValueRepo.DATA_CATALOG_REL_TYPE.equals(catalogCode)) {
            return topUnit + ConstValueRepo.DATA_CATALOG_REL_TYPE_SUFFIX;
        }
        return catalogCode;
    }

    private void assertDerivedFieldNotPhysical(MetaTable table, String derivedFieldName) {
        if (table.getColumns() == null) {
            return;
        }
        for (MetaColumn column : table.getColumns()) {
            if (Strings.CI.equalsAny(derivedFieldName,
                    column.getPropertyName(), column.getColumnName())) {
                throw validationError("派生展示字段与物理字段冲突：" + derivedFieldName);
            }
        }
    }

    private boolean isPhysicalAutoIncrementColumn(DataService dataService, MetaTable table,
                                                  String columnName) {
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(dataService)) {
            JdbcMetadata jdbcMetadata = new JdbcMetadata();
            jdbcMetadata.setDBConfig(connection);
            if (dataService.getExtProps() != null
                    && dataService.getExtProps().containsKey(CONTAIN_SCHEMA)) {
                jdbcMetadata.setDBSchema(dataService.getExtProps().getString(CONTAIN_SCHEMA));
            } else if (Strings.CI.contains(dataService.getDatabaseUrl(), CONTAIN_ORACLE)) {
                jdbcMetadata.setDBSchema(dataService.getUsername().toUpperCase(Locale.ROOT));
            }
            DatabaseMetaData metadata = connection.getMetaData();
            boolean autoIncrement = inspectAutoIncrementColumn(metadata,
                    jdbcMetadata.getDBCatalog(), jdbcMetadata.getDBSchema(),
                    table.getTableName(), columnName);
            connection.commit();
            return autoIncrement;
        } catch (SQLException e) {
            logger.error("校验物理自增字段失败：{}.{}", table.getTableName(), columnName, e);
            throw new ObjectException(ObjectException.DATABASE_OPERATE_EXCEPTION,
                    I18nSupport.getMessage("error.500.auto_increment_check_failed"), e);
        }
    }

    private boolean inspectAutoIncrementColumn(DatabaseMetaData metadata, String catalog,
                                               String schema, String tableName,
                                               String columnName) throws SQLException {
        List<String> tablePatterns = new ArrayList<>();
        tablePatterns.add(tableName);
        if (!tableName.toUpperCase(Locale.ROOT).equals(tableName)) {
            tablePatterns.add(tableName.toUpperCase(Locale.ROOT));
        }
        if (!tableName.toLowerCase(Locale.ROOT).equals(tableName)) {
            tablePatterns.add(tableName.toLowerCase(Locale.ROOT));
        }
        for (String tablePattern : tablePatterns) {
            try (ResultSet columns = metadata.getColumns(catalog, schema, tablePattern, null)) {
                while (columns.next()) {
                    if (!Strings.CI.equals(columnName, columns.getString("COLUMN_NAME"))) {
                        continue;
                    }
                    String isAutoIncrement = getMetadataString(columns, "IS_AUTOINCREMENT");
                    String columnDefault = getMetadataString(columns, "COLUMN_DEF");
                    String typeName = getMetadataString(columns, "TYPE_NAME");
                    return "YES".equalsIgnoreCase(isAutoIncrement)
                            || containsAutoIncrementMarker(columnDefault)
                            || containsAutoIncrementMarker(typeName);
                }
            }
        }
        return false;
    }

    private static String getMetadataString(ResultSet resultSet, String columnLabel) {
        try {
            return resultSet.getString(columnLabel);
        } catch (SQLException ignored) {
            return null;
        }
    }

    private static boolean containsAutoIncrementMarker(String value) {
        if (value == null) {
            return false;
        }
        String normalized = value.toLowerCase(Locale.ROOT);
        return normalized.contains("auto_increment")
                || normalized.contains("nextval(")
                || normalized.equals("serial")
                || normalized.equals("bigserial")
                || normalized.equals("smallserial");
    }

    private static String normalizeUpperCode(String value) {
        String normalized = StringUtils.trimToNull(value);
        return normalized == null ? null : normalized.toUpperCase(Locale.ROOT);
    }

    private static String firstNonNull(String first, String second) {
        return first == null ? second : first;
    }

    private static ObjectException validationError(String message) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, message);
    }

    @Override
    public MetaTableCascade getMetaTableCascade(String tableId, String token) {
        MetaTableCascade tableCascade = new MetaTableCascade();

        MetaTable metaTable = metaTableDao.getObjectById(tableId);
        tableCascade.setTableInfo(metaTable);
        String tableToken = StringUtils.isBlank(token) ? "T" : token;

        DataService dbInfo = dataServiceDao.getDataServiceById(metaTable.getServiceId());
        DBType dbType = DBType.mapDBType(dbInfo.getDatabaseUrl());
        tableCascade.setDatabaseType(dbType.toString());
        tableCascade.setTableAlias(tableToken);
        metaTableDao.fetchObjectReferences(metaTable);
        int n = 0;
        for (MetaRelation relation : metaTable.getRelations()) {
            String childTableId = relation.getChildTableId();
            MetaTable childTable = metaTableDao.getObjectById(childTableId);
            tableCascade.addRelationTable(childTable, relation, tableToken + "_" + n);
            n++;
        }
        tableCascade.setTableFields(metaTable.getColumns());

        return tableCascade;
    }

    @Override
    public List<MetaTable> searchMateTable(JSONObject filter){
        // filterType: database opt select
        // databaseId
        // optId
        // tableIds []
        String filterType = filter.getString("filterType");
        if("database".equals(filterType)){
            String databaseCode = filter.getString("databaseId");
            return metaTableDao.listObjectsByProperties(CollectionsOpt.createHashMap("serviceId", databaseCode));
        }

        if("select".equals(filterType)){
            List<String> tableIds = filter.getList("tableIds", String.class);
            return metaTableDao.listObjectsByFilter("where TABLE_ID in (:tableIds)",
                CollectionsOpt.createHashMap("tableIds", tableIds));
        }
        return null;
    }

    @Override
    public List<MetaTable> listMetaTableByNameWithColumns(String tableName) {
        List<MetaTable> metaTables = metaTableDao.listMetaTableByNameIgnoreCase(tableName);
        if (metaTables == null || metaTables.isEmpty()) {
            return List.of();
        }
        for (MetaTable metaTable : metaTables) {
            metaTableDao.fetchObjectReference(metaTable, "columns");
        }
        return metaTables;
    }
}
