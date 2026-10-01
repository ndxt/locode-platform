package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.ddl.GeneralDDLOperations;
import com.centit.support.database.metadata.SimpleTableField;
import com.centit.support.database.metadata.SimpleTableInfo;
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
import net.locode.platform.resource.utils.TableDdlDefaults;
import net.locode.platform.resource.utils.TableIndexPlanner;
import net.locode.platform.resource.utils.TableStructureState;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.commons.lang3.tuple.Pair;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.BeanUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.*;

@Service("tableStructService")
@Transactional
public class TableStructManagerImpl implements TableStructManager {
    private static final String VIEW = "V";
    private static final Logger logger = LoggerFactory.getLogger(TableStructManagerImpl.class);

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
    protected net.locode.platform.resource.service.TableBatchManager tableBatchManager;

    @Override
    public void saveTableStruct(TableStruct tableStruct) {
        //新建草稿统一标识符大写，须在判重之前完成
        tableStruct.normalizeIdentifiersToUppercase();
        tableStruct.normalizeFieldTypes();
        if(tableStructDao.isTableNameExist(tableStruct.getServiceId(), tableStruct.getTableName())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.702.table_already_exists", tableStruct.getTableName()));
        }
        tableStruct.setPublishStatus(tableBatchManager.status(tableStruct));
        tableStructDao.saveNewObject(tableStruct);
    }

    @Override
    public void updateTableStruct(TableStruct tableStruct) {
        tableStruct.normalizeIdentifiersToUppercase();
        TableStruct original = tableStructDao.getObjectById(tableStruct.getTableId());
        boolean identityChanged = original != null
                && (!StringUtils.equalsIgnoreCase(original.getTableName(), tableStruct.getTableName())
                    || !StringUtils.equals(original.getServiceId(), tableStruct.getServiceId()));
        if (identityChanged && (!"N".equals(original.getPublishStatus())
                || metaTableDao.getMetaTableByName(original.getServiceId(), original.getTableName()) != null)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.metadata.table_rename_requires_new"));
        }
        if (identityChanged && metaTableDao.getMetaTableByName(tableStruct.getServiceId(), tableStruct.getTableName()) != null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.702.table_already_exists", tableStruct.getTableName()));
        }
        //编辑保存与新建同样统一标识符大写；先归一再查库内同名草稿
        tableStruct.normalizeFieldTypes();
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
        tableStruct.setPublishStatus(tableBatchManager.status(tableStruct));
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
        JSONObject supplement = tableBatchManager.captureTable(meta.getServiceId(), meta.getTableName());
        if (supplement == null)
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.metadata.physical_missing", meta.getTableName()));
        return TableStructureState.restore(meta, supplement, null);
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
        return TableDdlDefaults.normalizeDefaultBeforeInlineComment(ts.buildCreateTableSql(dbType));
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
        return tableBatchManager.makeAlterTableSqlList(databaseInfo, struct, pendingMetaTable);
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
        // 重建发布已完成：清除待重建标记（updateOrmConfigField 不更新 tableState 列）。
        if (!"S".equals(meta.getTableState())) {
            meta.setTableState("S");
            metaTableDao.updateObject(new String[]{"tableState"}, meta);
        }
        metaDataCache.evictTableInfo(meta.getTableId());
    }

    @Override
    public JSONObject previewPublish(String tableId) {
        return previewPublish(tableId, true);
    }

