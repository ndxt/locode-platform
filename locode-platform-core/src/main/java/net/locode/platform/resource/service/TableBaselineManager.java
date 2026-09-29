package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.ddl.DDLOperations;
import com.centit.support.database.ddl.GeneralDDLOperations;
import com.centit.support.database.utils.DBType;
import com.centit.support.database.utils.DDLUtils;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.*;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.utils.JdbcTableVerification;
import net.locode.platform.resource.utils.TableBaselineReader;
import net.locode.platform.resource.utils.TableDdlDefaults;
import net.locode.platform.resource.utils.TableIndexPlanner;
import net.locode.platform.resource.utils.TableStructureState;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.*;

/**
 * 实时结构采集与对比：反向工程、撤销变更与发布状态计算共用的唯一基准。
 * 每次操作时从真实数据库现读现用，不持久化任何快照；
 * 待发布 DDL 清单（{@link #makeAlterTableSqlList}）为空即视为没有变化。
 */
@Service
@Transactional
public class TableBaselineManager {
    private static final String VIEW = "V";

    @Autowired private MetaTableDao metaTableDao;
    @Autowired private TableStructDao draftDao;
    @Autowired private MetaDataCache cache;
    @Autowired private ApplicationResourcesManager resources;

    /** 单表实时采集；表不存在时返回 null，结构无法完整读取时抛出异常。 */
    public JSONObject captureTable(String resourceId, String tableName) {
        DataService resource = cache.getDataService(resourceId);
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(resource)) {
            String schema = schemaOf(resource);
            String tableType = TableBaselineReader.tableType(connection, schema, tableName);
            if (tableType == null) return null;
            JSONObject supplement = TableBaselineReader.read(connection, schema, tableName, tableType);
            connection.commit();
            return supplement;
        } catch (SQLException e) {
            throw new ObjectException(I18nSupport.getMessage("error.metadata.baseline_capture", e.getMessage()), e);
        }
    }

    public void confirmMissing(String resourceId, List<MetaTable> missing) {
        if (missing == null || missing.isEmpty()) return;
        DataService resource = cache.getDataService(resourceId);
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(resource)) {
            String schema = schemaOf(resource);
            for (MetaTable table : missing) TableBaselineReader.assertTableAbsent(connection, schema, table.getTableName());
        } catch (SQLException error) {
            throw new ObjectException(I18nSupport.getMessage("error.metadata.baseline_capture", error.getMessage()));
        }
    }

    /** 反向工程收尾：重算相关草稿的发布状态。 */
    public void record(String resourceId, String[] selectedNames) {
        Set<String> selected = selectedNames == null ? null : new HashSet<>();
        if (selected != null) for (String name : selectedNames) selected.add(TableStructureState.key(name));
        for (TableStruct shallow : draftDao.listObjectsByProperties(Map.of("serviceId", resourceId))) {
            if (selected == null || selected.contains(TableStructureState.key(shallow.getTableName()))) {
                TableStruct draft = draftDao.lockById(shallow.getTableId());
                draftDao.updatePublishStatus(draft.getTableId(), status(draft));
            }
        }
    }

    public void refreshDraftStatus(String metadataId) {
        MetaTable meta = metaTableDao.getObjectById(metadataId);
        if (meta == null) return;
        TableStruct draft = draftDao.getTableByName(meta.getServiceId(), meta.getTableName());
        if (draft != null) {
            draft = draftDao.getObjectById(draft.getTableId());
            draftDao.updatePublishStatus(draft.getTableId(), status(draft));
        }
    }

    /** 复用待发布 DDL 判据对比草稿与元数据及真实结构；表不存在或证据不可读时保守计为 W，不阻塞草稿编辑。 */
    public String status(TableStruct draft) {
        MetaTable meta = metaTableDao.getMetaTableByName(draft.getServiceId(), draft.getTableName());
        if (meta == null) return "N";
        try {
            return status(draft, metaTableDao.getObjectWithReferences(meta.getTableId()));
        } catch (ObjectException error) {
            return "W";
        }
    }

    private String status(TableStruct draft, MetaTable meta) {
        if (!tableExists(draft.getServiceId(), draft.getTableName())) return "W";
        DataService database = cache.getDataService(draft.getServiceId());
        MetaTable pending = draft.toTableInfo(database.getDBType());
        boolean noPendingDdl = makeAlterTableSqlList(database, draft, pending).isEmpty();
        // DDL 看不见的回写面（展示属性、ORM 配置、关系）单独比对元数据。
        boolean sameMetadata = TableStructureState.hash(TableStructureState.canonical(pending, null))
                .equals(TableStructureState.hash(TableStructureState.canonical(meta, null)));
        return noPendingDdl && sameMetadata ? "S" : "W";
    }

    /** 待发布 DDL 清单：列与默认值差异、索引规划与现存视图定义对比；空 = 无待发布变更。 */
    public List<String> makeAlterTableSqlList(DataService databaseInfo, TableStruct struct, MetaTable pendingMetaTable) {
        MetaTable metaTable = metaTableDao.getMetaTableByName(struct.getServiceId(), pendingMetaTable.getTableName());
        if (metaTable != null) {
            metaTable = metaTableDao.fetchObjectReferences(metaTable);
        }
        DBType dbType = databaseInfo.getDBType();
        DDLOperations ddlOpt = TableDdlDefaults.wrap(GeneralDDLOperations.createDDLOperations(dbType));
        List<String> sqlList;
        if (VIEW.equals(struct.getTableType())) {
            sqlList = new ArrayList<>();
            if (StringUtils.isBlank(struct.extraViewSql()))
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.view_sql_not_defined", struct.getTableName()));
            // 与库里现存视图定义实时对比，一致则无需 DDL。
            String currentViewSql = null;
            if (metaTable != null) {
                JSONObject actual = captureTable(struct.getServiceId(), struct.getTableName());
                if (actual != null) currentViewSql = actual.getString("viewSql");
            }
            if (!StringUtils.trimToEmpty(struct.extraViewSql()).equals(StringUtils.trimToEmpty(currentViewSql)))
                sqlList.add(ddlOpt.makeCreateViewSql(struct.extraViewSql(), pendingMetaTable.getTableName()));
        } else {
            sqlList = DDLUtils.makeAlterTableSqlList(pendingMetaTable, metaTable, dbType, ddlOpt);
            TableDdlDefaults.appendChangeSqls(sqlList, pendingMetaTable, metaTable, ddlOpt);
        }
        if (struct.fetchIndexes() != null && !struct.fetchIndexes().isEmpty()) {
            JSONObject physical = metaTable == null ? null
                    : verifyIndexEvidence(struct.getServiceId(), struct.getTableName());
            sqlList.addAll(TableIndexPlanner.plan(struct, dbType, physical, metaTable != null));
        }
        return sqlList;
    }

    /** 物理索引证据：与发布回读同一严格 JDBC 读取。 */
    private JSONObject verifyIndexEvidence(String resourceId, String tableName) {
        DataService resource = cache.getDataService(resourceId);
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(resource)) {
            String schema = resource.getExtProps() == null ? null : resource.getExtProps().getString("schema");
            if ((schema == null || schema.isBlank()) && resource.getDatabaseUrl().toLowerCase(Locale.ROOT).contains("oracle"))
                schema = resource.getUsername().toUpperCase(Locale.ROOT);
            if (schema == null || schema.isBlank()) schema = connection.getSchema();
            JSONObject result = JdbcTableVerification.read(connection, schema, tableName);
            if (!connection.getAutoCommit()) connection.commit();
            return result;
        } catch (SQLException e) {
            throw new ObjectException(ObjectException.DATABASE_OPERATE_EXCEPTION,
                    I18nSupport.getMessage("error.500.table_verification_failed", tableName), e);
        }
    }

    /** 表或视图是否仍存在于真实数据库；仅探测身份，不读取结构。 */
    private boolean tableExists(String resourceId, String tableName) {
        DataService resource = cache.getDataService(resourceId);
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(resource)) {
            return TableBaselineReader.tableType(connection, schemaOf(resource), tableName) != null;
        } catch (SQLException e) {
            throw new ObjectException(I18nSupport.getMessage("error.metadata.baseline_capture", e.getMessage()), e);
        }
    }

    private record Target(String resourceId, TableStruct draft, MetaTable meta) { }

    private List<Target> resolve(JSONArray targets, String user, boolean lock) {
        if (targets == null || targets.isEmpty() || targets.size() > 100) throw invalid("targets_required");
        // Authorize every supplied resource before reading bodies or writing any target.
        Set<String> authorized = new HashSet<>();
        for (Object value : targets) {
            if (!(value instanceof JSONObject ref)) throw invalid("targets_required");
            String resource = ref.getString("resourceId");
            if (resource == null || resource.isBlank()) throw invalid("targets_required");
            if (authorized.add(resource)) resources.assertDataServicePower(resource, user);
        }
        List<Target> resolved = new ArrayList<>();
        Set<String> identities = new HashSet<>();
        // Stable ordering also avoids cross-batch row lock inversions.
        List<JSONObject> ordered = new ArrayList<>();
        for (Object item : targets) ordered.add((JSONObject) item);
        ordered.sort(Comparator.comparing(r -> r.getString("resourceId") + ":" + r.getString("draftTableId") + ":" + r.getString("metadataTableId")));
        for (JSONObject ref : ordered) {
            String resource = ref.getString("resourceId");
            String draftId = ref.getString("draftTableId"), metaId = ref.getString("metadataTableId");
            if (draftId == null && metaId == null) throw invalid("targets_required");
            TableStruct draft = draftId == null ? null : draftDao.getObjectById(draftId);
            MetaTable meta = metaId == null ? null : metaTableDao.getObjectWithReferences(metaId);
            if ((draftId != null && draft == null) || (metaId != null && meta == null)) throw invalid("target_missing");
            if (draft != null && !resource.equals(draft.getServiceId()) || meta != null && !resource.equals(meta.getServiceId()))
                throw invalid("identity_mismatch");
            if (meta == null && draft != null) meta = metaTableDao.getMetaTableByName(resource, draft.getTableName());
            if (draft == null && meta != null) draft = draftDao.getTableByName(resource, meta.getTableName());
            if (meta != null && draft != null && !TableStructureState.key(meta.getTableName()).equals(TableStructureState.key(draft.getTableName())))
                throw invalid("identity_mismatch");
            String name = draft != null ? draft.getTableName() : meta.getTableName();
            if (!identities.add(resource + ":" + TableStructureState.key(name))) throw invalid("ambiguous", resource, name);
            if (meta != null) {
                if (lock) metaTableDao.listObjectsBySql("select * from F_META_TABLE where TABLE_ID = ? for update", new Object[]{meta.getTableId()});
                meta = metaTableDao.getObjectWithReferences(meta.getTableId());
            }
            if (draft != null) draft = lock ? draftDao.lockById(draft.getTableId()) : draftDao.getObjectById(draft.getTableId());
            resolved.add(new Target(resource, draft, meta));
        }
        return resolved;
    }

    private JSONObject describe(Target target) {
        JSONObject result = new JSONObject();
        result.put("resourceId", target.resourceId());
        result.put("draftTableId", target.draft() == null ? null : target.draft().getTableId());
        result.put("metadataTableId", target.meta() == null ? null : target.meta().getTableId());
        result.put("tableName", target.draft() != null ? target.draft().getTableName() : target.meta().getTableName());
        JSONObject supplement = null;
        String reason = null;
        if (target.meta() == null) {
            reason = "draft_only";
        } else {
            try {
                supplement = captureTable(target.resourceId(), target.meta().getTableName());
            } catch (ObjectException error) {
                reason = "physical_unreadable";
            }
            if (reason == null && supplement == null) reason = "physical_missing";
        }
        result.put("reason", reason);
        result.put("canRevert", reason == null);
        if (reason != null) result.put("message", I18nSupport.getMessage("error.metadata." + reason));
        Map<String, Object> state = new LinkedHashMap<>();
        state.put("resourceId", target.resourceId()); state.put("draft", target.draft());
        state.put("metadata", TableStructureState.snapshot(target.meta())); state.put("baseline", supplement);
        result.put("fingerprint", TableStructureState.hash(state));
        if (reason == null) {
            JSONObject before = target.draft() == null ? new JSONObject() : TableStructureState.canonical(
                    target.draft().toTableInfo(cache.getDataService(target.resourceId()).getDBType()), TableStructureState.draftSupplement(target.draft()));
            JSONObject after = TableStructureState.canonical(target.meta(), supplement);
            List<String> changed = new ArrayList<>();
            Set<String> fields = new TreeSet<>(before.keySet()); fields.addAll(after.keySet());
            for (String key : fields) if (!TableStructureState.hash(before.get(key)).equals(TableStructureState.hash(after.get(key)))) changed.add(key);
            result.put("changedFields", changed);
            result.put("before", before); result.put("after", after);
        }
        return result;
    }

    public JSONArray previewRevert(JSONArray targets, String user) {
        JSONArray result = new JSONArray();
        for (Target target : resolve(targets, user, false)) result.add(describe(target));
        return result;
    }

    public JSONArray revert(JSONArray targets, String user) {
        List<Target> resolved = resolve(targets, user, true);
        Map<String, String> expected = new HashMap<>();
        for (Object value : targets) {
            JSONObject ref = (JSONObject)value;
            String id = ref.getString("draftTableId") != null ? "d:" + ref.getString("draftTableId") : "m:" + ref.getString("metadataTableId");
            expected.put(ref.getString("resourceId") + ":" + id, ref.getString("fingerprint"));
        }
        JSONArray result = new JSONArray();
        // Validate the entire batch before restoring any draft.
        for (Target target : resolved) {
            JSONObject item = describe(target);
            String id = target.draft() != null ? "d:" + target.draft().getTableId() : "m:" + target.meta().getTableId();
            String fingerprint = expected.get(target.resourceId() + ":" + id);
            if (!Objects.equals(item.getString("fingerprint"), fingerprint)) throw invalid("preview_expired");
            result.add(item);
        }
        for (int i = 0; i < resolved.size(); i++) {
            Target target = resolved.get(i);
            JSONObject item = result.getJSONObject(i);
            if (!item.getBooleanValue("canRevert")) { item.put("status", "skipped"); continue; }
            JSONObject supplement = captureTable(target.resourceId(), target.meta().getTableName());
            if (supplement == null) {
                item.put("status", "skipped"); item.put("reason", "physical_missing");
                item.put("message", I18nSupport.getMessage("error.metadata.physical_missing"));
                continue;
            }
            TableStruct restored = TableStructureState.restore(target.meta(), supplement, target.draft());
            restored.setLastUpdator(user); restored.setLastUpdateTime(new Date());
            if (target.draft() == null) draftDao.saveNewObject(restored); else draftDao.updateObjectWithNullField(restored, true);
            item.put("draftTableId", restored.getTableId()); item.put("status", "reverted");
        }
        return result;
    }

    private static String schemaOf(DataService resource) {
        String schema = resource.getExtProps() == null ? null : resource.getExtProps().getString("schema");
        if ((schema == null || schema.isBlank()) && resource.getDatabaseUrl().toLowerCase(Locale.ROOT).contains("oracle"))
            schema = resource.getUsername().toUpperCase(Locale.ROOT);
        return schema;
    }

    private static ObjectException invalid(String reason, Object... args) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata." + reason, args));
    }
}
