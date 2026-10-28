package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.database.utils.FieldType;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;

import java.util.List;

/** Pure metadata-to-design conversion shared by module import and released-version restore. */
public final class ProjectMetadataDraftProjection {
    private ProjectMetadataDraftProjection() { }

    public static TableStruct draft(JSONObject nativeMetaTableBody, String targetServiceId,
                                    String targetDraftId, String sourceId) {
        return draft(nativeMetaTableBody, targetServiceId, targetDraftId, sourceId, false);
    }

    /** Import preserves unknown native types as editable source facts; publication owns executable DDL validation. */
    public static TableStruct draftForImport(JSONObject nativeMetaTableBody, String targetServiceId,
                                             String targetDraftId, String sourceId) {
        return draft(nativeMetaTableBody, targetServiceId, targetDraftId, sourceId, true);
    }

    private static TableStruct draft(JSONObject nativeMetaTableBody, String targetServiceId,
                                      String targetDraftId, String sourceId, boolean preserveUnknownTypes) {
        if (nativeMetaTableBody == null || targetServiceId == null || targetServiceId.isBlank()
                || targetDraftId == null || targetDraftId.isBlank()) throw new IllegalArgumentException("Metadata and target draft identity are required");
        MetaTable metadata = JSON.parseObject(nativeMetaTableBody.toJSONString()).toJavaObject(MetaTable.class);
        TableStruct draft = new TableStruct();
        draft.copyMetaTable(metadata);
        draft.setTableId(targetDraftId);
        draft.setServiceId(targetServiceId);
        draft.setSourceId(sourceId == null ? targetDraftId : sourceId);
        draft.setPublishStatus("N");
        draft.setLastUpdator(null);
        draft.setLastUpdateTime(null);
        JSONObject orm = draft.getMetadataJson().getJSONObject("orm");
        if (orm != null) {
            // A derived design has no claim on the source published row or its publication receipt.
            for (String field : List.of("tableId", "serviceId", "sourceId", "lastUpdator", "lastUpdateTime", "tableState", "tableSummary")) orm.remove(field);
        }
        JSONArray columns = draft.getMetadataJson().getJSONArray("columns");
        if (columns != null) for (Object value : columns) {
            JSONObject column = (JSONObject) value;
            for (String field : List.of("tableId", "sourceId", "lastUpdator", "lastUpdateTime")) column.remove(field);
        }
        draft.normalizeIdentifiersToUppercase();
        if (!preserveUnknownTypes) draft.normalizeFieldTypes();
        else if (columns != null) for (Object value : columns) {
            JSONObject column = (JSONObject) value; String type = column.getString("fieldType");
            String semantic = FieldType.normalizeFieldType(type == null ? column.getString("columnType") : type);
            String supported = FieldType.getAllTypeMap().keySet().stream().filter(key -> key.equalsIgnoreCase(semantic)).findFirst().orElse(null);
            if (supported != null) column.put("fieldType", supported);
        }
        return draft;
    }

    /** V2 member body; the caller persists the matching shared draft before writing its document. */
    public static JSONObject designTable(TableStruct draft) {
        JSONArray columns = new JSONArray();
        JSONArray nativeColumns = draft.getMetadataJson().getJSONArray("columns");
        if (nativeColumns != null) for (Object value : nativeColumns) {
            JSONObject raw = (JSONObject) value;
            JSONObject column = JSONObject.of("name", raw.getString("columnName"), "type", raw.getString("fieldType"),
                    "raw", JSON.parseObject(raw.toJSONString()));
            string(column, raw, "label", "fieldLabelName", true);
            string(column, raw, "comment", "columnComment", true);
            string(column, raw, "fieldType", "fieldType", true);
            string(column, raw, "propertyName", "propertyName", true);
            string(column, raw, "defaultValue", "defaultValue", false);
            for (String[] pair : List.of(new String[]{"length", "maxLength"}, new String[]{"scale", "scale"}))
                if (raw.get(pair[1]) != null) column.put(pair[0], raw.get(pair[1]));
            for (String[] pair : List.of(new String[]{"isPrimaryKey", "primaryKey"}, new String[]{"notNull", "mandatory"},
                    new String[]{"isForeignKey", "foreignKey"}, new String[]{"autoIncrement", "autoIncrement"}))
                column.put(pair[0], Boolean.TRUE.equals(raw.get(pair[1])));
            columns.add(column);
        }
        return JSONObject.of("id", draft.getTableId(), "resourceId", draft.getServiceId(), "tableName", draft.getTableName(),
                "sources", JSONObject.of("draft", JSONObject.of("id", draft.getTableId(),
                        "draftFingerprint", draft.getDraftFingerprint(), "columns", columns)));
    }

    private static void string(JSONObject target, JSONObject source, String to, String from, boolean trim) {
        Object value = source.get(from);
        if (value instanceof String text) {
            if (trim && text.isBlank()) return;
            target.put(to, trim ? text.trim() : text);
        }
    }
}