    /**
     * @param selfHeal 用户预览路径为 true：完全一致（无待发布 DDL 且元数据一致）时把
     *                 历史遗留的待发布状态自愈为已发布，用户无需空跑一次发布来翻状态。
     *                 发布执行路径（publishTable 重算指纹）必须传 false——发布中的状态
     *                 以发布结果为准（如索引证据陈旧须保持 W），预览不得有状态副作用。
     */
    private JSONObject previewPublish(String tableId, boolean selfHeal) {
        TableStruct draft = tableStructDao.getObjectById(tableId);
        if (draft == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.target_missing"));
        MetaTable meta = metaTableDao.getMetaTableByName(draft.getServiceId(), draft.getTableName());
        if (meta != null) meta = metaTableDao.getObjectWithReferences(meta.getTableId());
        SimpleTableInfo physical = metaDataManager.getRealTableWithColumns(draft.getServiceId(), draft.getTableName());
        // 正式元数据与真实表的存续必须一致，否则说明库被外部改动，须先反向工程；
        // 例外：物理表已被删除且元数据标记待重建（tableState=W）时，允许按新建发布重建。
        if (meta == null && physical != null || meta != null && physical == null && !"W".equals(meta.getTableState()))
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.physical_changed"));
        // 元数据必须先反映物理列结构，草稿只能在这个基准上发布；业务配置不参与物理比对。
        if (meta != null && physical != null && !TableStructureState.physical(meta).equals(TableStructureState.physical(physical)))
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.physical_changed"));
        List<String> sql = makePublishSqlList(tableId);
        // 自愈发生在指纹计算之前，预览与确认发布两次计算的指纹才一致。
        if (selfHeal && !"S".equals(draft.getPublishStatus()) && sql.isEmpty()
                && "S".equals(tableBatchManager.status(draft))) {
            tableStructDao.updatePublishStatus(tableId, "S");
            draft.setPublishStatus("S");
        }
        Map<String, Object> state = new LinkedHashMap<>();
        state.put("draft", draft); state.put("metadata", TableStructureState.snapshot(meta));
        JSONObject result = JSONObject.of("resourceId", draft.getServiceId(), "draftTableId", draft.getTableId(),
                "metadataTableId", meta == null ? null : meta.getTableId(), "tableName", draft.getTableName(),
                "fingerprint", TableStructureState.hash(state));
        result.put("sql", sql);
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
     * 独立事务记录发布尝试回执（REQUIRES_NEW）。同指纹且上一次尝试仍在进行中
     * （running）时拒绝并发重入；已完结的失败/未核实回执允许人工重试并覆盖
     * 更新——重放的安全性由 DDL 差异比对保证（结构已一致时重试是零 DDL 幂等操作），
     * 否则失败后表状态不变（指纹不变）将永远无法重试，只能手工清理回执。
     */
    private String beginPublishAttempt(String fingerprint, TableStruct struct, String user, String script) {
        org.springframework.transaction.support.TransactionTemplate template =
                new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        template.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        return template.execute(transaction -> {
            String id = fingerprint.substring(0, 32);
            TablePublishLog previous = metaPublishLogDao.getObjectById(id);
            if (previous != null && previous.getPublishComment() != null) {
                String state;
                try { state = JSON.parseObject(previous.getPublishComment()).getString("status"); }
                catch (Exception parseError) { state = null; }
                if ("running".equals(state)) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.metadata.publish_unverified"));
            }
            TablePublishLog log = previous == null ? new TablePublishLog() : previous;
            log.setPublishId(id); log.setTableId(struct.getTableId()); log.setServiceId(struct.getServiceId());
            log.setPublisher(user); log.setPublishTime(new Date()); log.setChangeScript(script);
            log.setPublishComment(JSONObject.of("status", "running", "fingerprint", fingerprint, "automaticRetryAllowed", false).toJSONString());
            metaPublishLogDao.mergeObject(log);
            return id;
        });
    }

    /** 独立事务写入发布结果（REQUIRES_NEW）：平台事务提交或回滚后结果不明时绝不自动重放。 */
    private void savePublishAttempt(String id, JSONObject receipt) {
        org.springframework.transaction.support.TransactionTemplate template =
                new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        template.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        template.executeWithoutResult(transaction -> {
            TablePublishLog log = metaPublishLogDao.getObjectById(id);
            log.setPublishComment(receipt.toJSONString());
            metaPublishLogDao.updateObject(new String[]{"publishComment"}, log);
        });
    }

    private void finishPublishAttempt(String attemptId, JSONObject execution) {
        JSONObject receipt = JSON.parseObject(execution.toJSONString());
        if (!org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive()) {
            savePublishAttempt(attemptId, receipt);
            return;
        }
        org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
            new org.springframework.transaction.support.TransactionSynchronization() {
                @Override public void afterCompletion(int status) {
                    if (status != STATUS_COMMITTED) {
                        receipt.put("status", "unknown");
                        receipt.put("automaticRetryAllowed", false);
                    }
                    savePublishAttempt(attemptId, receipt);
                }
            });
    }

    /**
     * 发布表结构，更新表结构的发布状态
     * @param struct TableStruct 表结构
     * @param recorder 操作者
     * @return 发布结果
     */

    @Override
    public ResponseData publishTable(TableStruct struct, UserInfo recorder) {
        // 发布定型：草稿标识符统一大写并落库。H2 等库对未加引号标识符按大写存储，
        // 回读元数据（大写）与草稿（小写）的大小写敏感比对永远不等，发布状态无法收敛。
        // 归一发生在指纹比对（publishReviewed）之后，不影响已确认的预览指纹。
        struct.normalizeIdentifiersToUppercase();
        struct.normalizeFieldTypes();
        tableStructDao.updateObject(new String[]{"tableName", "metadataJson"}, struct);
        // Never trust the cached N/W/S flag to authorize DDL or to skip drift checks.
        // 发布执行路径不做状态自愈：发布中的状态以发布结果为准（如索引证据陈旧须保持 W）。
        JSONObject reviewed = previewPublish(struct.getTableId(), false);
        DataService database = metaDataCache.getDataService(struct.getServiceId());
        MetaTable pending = struct.toTableInfo(database.getDBType());
        if (VIEW.equals(pending.getTableType())) struct.setViewSql(struct.extraViewSql());
        Pair<Integer, String> validation = VIEW.equals(pending.getTableType())
                ? GeneralDDLOperations.checkViewWellDefined(pending) : GeneralDDLOperations.checkTableWellDefined(pending);
        if (validation.getLeft() != 0) return ResponseData.makeErrorMessageWithData(validation.getRight(), validation.getLeft(), validation.getRight());
        List<String> sql = tableBatchManager.makeAlterTableSqlList(database, struct, pending);
        List<String> errors = new ArrayList<>();
        JSONObject execution = JSONObject.of("resourceId", struct.getServiceId(), "draftTableId", struct.getTableId(),
                "executed", new JSONArray(), "remaining", sql, "automaticRetryAllowed", false);
        String attemptId = beginPublishAttempt(reviewed.getString("fingerprint"), struct, recorder.getUserCode(), JSON.toJSONString(sql));
        execution.put("attemptId", attemptId);
        try {
            int completed = sql.isEmpty() ? 0 : TransactionHandler.executeInTransaction(DataSourceDescription.valueOf(database),
                    connection -> runDdlSql(sql, errors, connection));
            execution.put("executed", new ArrayList<>(sql.subList(0, completed)));
            execution.put("remaining", new ArrayList<>(sql.subList(completed, sql.size())));
            execution.put("errors", errors);
            if (errors.isEmpty() && struct.fetchIndexes() != null && !struct.fetchIndexes().isEmpty()) {
                // A DDL receipt alone does not prove the requested constraints are present.
                JSONObject physical = metaDataManager.verifyRealTable(struct.getServiceId(), struct.getTableName());
                if (!TableIndexPlanner.plan(struct, database.getDBType(), physical, true).isEmpty()) {
                    errors.add(I18nSupport.getMessage("error.611.index_evidence_unavailable"));
                }
            }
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
                JSONObject actual = tableBatchManager.captureTable(struct.getServiceId(), struct.getTableName());
                if (actual == null || actual.getString("viewSql") == null)
                    throw new IllegalStateException("View readback is incomplete");
                String actualSql = actual.getString("viewSql");
                struct.setViewSql(actualSql);
                struct.getMetadataJson().put("viewSql", actualSql);
                tableStructDao.updateObject(struct);
            }
            String status = tableBatchManager.status(struct);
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
            // Each table has its own platform transaction; a failed table is recorded and
            // skipped so the rest of the batch still publishes — failures can be retried
            // table by table after the causes are fixed.
            ResponseData result;
            try {
                result = publisher.getObject().publishReviewed(target.getString("draftTableId"), target.getString("fingerprint"), recorder);
            } catch (ObjectException error) {
                result = ResponseData.makeErrorMessageWithData(JSONObject.of("reason", error.getMessage()), 1, error.getMessage());
            }
            results.add(JSONObject.of("draftTableId", target.getString("draftTableId"), "result", result));
            if (result.getCode() == 0) success++;
        }
        return ResponseData.makeErrorMessageWithData(JSONObject.of("results", results, "successTables", success,
                "remainingTables", targets.size() - success), success == targets.size() ? 0 : 1,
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
                //新增列名统一大写，与既有草稿标识符风格对齐
                Object columnName = newCol.get("columnName");
                if (columnName instanceof String str && StringUtils.isNotBlank(str)) {
                    newCol.put("columnName", str.trim().toUpperCase(Locale.ROOT));
                }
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
