package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.resource.dao.MetaTableDao;
import net.locode.platform.resource.dao.MetaColumnDao;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.*;
import net.locode.platform.resource.utils.TableStructureState;
import org.springframework.beans.BeanWrapperImpl;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
@Transactional
public class TableBatchManager {
    @Autowired private MetaTableDao metadata;
    @Autowired private MetaColumnDao columns;
    @Autowired private TableStructDao drafts;
    @Autowired private MetaDataCache cache;
    @Autowired private TableBaselineManager tableBaselineManager;
    @Autowired private ApplicationResourcesManager resources;
    @Autowired private MetaDataManager metadataManager;

    private static final Set<String> TABLE_PROPS = Set.of("fulltextSearch", "writeOptLog", "deleteTagField", "checkVersionField", "accessType", "objectTitle", "tableLabelName", "tableComment");
    private static final Set<String> COLUMN_PROPS = Set.of("fieldLabelName", "columnComment", "accessType", "mandatory", "lazyFetch", "referenceType", "referenceData", "checkRuleId", "checkRuleParams", "autoCreateCondition", "autoCreateRule", "autoCreateParam", "sensitiveType");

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

    public JSONArray patchMetadata(JSONObject form, String user, boolean columnPatch) {
        List<MetaTable> tables = new ArrayList<>();
        for (String id : ids(form)) {
            MetaTable table = metadata.getObjectById(id);
            if (table == null) throw invalid("target_missing");
            tables.add(table);
        }
        for (MetaTable table : tables) resources.assertDataServicePower(table.getServiceId(), user);
        JSONObject patch = form.getJSONObject("props");
        if (patch == null || patch.isEmpty()) throw invalid("invalid_patch", "props");
        String columnName = columnPatch ? patch.getString("columnName") : null;
        if (columnPatch && (columnName == null || columnName.isBlank())) throw invalid("invalid_patch", "columnName");
        Set<String> allowed = columnPatch ? COLUMN_PROPS : TABLE_PROPS;
        for (String key : patch.keySet()) if (!(columnPatch && "columnName".equals(key)) && !allowed.contains(key)) throw invalid("invalid_patch", key);
        JSONArray result = new JSONArray();
        for (MetaTable original : tables) {
            metadata.listObjectsBySql("select * from F_META_TABLE where TABLE_ID = ? for update", new Object[]{original.getTableId()});
            MetaTable table = metadata.getObjectWithReferences(original.getTableId());
            JSONObject item = identity(table.getServiceId(), table.getTableId(), table.getTableName());
            if (columnPatch) {
                MetaColumn column = table.getColumns().stream().filter(c -> TableStructureState.key(c.getColumnName()).equals(TableStructureState.key(columnName))).findFirst().orElse(null);
                if (column == null) { skip(item, "column_missing"); result.add(item); continue; }
                applyPatch(column, patch, COLUMN_PROPS);
                // Full current record, not a default-initialized partial PO; validation runs before persistence.
                metadataManager.updateMetaColumnWithNullField(column);
            } else {
                applyPatch(table, patch, TABLE_PROPS);
                metadata.updateObject(patch.keySet().toArray(String[]::new), table);
                cache.evictTableInfo(table.getTableId());
            }
            TableStruct draft = drafts.getTableByName(table.getServiceId(), table.getTableName());
            if (draft != null) {
                draft = drafts.getObjectById(draft.getTableId());
                drafts.updatePublishStatus(draft.getTableId(), tableBaselineManager.status(draft));
            }
            item.put("status", "updated"); result.add(item);
        }
        return result;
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

    public JSONArray changeDraftColumns(JSONObject form, String user, boolean delete) {
        List<TableStruct> targets = new ArrayList<>();
        for (String id : ids(form)) {
            TableStruct table = drafts.getObjectById(id);
            if (table == null) throw invalid("target_missing");
            targets.add(table);
        }
        for (TableStruct target : targets) resources.assertDataServicePower(target.getServiceId(), user);
        String name = delete ? form.getString("columnName") : null;
        JSONObject columnsInput = form.getJSONObject("columns");
        JSONArray additions = delete ? null : columnsInput == null ? null : columnsInput.getJSONArray("columns");
        if (delete && (name == null || name.isBlank()) || !delete && (additions == null || additions.isEmpty())) throw invalid("invalid_patch", "columns");
        if (!delete) for (Object value : additions) {
            if (!(value instanceof JSONObject col) || TableStructureState.key(col.getString("columnName")).isEmpty()) throw invalid("invalid_patch", "columnName");
        }
        JSONArray results = new JSONArray();
        for (TableStruct selected : targets) {
            TableStruct table = drafts.lockById(selected.getTableId());
            if (table == null) throw invalid("target_missing");
            JSONObject metadataJson = table.getMetadataJson();
            if (metadataJson == null) { metadataJson = new JSONObject(); table.setMetadataJson(metadataJson); }
            JSONArray fields = metadataJson.getJSONArray("columns");
            if (fields == null) { fields = new JSONArray(); metadataJson.put("columns", fields); }
            JSONObject item = identity(table.getServiceId(), table.getTableId(), table.getTableName());
            int changed = 0, skipped = 0;
            if (delete) {
                int before = fields.size();
                fields.removeIf(c -> TableStructureState.key(((JSONObject)c).getString("columnName")).equals(TableStructureState.key(name)));
                changed = before - fields.size();
                if (changed == 0) { skipped = 1; skip(item, "column_missing"); }
            } else {
                Set<String> present = new HashSet<>();
                for (Object value : fields) present.add(TableStructureState.key(((JSONObject)value).getString("columnName")));
                for (Object value : additions) {
                    JSONObject col = (JSONObject)value;
                    if (present.add(TableStructureState.key(col.getString("columnName")))) { fields.add(JSON.parseObject(col.toJSONString())); changed++; }
                    else skipped++;
                }
                if (skipped > 0) { item.put("reason", "duplicate_column"); item.put("message", I18nSupport.getMessage("error.metadata.duplicate_column")); }
            }
            if (changed > 0) {
                table.setLastUpdator(user); table.setLastUpdateTime(new Date());
                table.setPublishStatus(tableBaselineManager.status(table)); drafts.updateObject(table);
            }
            item.put("changed", changed); item.put("skipped", skipped); item.put("status", changed > 0 ? "updated" : "skipped");
            results.add(item);
        }
        return results;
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
}
