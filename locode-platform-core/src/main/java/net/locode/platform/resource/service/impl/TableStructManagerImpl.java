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

    @Autowired
    private net.locode.platform.resource.service.ProjectResourceWriteManager projectResourceWrites;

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
    public void updateTableStruct(TableStruct tableStruct, String expectedFingerprint) {
        TableStruct original = tableStructDao.lockById(tableStruct.getTableId());
        if (original == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.metadata.target_missing"));
        if (!StringUtils.equals(original.getDraftFingerprint(), expectedFingerprint))
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.metadata.draft_conflict"));
        tableStruct.normalizeIdentifiersToUppercase();
        boolean identityChanged = !StringUtils.equalsIgnoreCase(original.getTableName(), tableStruct.getTableName())
                || !StringUtils.equals(original.getServiceId(), tableStruct.getServiceId());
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
            dbStruct = original;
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
        return tableStruct;
    }

    @Override
    public TableStruct updateFromSql(TableStruct tableStruct){
        String createSql = tableStruct.extraCreateSql();
        if(StringUtils.isBlank(createSql)){
            return tableStruct;
        }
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
            table.addColumn(col);
        }
        tableStruct.setTableColumns(table.getColumns());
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
        struct.normalizeFieldTypes();
        MetaTable pendingMetaTable = struct.toTableInfo(databaseInfo.getDBType());
        return tableBatchManager.makeAlterTableSqlList(databaseInfo, struct, pendingMetaTable);
    }

    /**
     * 将表结构同步到元数据中
     * @param pendingTable 表结构中的字段信息
     */
    private void savePendingToMeta(MetaTable pendingTable) {
        MetaTable meta = metaTableDao.getMetaTableByName(pendingTable.getServiceId(), pendingTable.getTableName());
        if (meta == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.target_missing"));
        pendingTable.setTableId(meta.getTableId());
        if (pendingTable.getColumns() != null) for (MetaColumn column : pendingTable.getColumns()) column.setTableId(meta.getTableId());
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
        TableStruct draft = tableStructDao.getObjectById(tableId);
        if (draft == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.target_missing"));
        draft.normalizeFieldTypes();
        MetaTable meta = metaTableDao.getMetaTableByName(draft.getServiceId(), draft.getTableName());
        if (meta != null) meta = metaTableDao.getObjectWithReferences(meta.getTableId());
        SimpleTableInfo physical = metaDataManager.getRealTableWithColumns(draft.getServiceId(), draft.getTableName());
        // 已存在物理表却没有正式元数据时，仍须先反向工程建立发布基准。
        if (meta == null && physical != null)
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.physical_changed"));
        // 元数据必须先反映物理列结构，草稿只能在这个基准上发布；业务配置不参与物理比对。
        DataService database = metaDataCache.getDataService(draft.getServiceId());
        DBType dbType = database.getDBType();
        if (meta != null && physical != null && !TableStructureState.physical(meta, dbType).equals(TableStructureState.physical(physical, dbType)))
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.physical_changed"));
        // 缺表直接按已保存草稿规划重建；规划器严格确认缺失，不写入 W/N，也不重复探测已读存在性。
        JSONObject supplement = physical == null ? null : tableBatchManager.captureTable(draft.getServiceId(), draft.getTableName());
        List<String> sql;
        try {
            sql = tableBatchManager.makeAlterTableSqlList(database, draft, draft.toTableInfo(dbType), physical != null, supplement);
        } catch (UnsupportedOperationException error) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.metadata.publish_unsupported", draft.getTableName(), error.getMessage()), error);
        }
        Map<String, Object> state = new LinkedHashMap<>();
        state.put("draft", draft); state.put("metadata", TableStructureState.snapshot(meta));
        // 已支持的索引/视图仍按现有规则规划；预览后实时定义变化必须重新确认。
        state.put("physicalSupplement", supplement);
        state.put("sql", sql);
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
    public JSONArray listPublishAttempts(String tableId) {
        TableStruct draft = tableStructDao.getObjectById(tableId);
        if (draft == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.target_missing"));
        JSONArray result = new JSONArray();
        for (TablePublishLog attempt : metaPublishLogDao.listTableAttempts(tableId)) {
            if (!draft.getServiceId().equals(attempt.getServiceId())) continue;
            JSONObject receipt = JSON.parseObject(attempt.getPublishComment());
            if (receipt == null || "published".equals(receipt.getString("status")) || "reconciled".equals(receipt.getString("status"))) continue;
            result.add(JSONObject.of("attemptId", attempt.getPublishId(), "status", receipt.getString("status"),
                    "receiptFingerprint", TableStructureState.hash(receipt), "publishTime", attempt.getPublishTime(),
                    "draftTableId", tableId, "tableName", draft.getTableName(), "resourceId", draft.getServiceId()));
        }
        return result;
    }

    /** Reconcile a durable receipt against physical readback; never replay DDL or claim a publication succeeded. */
    @Override
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    public JSONObject reconcilePublishAttempt(String tableId, String attemptId, String receiptFingerprint,
            Map<String, String> expectedGenerations, UserInfo recorder) {
        if (receiptFingerprint == null || !receiptFingerprint.matches("[0-9a-f]{64}"))
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.review_required"));
        var target = projectResourceWrites.resolve(Set.of(), List.of(tableId), List.of(), List.of());
        var transaction = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        transaction.setTimeout(90);
        return transaction.execute(status -> projectResourceWrites.execute(target, expectedGenerations, recorder, () -> {
            TableStruct draft = tableStructDao.lockById(tableId);
            TablePublishLog attempt = metaPublishLogDao.lockAttempt(attemptId);
            if (draft == null || attempt == null || !tableId.equals(attempt.getTableId())
                    || !draft.getServiceId().equals(attempt.getServiceId()))
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.target_missing"));
            JSONObject before = JSON.parseObject(attempt.getPublishComment());
            if (before != null && "reconciled".equals(before.getString("status"))
                    && receiptFingerprint.equals(before.getString("previousReceiptFingerprint"))) return before;
            if (before == null || !receiptFingerprint.equals(TableStructureState.hash(before))
                    || !Set.of("running", "unknown", "unverified", "failed").contains(before.getString("status")))
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.preview_expired"));
            // The same application/resource locks serialize this read with any active publisher.
            SimpleTableInfo physical = metaDataManager.getRealTableWithColumns(draft.getServiceId(), draft.getTableName());
            MetaTable meta = metaTableDao.getMetaTableByName(draft.getServiceId(), draft.getTableName());
            if (meta != null) meta = metaTableDao.getObjectWithReferences(meta.getTableId());
            DBType dbType = metaDataCache.getDataService(draft.getServiceId()).getDBType();
            boolean aligned = physical == null ? meta == null
                    : meta != null && TableStructureState.physical(meta, dbType).equals(TableStructureState.physical(physical, dbType));
            JSONObject receipt = new JSONObject(before);
            receipt.put("status", "reconciled"); receipt.put("automaticRetryAllowed", false);
            receipt.put("previousStatus", before.getString("status"));
            receipt.put("previousReceiptFingerprint", receiptFingerprint);
            receipt.put("reconciledBy", recorder.getUserCode()); receipt.put("reconciledAt", new Date().getTime());
            receipt.put("physicalExists", physical != null);
            receipt.put("physicalDigest", TableStructureState.hash(physical == null ? new JSONObject() : TableStructureState.physical(physical, dbType)));
            receipt.put("nextAction", aligned ? "PREVIEW_PUBLISH" : "SYNC_METADATA_AND_PREVIEW");
            attempt.setPublishComment(receipt.toJSONString());
            metaPublishLogDao.updateObject(new String[]{"publishComment"}, attempt);
            return receipt;
        }));
    }

    @Override
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    public ResponseData publishReviewed(String tableId, String fingerprint, Map<String, String> expectedGenerations, UserInfo recorder) {
        var target = projectResourceWrites.resolve(Set.of(), List.of(tableId), List.of(), List.of());
        try {
            var template = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
            template.setTimeout(90);
            return template.execute(transaction -> {
                return projectResourceWrites.execute(target, expectedGenerations, recorder, () -> {
                TableStruct draft = tableStructDao.lockById(tableId);
                JSONObject current = previewPublish(tableId);
                if (fingerprint == null || !fingerprint.equals(current.getString("fingerprint")))
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.preview_expired"));
                return publishTable(draft, recorder);
                });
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
            try (java.sql.Statement statement = conn.createStatement()) {
                statement.setQueryTimeout(60);
                statement.execute(sql);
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
    private String beginPublishAttempt(String fingerprint, TableStruct struct, String user, String script, String executionId) {
        org.springframework.transaction.support.TransactionTemplate template =
                new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        template.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        template.setTimeout(30);
        return template.execute(transaction -> {
            String id = fingerprint.substring(0, 32);
            TablePublishLog previous = metaPublishLogDao.lockAttempt(id);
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
            log.setPublishComment(JSONObject.of("status", "running", "fingerprint", fingerprint, "executionId", executionId, "automaticRetryAllowed", false).toJSONString());
            metaPublishLogDao.mergeObject(log);
            return id;
        });
    }

    /** 独立事务写入发布结果（REQUIRES_NEW）：平台事务提交或回滚后结果不明时绝不自动重放。 */
    private void savePublishAttempt(String id, JSONObject receipt) {
        org.springframework.transaction.support.TransactionTemplate template =
                new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        template.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        template.setTimeout(30);
        template.executeWithoutResult(transaction -> {
            TablePublishLog log = metaPublishLogDao.lockAttempt(id);
            if (log == null) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata.target_missing"));
            JSONObject current = JSON.parseObject(log.getPublishComment());
            // An old afterCompletion callback must not overwrite a reconciled receipt or a newer execution of the same preview.
            if (current == null || !"running".equals(current.getString("status")) || receipt.getString("executionId") == null
                    || !receipt.getString("executionId").equals(current.getString("executionId"))) return;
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
        JSONObject reviewed = previewPublish(struct.getTableId());
        DataService database = metaDataCache.getDataService(struct.getServiceId());
        MetaTable pending = struct.toTableInfo(database.getDBType());
        if (VIEW.equals(pending.getTableType())) struct.setViewSql(struct.extraViewSql());
        Pair<Integer, String> validation = validatePhysicalDefinition(pending, database.getDBType());
        if (validation.getLeft() != 0) return ResponseData.makeErrorMessageWithData(validation.getRight(), validation.getLeft(), validation.getRight());
        List<String> sql = reviewed.getJSONArray("sql").toJavaList(String.class);
        List<String> errors = new ArrayList<>();
        JSONObject execution = JSONObject.of("resourceId", struct.getServiceId(), "draftTableId", struct.getTableId(),
                "executed", new JSONArray(), "remaining", sql, "automaticRetryAllowed", false,
                "executionId", com.centit.support.algorithm.UuidOpt.getUuidAsString22());
        String attemptId = beginPublishAttempt(reviewed.getString("fingerprint"), struct, recorder.getUserCode(), JSON.toJSONString(sql), execution.getString("executionId"));
        execution.put("attemptId", attemptId);
        execution.put("keyless", !VIEW.equals(pending.getTableType()) && !pending.hasParmaryKey());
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
            savePendingToMeta(pending);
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
            if (struct.getPublishStatusCheckError() != null)
                execution.put("publishStatusCheckError", struct.getPublishStatusCheckError());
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

    /** PostgreSQL permits keyless physical tables. Do not invent a key for imported metadata;
     * row-addressed ORM operations continue to require their normal primary-key checks. */
    static Pair<Integer, String> validatePhysicalDefinition(MetaTable table, DBType type) {
        if (VIEW.equals(table.getTableType())) return GeneralDDLOperations.checkViewWellDefined(table);
        Pair<Integer, String> result = GeneralDDLOperations.checkTableWellDefined(table);
        // -4 is the dependency's missing-PK result, after identifier and column checks.
        if (type == DBType.PostgreSql && result.getLeft() == -4 && !table.hasParmaryKey())
            return Pair.of(0, "OK");
        return result;
    }

    @Autowired
    private org.springframework.beans.factory.ObjectProvider<TableStructManager> publisher;

    @Override
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    public ResponseData publishDatabaseTables(String databaseId, JSONArray targets, Map<String, String> expectedGenerations, UserInfo recorder) {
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
                result = publisher.getObject().publishReviewed(target.getString("draftTableId"), target.getString("fingerprint"), expectedGenerations, recorder);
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

}
