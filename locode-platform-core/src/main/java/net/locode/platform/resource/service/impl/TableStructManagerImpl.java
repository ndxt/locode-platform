package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONArray;
import net.locode.platform.resource.utils.TableStructureState;
import net.locode.platform.resource.vo.TableIndexInfo;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.database.ddl.DDLOperations;
import com.centit.support.database.ddl.GeneralDDLOperations;
import com.centit.support.database.metadata.SimpleTableField;
import com.centit.support.database.metadata.SimpleTableInfo;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.metadata.TableInfo;
import com.centit.support.database.utils.*;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.dao.MetaColumnDao;
import net.locode.platform.resource.dao.MetaPublishLogDao;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.*;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaDataManager;
import net.locode.platform.resource.service.TableStructManager;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.commons.lang3.tuple.ImmutablePair;
import org.apache.commons.lang3.tuple.Pair;
import org.apache.commons.lang3.tuple.Triple;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.BeanUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionAspectSupport;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service("tableStructService")
@Transactional
public class TableStructManagerImpl implements TableStructManager {
    private static final String VIEW = "V";
    private static final Logger logger = LoggerFactory.getLogger(TableStructManagerImpl.class);
    private static final Pattern DEFAULT_KEYWORD_PATTERN = Pattern.compile("\\bdefault\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern TRAILING_INLINE_COMMENT_PATTERN =
            Pattern.compile("\\s+comment\\s+'(?:''|[^'])*'\\s*$", Pattern.CASE_INSENSITIVE);
    private static final Pattern COMMENT_BEFORE_DEFAULT_PATTERN =
            Pattern.compile("(\\s+comment\\s+'(?:''|[^'])*')\\s+(default\\s+[^,\\r\\n)]+)", Pattern.CASE_INSENSITIVE);

    @Autowired
    protected TableStructDao tableStructDao;

    @Autowired
    protected MetaDataCache metaDataCache;

    @Autowired
    protected MetaTableDao metaTableDao;

    @Autowired
    protected MetaColumnDao metaColumnDao;

    @Autowired
    protected MetaDataManager metaDataManager;

    @Autowired
    protected MetaPublishLogDao metaPublishLogDao;

    @Autowired
    protected net.locode.platform.resource.service.TablePublishAttemptManager attempts;

    @Autowired
    protected net.locode.platform.resource.service.TableBaselineManager tableBaselineManager;

    @Override
    public void saveTableStruct(TableStruct tableStruct) {
        if(tableStructDao.isTableNameExist(tableStruct.getServiceId(), tableStruct.getTableName())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.702.table_already_exists", tableStruct.getTableName()));
        }
        tableStruct.setPublishStatus(tableBaselineManager.status(tableStruct));
        tableStructDao.saveNewObject(tableStruct);
    }

    @Override
    public void updateTableStruct(TableStruct tableStruct) {
        TableStruct dbStruct = tableStructDao.getTableByName(tableStruct.getServiceId(), tableStruct.getTableName());
        if(dbStruct == null) {
            dbStruct = tableStructDao.getObjectById(tableStruct.getTableId());
            if (dbStruct == null) {
                tableStructDao.saveNewObject(tableStruct);
                return;
            }
        }
        if(!Strings.CS.equals(dbStruct.getTableId(), tableStruct.getTableId())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.702.table_already_exists", tableStruct.getTableName()));
        }
        if (!Strings.CS.equals(tableStruct.getServiceId(), dbStruct.getServiceId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.702.table_cannot_change_database", tableStruct.getTableName()));
        }
        tableStruct.setPublishStatus(tableBaselineManager.status(tableStruct));
        tableStructDao.updateObject(tableStruct);
    }

    private List<MetaColumn> findTableColumns(Map<String, List<MetaColumn>> allTables, String tableName){
        if(StringUtils.isBlank(tableName)){
            if(allTables.size()==1){
                return allTables.values().iterator().next();
            } else {
                return null;
            }
        }
        //表名（别名）忽略大小写
        return allTables.get(tableName.toUpperCase());
    }

    private MetaColumn searchTableColumn(Map<String, List<MetaColumn>> allTables, String tableName, String columnName){
        List<MetaColumn> columns = findTableColumns(allTables, tableName);
        if(columns != null){
            return findTableColumn(columns, columnName);
        }
        for(List<MetaColumn> cols : allTables.values()){
            MetaColumn column = findTableColumn(cols, columnName);
            if(column != null){
                return column;
            }
        }
        return null;
    }

    private MetaColumn findTableColumn(List<MetaColumn> columns, String columnName){
        for(MetaColumn column : columns){
            //字段名忽略大小写
            if(Strings.CI.equalsAny(columnName, column.getColumnName())){
                return column;
            }
        }
        return null;
    }

    /**
     * 解析试图的sql语句，并从对应的表中复制中文名称 lableName 和数据类型
     * @param tableStruct 试图对象
     * @return 解析后自动保存试图对象
     */
    @Override
    public TableStruct updateViewSql(TableStruct tableStruct) {
        String viewSql = tableStruct.extraViewSql();
        List<MetaColumn> oldColumns = tableStruct.toTableInfo(DBType.MySql).getColumns();
        Pair<List<Pair<String, String>>, Map<String, String>> viewQueryStruct = SqlStatementAnalyzer.extraFieldAndTable(viewSql);

        //检查是否正确解析了 sql语句，如果没有直接返回
        if(viewQueryStruct == null || viewQueryStruct.getLeft()==null || viewQueryStruct.getRight()==null)
            return tableStruct;

        Map<String, List<MetaColumn>> fromTables = new HashMap<>();
        for(Map.Entry<String, String> table : viewQueryStruct.getRight().entrySet()){
            TableStruct struct = tableStructDao.getTableByName(tableStruct.getServiceId(), table.getKey());
            if(struct!=null && struct.getMetadataJson()!=null){
                fromTables.put(table.getValue().toUpperCase(), struct.toTableInfo(DBType.MySql).getColumns());
            }
        }

        LinkedHashMap<String, MetaColumn> newColumns = new LinkedHashMap<>();
        for (Pair<String, String> field : viewQueryStruct.getLeft()) {
            String fileDesc = field.getValue();
            String tableName, fieldFormula;
            int n = fileDesc.indexOf('.');
            if(n>0){
                tableName = fileDesc.substring(0,n).trim();
                fieldFormula = fileDesc.substring(n+1).trim();
            } else {
                tableName = "";
                fieldFormula = fileDesc;
            }
            if("*".equals(fieldFormula)){
                List<MetaColumn> tableColumns = findTableColumns(fromTables, tableName);
                if(tableColumns!=null && !tableColumns.isEmpty()) {
                    for (MetaColumn field1 : tableColumns) {
                        MetaColumn oldViewCol = findTableColumn(oldColumns, field1.getColumnName());
                        MetaColumn column = new MetaColumn();
                        BeanUtils.copyProperties(Objects.requireNonNullElse(oldViewCol, field1), column);
                        newColumns.put(field1.getColumnName(), column);
                    }
                }
            } else {
                MetaColumn column = new MetaColumn();
                MetaColumn oldViewCol = findTableColumn(oldColumns, field.getKey());
                if(oldViewCol!=null){
                    BeanUtils.copyProperties(oldViewCol, column);
                } else {
                    MetaColumn tempCol = searchTableColumn(fromTables , tableName, fieldFormula);
                    if(tempCol!=null){
                        BeanUtils.copyProperties(tempCol, column);
                    }
                }
                column.setColumnName(field.getKey());
                column.setColumnComment(fileDesc);
                newColumns.put(field.getKey(), column);
            }
        }

        tableStruct.setTableColumns(newColumns.values());
        //tableStructDao.saveNewObject(tableStruct);
        return tableStruct;
    }

    @Override
    public TableStruct updateFromSql(TableStruct tableStruct){
        String createSql = tableStruct.extraCreateSql();
        if(StringUtils.isBlank(createSql)){
            return tableStruct;
        }
        //tableStruct.clearCreateSql();
        SimpleTableInfo tableInfo = GeneralDDLOperations.parseDDL(createSql);
        if(StringUtils.isNotBlank(tableInfo.getTableName()))
            tableStruct.setTableName(tableInfo.getTableName());

        MetaTable table = tableStruct.toTableInfo(DBType.MySql);

        for(SimpleTableField column : tableInfo.getColumns()){
            MetaColumn col = table.findFieldByColumn(column.getColumnName());
            if(col==null){
                col = new MetaColumn();
            }
            col.setFieldLabelName(column.getFieldLabelName());
            col.setColumnComment(column.getColumnComment());
            col.setColumnType(column.getColumnType());
            col.setColumnLength(column.getMaxLength());
            col.setScale(column.getScale());
            col.setMandatory(column.isMandatory());
            col.setPrimaryKey(column.isPrimaryKey());
            //col.set(col.getDefaultValue());
            table.addColumn(col);
        }
        tableStruct.setTableColumns(table.getColumns());
        // tableStructDao.mergeObject(tableStruct);
        return tableStruct;
    }

    @Override
    public void deleteTableStruct(String tableId) {
        tableStructDao.deleteObjectById(tableId);
    }

    @Override
    public TableStruct getTableStruct(String tableId) {
        return tableStructDao.getObjectById(tableId);
    }

    @Override
    public TableStruct retrieveTableStruct(String tableId) {
        TableStruct existing = tableStructDao.getObjectById(tableId);
        if (existing != null) return existing;
        MetaTable meta = metaTableDao.getObjectWithReferences(tableId);
        if (meta == null) return null;
        TableStruct byName = tableStructDao.getTableByName(meta.getServiceId(), meta.getTableName());
        if (byName != null) return tableStructDao.getObjectById(byName.getTableId());
        MetaTableBaseline baseline = tableBaselineManager.get(meta.getTableId());
        if (!net.locode.platform.resource.utils.TableStructureState.complete(meta, baseline))
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.baseline_missing"));
        return net.locode.platform.resource.utils.TableStructureState.restore(meta, baseline, null);
    }

    @Override
    public List<TableStruct> listDatabaseTables(String databaseId, Map<String, Object> filterMap, PageDesc pageDesc) {
        filterMap.put("serviceId", databaseId);
        return tableStructDao.listObjectsByProperties(filterMap, pageDesc);
    }


    @Override
    public String makeCreateSql(String tableId, DBType dbType) {
        TableStruct ts = tableStructDao.getObjectById(tableId);
        if(ts==null)
            return null;
        return normalizeDefaultBeforeInlineComment(ts.buildCreateTableSql(dbType));
    }

    @Override
    public List<String> makePublishSqlList(String tableId) {
        TableStruct struct = tableStructDao.getObjectById(tableId);
        if (struct == null) {
            return Collections.emptyList();
        }
        DataService databaseInfo = metaDataCache.getDataService(struct.getServiceId());
        if (databaseInfo == null) {
            return Collections.emptyList();
        }
        MetaTable pendingMetaTable = struct.toTableInfo(databaseInfo.getDBType());
        return makeAlterTableSqlList(databaseInfo, struct, pendingMetaTable);
    }

    /**
     * 将表结构同步到元数据中
     * @param currentUser 操作用户
     * @param pendingTable 表结构中的字段信息
     */
    private void savePendingToMeta(UserInfo currentUser, MetaTable pendingTable) {
        MetaTable meta = metaTableDao.getMetaTableByName(pendingTable.getServiceId(), pendingTable.getTableName());
        if (meta == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.target_missing"));
        pendingTable.setTableId(meta.getTableId());
        if (pendingTable.getColumns() != null) for (MetaColumn column : pendingTable.getColumns()) column.setTableId(meta.getTableId());
        if (pendingTable.getRelations() != null) for (MetaRelation relation : pendingTable.getRelations()) relation.setParentTableId(meta.getTableId());
        metaTableDao.updateOrmConfigField(pendingTable);
        metaDataCache.evictTableInfo(meta.getTableId());
    }

    @Override
    public JSONObject previewPublish(String tableId) {
        TableStruct draft = tableStructDao.getObjectById(tableId);
        if (draft == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.target_missing"));
        MetaTable meta = metaTableDao.getMetaTableByName(draft.getServiceId(), draft.getTableName());
        if (meta != null) meta = metaTableDao.getObjectWithReferences(meta.getTableId());
        MetaTableBaseline baseline = meta == null ? null : tableBaselineManager.get(meta.getTableId());
        if (meta != null && !TableStructureState.complete(meta, baseline))
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.baseline_missing"));
        SimpleTableInfo physical = metaDataManager.getRealTableWithColumns(draft.getServiceId(), draft.getTableName());
        JSONObject actual = physical == null ? null : tableBaselineManager.capture(draft.getServiceId(), List.of(physical)).get(TableStructureState.key(draft.getTableName()));
        if ((meta == null) != (physical == null) || (baseline != null && !TableStructureState.hash(actual).equals(baseline.getBaselineHash())))
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.physical_changed"));
        Map<String, Object> state = new LinkedHashMap<>();
        state.put("draft", draft); state.put("metadata", TableStructureState.snapshot(meta)); state.put("baseline", baseline); state.put("physical", actual);
        JSONObject result = JSONObject.of("resourceId", draft.getServiceId(), "draftTableId", draft.getTableId(),
                "metadataTableId", meta == null ? null : meta.getTableId(), "tableName", draft.getTableName(),
                "fingerprint", TableStructureState.hash(state));
        result.put("sql", makePublishSqlList(tableId));
        result.put("metadataBefore", TableStructureState.snapshot(meta));
        result.put("metadataAfter", TableStructureState.snapshot(draft.toTableInfo(metaDataCache.getDataService(draft.getServiceId()).getDBType())));
        return result;
    }

    @Autowired
    private org.springframework.transaction.PlatformTransactionManager transactionManager;

    @Override
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    public ResponseData publishReviewed(String tableId, String fingerprint, UserInfo recorder) {
        try {
            return new org.springframework.transaction.support.TransactionTemplate(transactionManager).execute(transaction -> {
                TableStruct draft = tableStructDao.lockById(tableId);
                JSONObject current = previewPublish(tableId);
                if (fingerprint == null || !fingerprint.equals(current.getString("fingerprint")))
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.preview_expired"));
                return publishTable(draft, recorder);
            });
        } catch (org.springframework.transaction.UnexpectedRollbackException error) {
            // The independent attempt receipt survives even when readback rolls back platform metadata.
            return ResponseData.makeErrorMessageWithData(JSONObject.of("status", "unknown", "automaticRetryAllowed", false,
                    "attemptId", fingerprint == null ? null : fingerprint.substring(0, 32)), 1,
                    I18nSupport.getMessage("error.metadata.publish_unverified"));
        }
    }

    public List<String> makeAlterTableSqlList(DataService databaseInfo, TableStruct struct, MetaTable pendingMetaTable) {
        MetaTable metaTable = metaTableDao.getMetaTableByName(struct.getServiceId(), pendingMetaTable.getTableName());
        if (metaTable != null) {
            metaTable = metaTableDao.fetchObjectReferences(metaTable);
        }
        DBType dbType = databaseInfo.getDBType();
        DDLOperations ddlOpt = new DefaultValueDDLOperations(GeneralDDLOperations.createDDLOperations(dbType));
        List<String> sqlList;
        if (VIEW.equals(struct.getTableType())) {
            sqlList = new ArrayList<>();
            MetaTableBaseline baseline = metaTable == null ? null : tableBaselineManager.get(metaTable.getTableId());
            if (metaTable != null && !TableStructureState.complete(metaTable, baseline))
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.baseline_missing"));
            if (StringUtils.isBlank(struct.extraViewSql()))
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.view_sql_not_defined", struct.getTableName()));
            if (baseline == null || !StringUtils.trimToEmpty(struct.extraViewSql()).equals(StringUtils.trimToEmpty(baseline.getBaselineJson().getString("viewSql"))))
                sqlList.add(ddlOpt.makeCreateViewSql(struct.extraViewSql(), pendingMetaTable.getTableName()));
        } else {
            sqlList = DDLUtils.makeAlterTableSqlList(pendingMetaTable, metaTable, dbType, ddlOpt);
            appendDefaultValueChangeSqls(sqlList, pendingMetaTable, metaTable, ddlOpt);
        }
        if (!VIEW.equals(struct.getTableType())) {
            MetaTableBaseline baseline = metaTable == null ? null : tableBaselineManager.get(metaTable.getTableId());
            if (metaTable != null && !TableStructureState.complete(metaTable, baseline))
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.baseline_missing"));
            JSONArray current = baseline == null ? new JSONArray() : baseline.getBaselineJson().getJSONArray("indexes");
            List<TableIndexInfo> desired = struct.fetchIndexes();
            Map<String, TableIndexInfo> oldIndexes = new LinkedHashMap<>(), newIndexes = new LinkedHashMap<>();
            for (Object value : current) { TableIndexInfo index = ((JSONObject)value).toJavaObject(TableIndexInfo.class); oldIndexes.put(TableStructureState.key(index.getIndexName()), index); }
            if (desired != null) for (TableIndexInfo index : desired) {
                String key = TableStructureState.key(index.getIndexName());
                if (key.isEmpty() || newIndexes.put(key, index) != null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.invalid_patch", "indexName"));
            }
            List<String> drops = new ArrayList<>(), creates = new ArrayList<>();
            // A column alteration may invalidate an unchanged index. Rebuild around the column DDL.
            Set<String> changedColumns = new java.util.HashSet<>();
            if (metaTable != null && metaTable.getColumns() != null) for (MetaColumn column : metaTable.getColumns()) {
                TableField next = pendingMetaTable.findFieldByColumn(column.getColumnName());
                if (next == null || !java.util.Objects.equals(column.getFieldType(), next.getFieldType())
                        || !java.util.Objects.equals(column.getMaxLength(), next.getMaxLength()) || !java.util.Objects.equals(column.getScale(), next.getScale())
                        || column.isPrimaryKey() != next.isPrimaryKey() || column.isMandatory() != next.isMandatory())
                    changedColumns.add(TableStructureState.key(column.getColumnName()));
            }
            java.util.function.Predicate<TableIndexInfo> affected = index -> index.getIndexFields() != null
                    && index.getIndexFields().stream().anyMatch(field -> changedColumns.contains(TableStructureState.key(field)));
            for (var entry : oldIndexes.entrySet()) if (affected.test(entry.getValue()) || !TableStructureState.hash(TableStructureState.canonicalIndex(entry.getValue())).equals(TableStructureState.hash(TableStructureState.canonicalIndex(newIndexes.get(entry.getKey()))))) {
                drops.add("drop index " + entry.getValue().getIndexName() + (dbType == DBType.MySql || dbType == DBType.SqlServer ? " on " + struct.getTableName() : ""));
            }
            for (var entry : newIndexes.entrySet()) if (affected.test(entry.getValue()) || !TableStructureState.hash(TableStructureState.canonicalIndex(entry.getValue())).equals(TableStructureState.hash(TableStructureState.canonicalIndex(oldIndexes.get(entry.getKey())))))
                creates.add(entry.getValue().buildCreateIndexSql(struct.getTableName(), dbType));
            drops.addAll(sqlList); drops.addAll(creates); sqlList = drops;
        }
        return sqlList;
    }

    private static void appendDefaultValueChangeSqls(
            List<String> sqlList,
            TableInfo pendingTable,
            TableInfo metaTable,
            DDLOperations ddlOpt) {
        if (pendingTable == null || metaTable == null || pendingTable.getColumns() == null) {
            return;
        }
        for (TableField pendingColumn : pendingTable.getColumns()) {
            TableField metaColumn = metaTable.findFieldByColumn(pendingColumn.getColumnName());
            if (metaColumn == null || !isDefaultValueChanged(metaColumn, pendingColumn)
                    || hasColumnDefinitionSql(sqlList, pendingColumn.getColumnName())) {
                continue;
            }
            sqlList.add(ddlOpt.makeModifyColumnSql(pendingTable.getTableName(), metaColumn, pendingColumn));
        }
    }

    private static boolean isDefaultValueChanged(TableField oldColumn, TableField newColumn) {
        return !Strings.CS.equals(
                StringUtils.trimToEmpty(oldColumn.getDefaultValue()),
                StringUtils.trimToEmpty(newColumn.getDefaultValue()));
    }

    private static String normalizeDefaultBeforeInlineComment(String sql) {
        if (StringUtils.isBlank(sql)) {
            return sql;
        }
        Matcher matcher = COMMENT_BEFORE_DEFAULT_PATTERN.matcher(sql);
        StringBuilder buffer = new StringBuilder();
        while (matcher.find()) {
            matcher.appendReplacement(buffer, Matcher.quoteReplacement(" " + matcher.group(2).trim() + matcher.group(1)));
        }
        matcher.appendTail(buffer);
        return buffer.toString();
    }

    private static String appendDefaultValueSql(String sql, TableField column) {
        String normalizedSql = normalizeDefaultBeforeInlineComment(sql);
        if (column == null || StringUtils.isBlank(column.getDefaultValue())
                || DEFAULT_KEYWORD_PATTERN.matcher(normalizedSql).find()) {
            return normalizedSql;
        }
        String defaultClause = " default " + column.getDefaultValue().trim();
        Matcher matcher = TRAILING_INLINE_COMMENT_PATTERN.matcher(normalizedSql);
        if (matcher.find()) {
            return normalizedSql.substring(0, matcher.start()) + defaultClause + normalizedSql.substring(matcher.start());
        }
        return normalizedSql + defaultClause;
    }

    private static boolean isColumnDefinitionSql(String sql) {
        if (StringUtils.isBlank(sql)) {
            return false;
        }
        String lowerSql = sql.toLowerCase(Locale.ROOT);
        return lowerSql.contains(" add column ")
                || lowerSql.contains(" modify column ")
                || lowerSql.contains(" alter column ");
    }

    private static boolean hasColumnDefinitionSql(List<String> sqlList, String columnName) {
        if (sqlList == null || sqlList.isEmpty() || StringUtils.isBlank(columnName)) {
            return false;
        }
        String lookupColumnName = columnName.toLowerCase(Locale.ROOT);
        for (String sql : sqlList) {
            if (isColumnDefinitionSql(sql) && sql.toLowerCase(Locale.ROOT).contains(lookupColumnName)) {
                return true;
            }
        }
        return false;
    }

    private static class DefaultValueDDLOperations implements DDLOperations {
        private final DDLOperations delegate;

        private DefaultValueDDLOperations(DDLOperations delegate) {
            this.delegate = delegate;
        }

        @Override
        public String makeCreateSequenceSql(String s) {
            return delegate.makeCreateSequenceSql(s);
        }

        @Override
        public String makeCreateTableSql(TableInfo tableInfo) {
            return normalizeDefaultBeforeInlineComment(delegate.makeCreateTableSql(tableInfo));
        }

        @Override
        public String makeCreateTableSql(TableInfo tableInfo, boolean comment) {
            return normalizeDefaultBeforeInlineComment(delegate.makeCreateTableSql(tableInfo, comment));
        }

        @Override
        public List<String> makeTableColumnComments(TableInfo tableInfo, int i) {
            return delegate.makeTableColumnComments(tableInfo, i);
        }

        @Override
        public String makeDropTableSql(String s) {
            return delegate.makeDropTableSql(s);
        }

        @Override
        public String makeAddColumnSql(String tableName, TableField column) {
            return appendDefaultValueSql(delegate.makeAddColumnSql(tableName, column), column);
        }

        @Override
        public String makeModifyColumnSql(String tableName, TableField oldColumn, TableField newColumn) {
            return appendDefaultValueSql(delegate.makeModifyColumnSql(tableName, oldColumn, newColumn), newColumn);
        }

        @Override
        public String makeDropColumnSql(String tableName, String columnName) {
            return delegate.makeDropColumnSql(tableName, columnName);
        }

        @Override
        public String makeRenameColumnSql(String tableName, String oldColumnName, TableField newColumn) {
            return normalizeDefaultBeforeInlineComment(delegate.makeRenameColumnSql(tableName, oldColumnName, newColumn));
        }

        @Override
        public List<String> makeReconfigurationColumnSqls(String tableName, String oldColumnName, TableField newColumn) {
            List<String> sqlList = delegate.makeReconfigurationColumnSqls(tableName, oldColumnName, newColumn);
            if (sqlList == null || sqlList.isEmpty()) {
                return sqlList;
            }
            List<String> fixedSqlList = new ArrayList<>(sqlList.size());
            for (String sql : sqlList) {
                fixedSqlList.add(isColumnDefinitionSql(sql)
                        ? appendDefaultValueSql(sql, newColumn)
                        : normalizeDefaultBeforeInlineComment(sql));
            }
            return fixedSqlList;
        }

        @Override
        public void createSequence(String s) throws SQLException {
            delegate.createSequence(s);
        }

        @Override
        public String makeCreateViewSql(String s, String s1) {
            return delegate.makeCreateViewSql(s, s1);
        }

        @Override
        public void createTable(TableInfo tableInfo) throws SQLException {
            delegate.createTable(tableInfo);
        }

        @Override
        public void dropTable(String s) throws SQLException {
            delegate.dropTable(s);
        }

        @Override
        public void addColumn(String tableName, TableField column) throws SQLException {
            delegate.addColumn(tableName, column);
        }

        @Override
        public void modifyColumn(String tableName, TableField oldColumn, TableField newColumn) throws SQLException {
            delegate.modifyColumn(tableName, oldColumn, newColumn);
        }

        @Override
        public void dropColumn(String tableName, String columnName) throws SQLException {
            delegate.dropColumn(tableName, columnName);
        }

        @Override
        public void renameColumn(String tableName, String oldColumnName, TableField newColumn) throws SQLException {
            delegate.renameColumn(tableName, oldColumnName, newColumn);
        }

        @Override
        public void reconfigurationColumn(String tableName, String oldColumnName, TableField newColumn) throws SQLException {
            delegate.reconfigurationColumn(tableName, oldColumnName, newColumn);
        }
    }

    private int runDdlSql(List<String> sqlList, List<String> errors, Connection conn) {
        int n=0;
        for (String sql : sqlList) {
            try {
                DatabaseAccess.doExecuteSql(conn, sql);
                n++;
            } catch (SQLException se) {
                errors.add(se.getMessage());
                logger.error("执行sql失败:{}", sql, se);
                break;
            }
        }
        return n;
    }

    /**
     * 发布表结构，更新表结构的发布状态
     * @param struct TableStruct 表结构
     * @param recorder 操作者
     * @return 发布结果
     */
    private void finishPublishAttempt(String attemptId, JSONObject execution) {
        JSONObject receipt = JSON.parseObject(execution.toJSONString());
        if (!org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive()) {
            attempts.finish(attemptId, receipt);
            return;
        }
        org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
            new org.springframework.transaction.support.TransactionSynchronization() {
                @Override public void afterCompletion(int status) {
                    if (status != STATUS_COMMITTED) {
                        receipt.put("status", "unknown");
                        receipt.put("automaticRetryAllowed", false);
                    }
                    attempts.finish(attemptId, receipt);
                }
            });
    }

    @Override
    public ResponseData publishTable(TableStruct struct, UserInfo recorder) {
        // Never trust the cached N/W/S flag to authorize DDL or to skip drift checks.
        JSONObject reviewed = previewPublish(struct.getTableId());
        DataService database = metaDataCache.getDataService(struct.getServiceId());
        MetaTable pending = struct.toTableInfo(database.getDBType());
        if (VIEW.equals(pending.getTableType())) struct.setViewSql(struct.extraViewSql());
        Pair<Integer, String> validation = VIEW.equals(pending.getTableType())
                ? GeneralDDLOperations.checkViewWellDefined(pending) : GeneralDDLOperations.checkTableWellDefined(pending);
        if (validation.getLeft() != 0) return ResponseData.makeErrorMessageWithData(validation.getRight(), validation.getLeft(), validation.getRight());
        List<String> sql = makeAlterTableSqlList(database, struct, pending);
        List<String> errors = new ArrayList<>();
        JSONObject execution = JSONObject.of("resourceId", struct.getServiceId(), "draftTableId", struct.getTableId(),
                "executed", new JSONArray(), "remaining", sql, "automaticRetryAllowed", false);
        String attemptId = attempts.begin(reviewed.getString("fingerprint"), struct, recorder.getUserCode(), JSON.toJSONString(sql));
        execution.put("attemptId", attemptId);
        try {
            int completed = sql.isEmpty() ? 0 : TransactionHandler.executeInTransaction(DataSourceDescription.valueOf(database),
                    connection -> runDdlSql(sql, errors, connection));
            execution.put("executed", new ArrayList<>(sql.subList(0, completed)));
            execution.put("remaining", new ArrayList<>(sql.subList(completed, sql.size())));
            execution.put("errors", errors);
            if (!errors.isEmpty()) {
                execution.put("status", "failed");
                tableStructDao.updatePublishStatus(struct.getTableId(), "W");
                finishPublishAttempt(attemptId, execution);
                return ResponseData.makeErrorMessageWithData(execution, 1, I18nSupport.getMessage("error.704.publish_failed"));
            }
            // Actual readback is authoritative, including the no-DDL ORM-only case.
            metaDataManager.syncDb(struct.getServiceId(), recorder.getUserCode(), new String[]{struct.getTableName()});
            savePendingToMeta(recorder, pending);
            // A successful view DDL may be rewritten by the database (qualification/aliases).
            // Accept only its actual readback after this reviewed execution; reverse never edits drafts.
            if (VIEW.equals(struct.getTableType()) && !sql.isEmpty()) {
                MetaTableBaseline actualBaseline = tableBaselineManager.get(pending.getTableId());
                if (!TableStructureState.complete(pending, actualBaseline))
                    throw new IllegalStateException("View readback baseline is incomplete");
                String actualSql = actualBaseline.getBaselineJson().getString("viewSql");
                struct.setViewSql(actualSql);
                struct.getMetadataJson().put("viewSql", actualSql);
                tableStructDao.updateObject(struct);
            }
            String status = tableBaselineManager.status(struct);
            tableStructDao.updatePublishStatus(struct.getTableId(), status);
            execution.put("status", "S".equals(status) ? "published" : "unverified");
            execution.put("metadataTableId", pending.getTableId());
            finishPublishAttempt(attemptId, execution);
            if (!"S".equals(status)) return ResponseData.makeErrorMessageWithData(execution, 1, I18nSupport.getMessage("error.metadata.publish_unverified"));
            struct.setPublishStatus(status);
            return ResponseData.makeErrorMessageWithData(execution, 0, I18nSupport.getMessage("info.200.publish_success"));
        } catch (Exception e) {
            logger.error("Publish readback failed for database {}, table {}", struct.getServiceId(), struct.getTableName(), e);
            execution.put("status", "unknown"); execution.put("error", e.getMessage());
            finishPublishAttempt(attemptId, execution);
            // External DDL cannot be rolled back by the platform transaction. A new preview must inspect it.
            return ResponseData.makeErrorMessageWithData(execution, 1, I18nSupport.getMessage("error.metadata.publish_unverified"));
        }
    }

    @Autowired
    private org.springframework.beans.factory.ObjectProvider<TableStructManager> publisher;

    @Override
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    public ResponseData publishDatabaseTables(String databaseId, JSONArray targets, UserInfo recorder) {
        if (targets == null || targets.isEmpty() || targets.size() > 100) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.review_required"));
        }
        Set<String> seen = new java.util.HashSet<>();
        for (int i = 0; i < targets.size(); i++) {
            JSONObject target = targets.getJSONObject(i);
            TableStruct draft = tableStructDao.getObjectById(target.getString("draftTableId"));
            if (draft == null || !databaseId.equals(draft.getServiceId()) || !seen.add(draft.getTableId())
                    || StringUtils.isBlank(target.getString("fingerprint"))) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.review_required"));
            }
        }
        JSONArray results = new JSONArray();
        int success = 0;
        for (int i = 0; i < targets.size(); i++) {
            JSONObject target = targets.getJSONObject(i);
            // Each table has its own platform transaction; one failed DDL stops the batch.
            ResponseData result = publisher.getObject().publishReviewed(target.getString("draftTableId"), target.getString("fingerprint"), recorder);
            results.add(JSONObject.of("draftTableId", target.getString("draftTableId"), "result", result));
            if (result.getCode() != 0) break;
            success++;
        }
        return ResponseData.makeErrorMessageWithData(JSONObject.of("results", results, "successTables", success,
                "remainingTables", targets.size() - results.size()), success == targets.size() ? 0 : 1,
                I18nSupport.getMessage("info.200.publish_database_summary", success, results.size() - success));
    }

    @Override
    public void batchCreateColumns(TableStruct existingStruct, TableStruct newStruct) {
        if (newStruct.getMetadataJson() == null || !newStruct.getMetadataJson().containsKey("columns")) {
            return;
        }

        com.alibaba.fastjson2.JSONArray newColumns = newStruct.getMetadataJson().getJSONArray("columns");
        com.alibaba.fastjson2.JSONObject existingMetadata = existingStruct.getMetadataJson();
        if (existingMetadata == null) {
            existingMetadata = new com.alibaba.fastjson2.JSONObject();
            existingStruct.setMetadataJson(existingMetadata);
        }

        com.alibaba.fastjson2.JSONArray existingColumns = existingMetadata.getJSONArray("columns");
        if (existingColumns == null) {
            existingColumns = new com.alibaba.fastjson2.JSONArray();
            existingMetadata.put("columns", existingColumns);
        }

        for (Object newColObj : newColumns) {
            if (newColObj instanceof com.alibaba.fastjson2.JSONObject newCol) {
                String newColumnName = newCol.getString("columnName");
                boolean found = false;

                for (int i = 0; i < existingColumns.size(); i++) {
                    Object existingColObj = existingColumns.get(i);
                    if (existingColObj instanceof com.alibaba.fastjson2.JSONObject existingCol) {
                        if (newColumnName.equalsIgnoreCase(existingCol.getString("columnName"))) {
                            found = true;
                            break;
                        }
                    }
                }

                if (!found) {
                    existingColumns.add(com.alibaba.fastjson2.JSON.parseObject(newCol.toJSONString()));
                }
            }
        }
    }

}
