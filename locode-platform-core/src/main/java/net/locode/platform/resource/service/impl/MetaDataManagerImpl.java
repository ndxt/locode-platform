package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.metadata.JdbcMetadata;
import com.centit.support.database.metadata.SimpleTableField;
import com.centit.support.database.metadata.SimpleTableInfo;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.dao.*;
import net.locode.platform.resource.po.*;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaDataManager;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.vo.MetaTableCascade;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.commons.lang3.tuple.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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


    public MetaDataManagerImpl(){
    }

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
            metaTables = metaTableDao.listMetaTableByNames(databaseCode, tableNames);
        } else {
            dbTables = getJdbcMetadata(databaseCode, true, null);
            metaTables = metaTableDao.listObjectsByProperties(Map.of("serviceId", databaseCode));
        }

        Triple<List<SimpleTableInfo>, List<Pair<MetaTable, SimpleTableInfo>>, List<MetaTable>> triple =
            compareMetaBetweenDbTables(metaTables, dbTables,  (o1, o2) ->
                    Strings.CS.compare(o1.getTableName().toUpperCase(), o2.getTableName().toUpperCase()));
        if (triple.getLeft() != null && !triple.getLeft().isEmpty()) {
            addSyncData(databaseCode, recorder, triple.getLeft());
        }
        if (triple.getRight() != null && !triple.getRight().isEmpty()) {
            deleteSyncData(triple.getRight());
        }
        if (triple.getMiddle() != null && !triple.getMiddle().isEmpty()) {
            updateSyncData(recorder, triple.getMiddle());
        }
        // 批量反向工程同步涉及多表增删改，整体 evict 最稳妥（sync 是低频管理操作）
        metaDataCache.evictAll();
        if (tableNames == null) {
            return new JSONArray();
        }
        return buildSyncDbResult(databaseCode, tableNames, dbTables);
    }

    @Override
    public void syncSingleTable(String databaseCode, String recorder, String tableName, String tableId){
        List<SimpleTableInfo> dbTables = getJdbcMetadata(databaseCode, true, new String[] {tableName});
        List<MetaTable> metaTables = metaTableDao.listObjectsByProperties(CollectionsOpt.createHashMap(
            "serviceId", databaseCode, "tableName_eq", tableName));
        if (dbTables != null && !dbTables.isEmpty()) {
            if(metaTables != null && !metaTables.isEmpty()){
                updateSyncData(recorder, CollectionsOpt.createList(new MutablePair<>(metaTables.get(0), dbTables.get(0))));
            } else {
                addSyncSingleTable(databaseCode, recorder, dbTables.get(0), tableId);
            }
        } else {
            if(metaTables != null && !metaTables.isEmpty()){
                deleteSyncData(metaTables);
            }
        }
        // 同步后失效该表元数据缓存，使变更即时生效
        if(StringUtils.isNotBlank(tableId)) {
            metaDataCache.evictTableInfo(tableId);
        }
    }

    private List<SimpleTableInfo> getJdbcMetadata(String databaseCode, boolean withColumn, String[] tableNames) {
        DataService sourceInfo = dataServiceDao.getDataServiceById(databaseCode);
        JdbcMetadata jdbcMetadata = new JdbcMetadata();
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(sourceInfo)) {
            jdbcMetadata.setDBConfig(conn);
            if (sourceInfo.getExtProps() != null && sourceInfo.getExtProps().containsKey(CONTAIN_SCHEMA)) {
                jdbcMetadata.setDBSchema(sourceInfo.getExtProps().getString(CONTAIN_SCHEMA));
            } else if (Strings.CS.contains(sourceInfo.getDatabaseUrl(), CONTAIN_ORACLE)) {
                jdbcMetadata.setDBSchema(sourceInfo.getUsername().toUpperCase());
            }
            List<SimpleTableInfo> tables = jdbcMetadata.listTables(withColumn, tableNames);
            appendBaseTables(jdbcMetadata, conn, tables, withColumn, tableNames);
            // 只读元数据查询：显式结束事务，避免连接带未提交事务归还池后被下一个借用者继承。
            conn.commit();
            return tables;
        } catch (SQLException  e) {
            logger.error("连接数据库【{}】出错", sourceInfo.getDatabaseName());
            throw new ObjectException(I18nSupport.getMessage("error.500.db_connect_failed", e.getMessage()), e);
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
        json.put("updateCheckTimestamp", metaTable.getUpdateCheckTimestamp());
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

        // 3. 确定 tableId（优先级：外部传入 > 草稿TableStruct的ID > 确定性ID）
        //    确定性ID = MD5(service_id + ":" + table_name.toUpperCase) → Base64URLSafe 22位
        //    保证同一张表反向工程生成的 tableId 一致，使主键约束成为天然防重防线
        if (tableId != null) {
            metaTable.setTableId(tableId);
        } else {
            TableStruct tableStruct = tableStructDao.getTableByName(metaTable.getServiceId(), metaTable.getTableName());
            if (tableStruct != null) {
                metaTable.setTableId(tableStruct.getTableId());
            } else {
                metaTable.setTableId(MetaTable.deterministicTableId(databaseCode, insertNewTable.getTableName()));
            }
        }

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
        tableStructDao.mergeMetaTable(metaTable);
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

    private void deleteSyncData(List<MetaTable> deleteTables) {
        for (MetaTable table : deleteTables) {
            metaTableDao.deleteObjectReferences(table);
            metaTableDao.deleteObjectById(table.getTableId());
            //将对应的设计表格设置为 新建，这样保留的结构也可以在页面上删除
            tableStructDao.resetTableStruct2New(table.getTableId());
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
                    oldColumn.convertFromTableField(newColumn);
                    metaColumnDao.updateObject(oldColumn);
                    metaTable.addColumn(oldColumn);
                }
            }
            metaTable.makeTableSummary();
            metaTableDao.updateObject(metaTable);
            tableStructDao.mergeMetaTable(metaTable);
        }
    }

    @Override
    public void updateMetaTable(MetaTable metaTable) {
        metaTableDao.updateObject(metaTable);
        metaDataCache.evictTableInfo(metaTable.getTableId());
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
        metaRelationDao.saveNewObject(relation);
        metaDataCache.evictTableInfo(relation.getParentTableId());
    }

    @Override
    public void updateRelation(MetaRelation relation) {
        metaRelationDao.updateObject(relation);
        metaDataCache.evictTableInfo(relation.getParentTableId());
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
        metaColumnDao.updateObject(metaColumn);
        metaDataCache.evictTableInfo(metaColumn.getTableId());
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
