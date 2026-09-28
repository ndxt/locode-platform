package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.metadata.SimpleTableInfo;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.dao.MetaTableBaselineDao;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.*;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.utils.TableBaselineReader;
import net.locode.platform.resource.utils.TableStructureState;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.*;

/** Formal supplementary structure. Deliberately absent from runtime metadata cache reads. */
@Service
@Transactional
public class TableBaselineManager {
    @Autowired private MetaTableBaselineDao baselineDao;
    @Autowired private MetaTableDao metaTableDao;
    @Autowired private TableStructDao draftDao;
    @Autowired private MetaDataCache cache;
    @Autowired private ApplicationResourcesManager resources;

    public Map<String, JSONObject> capture(String resourceId, List<SimpleTableInfo> tables) {
        DataService resource = cache.getDataService(resourceId);
        Map<String, JSONObject> result = new LinkedHashMap<>();
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(resource)) {
            String schema = resource.getExtProps() == null ? null : resource.getExtProps().getString("schema");
            if ((schema == null || schema.isBlank()) && resource.getDatabaseUrl().toLowerCase(Locale.ROOT).contains("oracle"))
                schema = resource.getUsername().toUpperCase(Locale.ROOT);
            for (SimpleTableInfo table : tables) {
                String key = TableStructureState.key(table.getTableName());
                if (result.containsKey(key)) throw invalid("ambiguous", resourceId, table.getTableName());
                JSONObject supplement = TableBaselineReader.read(connection, schema, table.getTableName(), table.getTableType());
                supplement.put("physicalHash", TableStructureState.hash(TableStructureState.physical(table)));
                result.put(key, supplement);
            }
            connection.commit();
        } catch (SQLException e) {
            throw new ObjectException(I18nSupport.getMessage("error.metadata.baseline_capture", e.getMessage()), e);
        }
        return result;
    }

    public void confirmMissing(String resourceId, List<MetaTable> missing) {
        if (missing == null || missing.isEmpty()) return;
        DataService resource = cache.getDataService(resourceId);
        try (Connection connection = AbstractDBConnectPools.getDbcpConnect(resource)) {
            String schema = resource.getExtProps() == null ? null : resource.getExtProps().getString("schema");
            for (MetaTable table : missing) TableBaselineReader.assertTableAbsent(connection, schema, table.getTableName());
        } catch (SQLException error) {
            throw new ObjectException(I18nSupport.getMessage("error.metadata.baseline_capture", error.getMessage()), error);
        }
    }

    public void record(String resourceId, String user, Map<String, JSONObject> captured, String[] selectedNames) {
        for (var item : captured.entrySet()) {
            MetaTable meta = metaTableDao.getMetaTableByName(resourceId, item.getKey());
            if (meta == null) throw invalid("target_missing");
            MetaTableBaseline baseline = new MetaTableBaseline();
            baseline.setTableId(meta.getTableId()); baseline.setServiceId(resourceId);
            baseline.setTableName(meta.getTableName()); baseline.setBaselineJson(item.getValue());
            baseline.setBaselineHash(TableStructureState.hash(item.getValue()));
            baseline.setCaptureTime(new Date()); baseline.setCaptureUser(user);
            baselineDao.mergeObject(baseline);
        }
        Set<String> selected = selectedNames == null ? null : new HashSet<>();
        if (selected != null) for (String name : selectedNames) selected.add(TableStructureState.key(name));
        for (TableStruct shallow : draftDao.listObjectsByProperties(Map.of("serviceId", resourceId))) {
            if (selected == null || selected.contains(TableStructureState.key(shallow.getTableName()))) {
                TableStruct draft = draftDao.lockById(shallow.getTableId());
                draftDao.updatePublishStatus(draft.getTableId(), status(draft));
            }
        }
    }

    public void remove(MetaTable table) { baselineDao.deleteObjectById(table.getTableId()); }

    public MetaTableBaseline get(String metadataTableId) { return baselineDao.getObjectById(metadataTableId); }

    public String status(TableStruct draft) {
        MetaTable meta = metaTableDao.getMetaTableByName(draft.getServiceId(), draft.getTableName());
        if (meta == null) return "N";
        meta = metaTableDao.getObjectWithReferences(meta.getTableId());
        return TableStructureState.status(draft, meta, get(meta.getTableId()), cache.getDataService(draft.getServiceId()).getDBType());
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

    private record Target(String resourceId, TableStruct draft, MetaTable meta, MetaTableBaseline baseline) { }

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
            MetaTableBaseline baseline = meta == null ? null : get(meta.getTableId());
            resolved.add(new Target(resource, draft, meta, baseline));
        }
        return resolved;
    }

    private JSONObject describe(Target target) {
        JSONObject result = new JSONObject();
        result.put("resourceId", target.resourceId());
        result.put("draftTableId", target.draft() == null ? null : target.draft().getTableId());
        result.put("metadataTableId", target.meta() == null ? null : target.meta().getTableId());
        result.put("tableName", target.draft() != null ? target.draft().getTableName() : target.meta().getTableName());
        String reason = target.meta() == null ? "draft_only" : !TableStructureState.complete(target.meta(), target.baseline()) ? "baseline_missing" : null;
        result.put("reason", reason);
        result.put("canRevert", reason == null);
        if (reason != null) result.put("message", I18nSupport.getMessage("error.metadata." + reason));
        Map<String, Object> state = new LinkedHashMap<>();
        state.put("resourceId", target.resourceId()); state.put("draft", target.draft());
        state.put("metadata", TableStructureState.snapshot(target.meta())); state.put("baseline", target.baseline());
        result.put("fingerprint", TableStructureState.hash(state));
        if (reason == null) {
            JSONObject before = target.draft() == null ? new JSONObject() : TableStructureState.canonical(
                    target.draft().toTableInfo(cache.getDataService(target.resourceId()).getDBType()), TableStructureState.draftSupplement(target.draft()));
            JSONObject after = TableStructureState.canonical(target.meta(), target.baseline().getBaselineJson());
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
            TableStruct restored = TableStructureState.restore(target.meta(), target.baseline(), target.draft());
            restored.setLastUpdator(user); restored.setLastUpdateTime(new Date());
            if (target.draft() == null) draftDao.saveNewObject(restored); else draftDao.updateObjectWithNullField(restored, true);
            item.put("draftTableId", restored.getTableId()); item.put("status", "reverted");
        }
        return result;
    }

    private static ObjectException invalid(String reason, Object... args) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.metadata." + reason, args));
    }
}
