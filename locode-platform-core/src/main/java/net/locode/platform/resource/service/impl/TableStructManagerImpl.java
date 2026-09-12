package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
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
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.utils.TableDesignJsonUtils;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.dao.*;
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
    protected MetaRelationDao metaRelationDao;

    @Autowired
    protected MetaDataManager metaDataManager;

    @Autowired
    protected MetaPublishLogDao metaPublishLogDao;

    @Autowired
    protected ApplicationDocumentDao applicationDocumentDao;

    @Override
    public void saveTableStruct(TableStruct tableStruct) {
        if(tableStructDao.isTableNameExist(tableStruct.getServiceId(), tableStruct.getTableName())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.702.table_already_exists", tableStruct.getTableName()));
        }
        tableStruct.setPublishStatus("N");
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
        if("N".equals(dbStruct.getPublishStatus())){
            tableStruct.setPublishStatus("N");
        }else {
            DataService databaseInfo = metaDataCache.getDataService(tableStruct.getServiceId());
            MetaTable dbTable =  metaDataCache.getTableInfo(dbStruct.getTableId());
            if(tableStruct.getServiceId() !=null && !Strings.CS.equals(dbTable.getServiceId(), dbStruct.getServiceId())){
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.702.table_cannot_change_database", tableStruct.getTableName()));
            }
            MetaTable pTable = tableStruct.toTableInfo(databaseInfo.getDBType());
            List<String> sqlList = makeAlterTableSqlList(databaseInfo, tableStruct, pTable);
            if (sqlList.isEmpty()) { // 没有变化无需发布
                tableStruct.setPublishStatus("S");
            } else {
                tableStruct.setPublishStatus("W");
            }
        }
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
        MetaTable metaTable = metaTableDao.getMetaTableWithColumnsById(tableId);
        TableStruct tableStruct = tableStructDao.getObjectById(tableId);
        if(tableStruct != null){
            return tableStruct;
        }
        tableStruct = new TableStruct();
        if(metaTable!=null) {
            tableStruct.copyMetaTable(metaTable);
            tableStruct.setPublishStatus("S");
        }
        return tableStruct;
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
        MetaTable metaTable = metaTableDao.getMetaTableByName(pendingTable.getServiceId(), pendingTable.getTableName());
        if (metaTable != null) {
            metaTable = metaTableDao.getMetaTableWithColumnsById(metaTable.getTableId());
            metaTable.setLastUpdator(currentUser.getUserCode());
            metaTable.setLastUpdateTime(DatetimeOpt.currentUtilDate());
            final Triple<List<MetaColumn>, List<Pair<MetaColumn, MetaColumn>>, List<MetaColumn>> listListListTriple
                    = CollectionsOpt.compareTwoList(metaTable.getColumns(), pendingTable.getColumns(),
                            Comparator.comparing(MetaColumn::getColumnName));
            for (Pair<MetaColumn, MetaColumn> colPair : listListListTriple.getMiddle()) {
                MetaColumn dbCol = colPair.getLeft();
                MetaColumn pendingCol = colPair.getRight();
                dbCol.setColumnLength(pendingCol.getMaxLength());
                dbCol.setFieldLabelName(pendingCol.getFieldLabelName());
                dbCol.setColumnOrder(pendingCol.getColumnOrder());
                dbCol.setPrimaryKey(pendingCol.isPrimaryKey());
                dbCol.setFieldType(pendingCol.getFieldType());
                dbCol.setColumnType(FieldType.mapToDatabaseType(pendingCol.getFieldType(), dbCol.getDatabaseType()));
                dbCol.setScale(pendingCol.getScale());
                dbCol.setMandatory(pendingCol.isMandatory());
                dbCol.setDefaultValue(pendingCol.getDefaultValue());
                metaColumnDao.updateObject(dbCol);
            }
            for (MetaColumn newCol : listListListTriple.getLeft()) {
                metaColumnDao.saveNewObject(newCol);
            }
            for (MetaColumn del : listListListTriple.getRight()) {
                metaColumnDao.deleteObject(del);
            }
            metaTable.setColumns(pendingTable.getColumns());
            metaTable.makeTableSummary();
            metaTableDao.mergeObject(metaTable);
        } else {
            pendingTable.makeTableSummary();
            metaTableDao.saveNewObject(pendingTable);
            for (MetaColumn p : pendingTable.getColumns()) {
                metaColumnDao.saveNewObject(p);
            }
       }
        metaTableDao.updateOrmConfigField(pendingTable);
        // 发布 TableStruct 到 MetaTable 后失效元数据缓存，使新结构即时生效
        metaDataCache.evictTableInfo(pendingTable.getTableId());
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
            if(StringUtils.isNotBlank(struct.getViewSql())) {
                sqlList.add(ddlOpt.makeCreateViewSql(struct.getViewSql(), pendingMetaTable.getTableName()));
            }
        } else {
            sqlList = DDLUtils.makeAlterTableSqlList(pendingMetaTable, metaTable, dbType, ddlOpt);
            appendDefaultValueChangeSqls(sqlList, pendingMetaTable, metaTable, ddlOpt);
        }
        //ddlOpt.makeCreateTableSql(pendingMetaTable)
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
    @Override
    public ResponseData publishTable(TableStruct struct, UserInfo recorder) {
        if("S".equals(struct.getPublishStatus())){
            String noChangeMsg = I18nSupport.getMessage("info.200.publish_no_change");
            return ResponseData.makeErrorMessageWithData(noChangeMsg, 2, noChangeMsg);
        }
        DataService databaseInfo = metaDataCache.getDataService(struct.getServiceId());
        MetaTable pTable = struct.toTableInfo(databaseInfo.getDBType());
        try {
            Pair<Integer, String> ret;
            if (VIEW.equals(pTable.getTableType())) {
                ret = GeneralDDLOperations.checkViewWellDefined(pTable);
                if (StringBaseOpt.isNvl(struct.getViewSql())) {
                    ret = new ImmutablePair<>(-1, I18nSupport.getMessage("error.611.view_sql_not_defined", pTable.getTableName()));
                }
            } else {
                ret = GeneralDDLOperations.checkTableWellDefined(pTable);
            }
            if (ret.getLeft() != 0) {
                return ResponseData.makeErrorMessageWithData(ret.getRight() ,ret.getLeft(), ret.getRight());
            }
            List<String> errors = new ArrayList<>();
            DataSourceDescription dbc = DataSourceDescription.valueOf(databaseInfo);

            List<String> sqlList = makeAlterTableSqlList(databaseInfo, struct, pTable);
            if (sqlList.isEmpty()) {
                savePendingToMeta(recorder, pTable);
                struct.setPublishStatus("S");
                tableStructDao.updateObject(struct);
                String noChangeMsg = I18nSupport.getMessage("info.200.publish_no_change");
                return ResponseData.makeErrorMessageWithData(noChangeMsg, 2, noChangeMsg);
            }
            //检查字段定义一致性，包括：检查是否有时间戳、是否和工作流关联
            TransactionHandler.executeInTransaction(dbc,
                    (conn) -> runDdlSql(sqlList, errors, conn));
            //记录日志
            TablePublishLog chgLog = new TablePublishLog();
            chgLog.setServiceId(struct.getServiceId());
            chgLog.setChangeScript(JSON.toJSONString(sqlList));
            chgLog.setPublishComment(JSON.toJSONString(errors));
            chgLog.setTableId(struct.getTableId());
            chgLog.setPublisher(recorder.getUserCode());
            metaPublishLogDao.saveNewObject(chgLog);

            if (errors.isEmpty()) {
                struct.setLastUpdator(recorder.getUserCode());
                struct.setPublishStatus("S");//已发布
                struct.setLastUpdateTime(DatetimeOpt.currentUtilDate());
                tableStructDao.mergeObject(struct);
                if (!sqlList.isEmpty()) {
                    if (VIEW.equals(pTable.getTableType())) {
                        metaDataManager.syncSingleTable(struct.getServiceId(), recorder.getUserCode(), pTable.getTableName(), struct.getTableId());
                    } else {
                        savePendingToMeta(recorder, pTable);
                    }
                }
                return ResponseData.makeErrorMessageWithData(chgLog.getPublishId(), 0, I18nSupport.getMessage("info.200.publish_success"));
            } else {
                return ResponseData.makeErrorMessageWithData(errors, 1, I18nSupport.getMessage("error.704.publish_failed"));
            }
        } catch (Exception e) {
            TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
            logger.error(e.getMessage());
            return ResponseData.makeErrorMessageWithData(e.getMessage(), 1, I18nSupport.getMessage("error.704.publish_failed") + e.getMessage());
        }
    }

    private boolean checkRelationWellDefined(MetaRelation relation) {
        return StringUtils.isNotBlank(relation.getRelationName()) &&
                StringUtils.isNotBlank(relation.getParentTableId()) &&
                StringUtils.isNotBlank(relation.getChildTableId()) &&
                relation.getRelationDetail()!=null &&
                !relation.getRelationDetail().isEmpty() &&
                metaTableDao.isTableExist(relation.getParentTableId()) &&
                metaTableDao.isTableExist(relation.getChildTableId());
    }

    @Override
    public ResponseData publishModuleTables(ModuleInfo curModule, UserInfo recorder) {
        // 合并模块下全部 tableDesign 文档的表与关联（模块可有多份 ER 设计文档）
        List<ApplicationDocument> designDocs = applicationDocumentDao.listDocumentsWithContent(
                curModule.getApplicationId(),
                ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
        List<String> tableIds = new ArrayList<>();
        List<MetaRelation> relations = new ArrayList<>();
        if (designDocs != null) {
            for (ApplicationDocument doc : designDocs) {
                JSONObject design = StringUtils.isBlank(doc.getDocContent())
                        ? null : JSON.parseObject(doc.getDocContent());
                List<String> ids = TableDesignJsonUtils.extraReferenceTables(design, "TV");
                if (ids != null) {
                    tableIds.addAll(ids);
                }
                List<MetaRelation> rels = TableDesignJsonUtils.extraReferenceRelations(design);
                if (rels != null) {
                    relations.addAll(rels);
                }
            }
        }
        tableIds = tableIds.stream().distinct().toList();
        int successTable =0, failTable =0 , successRel =0, failRel =0;
        if(tableIds!=null && !tableIds.isEmpty()) {
            for (String tableId : tableIds) {
                TableStruct struct = tableStructDao.getObjectById(tableId);
                ResponseData res = publishTable(struct, recorder);
                if(res.getCode()==0){
                    successTable++;
                } else if(res.getCode() !=2) {
                    failTable++;
                }
            }
        }
        if(relations!=null && !relations.isEmpty()){
            for(MetaRelation relation : relations){
                if(checkRelationWellDefined(relation)){
                    MetaRelation dbRel = metaRelationDao.getRelationByName(relation.getParentTableId(),
                            relation.getChildTableId(),  relation.getRelationName());
                    if(dbRel==null){
                        metaRelationDao.saveNewObject(relation);
                    }else{
                        relation.setRelationId(dbRel.getRelationId());
                        metaRelationDao.updateObject(relation);
                    }
                    successRel++;
                }else{
                    failRel++;
                }
            }
        }

        return  ResponseData.makeErrorMessageWithData(
                CollectionsOpt.createHashMap("successTables", successTable,
                        "failTables", failTable,
                        "successRelations", successRel,
                        "failRelations", failRel
                        ), 0,
                I18nSupport.getMessage("info.200.publish_module_summary",
                        successTable, failTable, successRel, failRel));
    }

    @Override
    public ResponseData publishDatabaseTables(String databaseId, UserInfo recorder) {
        List<TableStruct>  tables = tableStructDao.listNeedPublishedTables(databaseId);
        int successTable =0, failTable =0;
        for (TableStruct struct : tables) {
            ResponseData res = publishTable(struct, recorder);
            if(res.getCode()==0){
                successTable++;
            } else if(res.getCode() !=2) {
                failTable++;
            }
        }
        return  ResponseData.makeErrorMessageWithData(
                CollectionsOpt.createHashMap("successTables", successTable,
                        "failTables", failTable
                ), 0,
                I18nSupport.getMessage("info.200.publish_database_summary",
                        successTable, failTable));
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
                        if (newColumnName.equals(existingCol.getString("columnName"))) {
                            existingColumns.set(i, newCol);
                            found = true;
                            break;
                        }
                    }
                }

                if (!found) {
                    existingColumns.add(newCol);
                }
            }
        }
    }

}
