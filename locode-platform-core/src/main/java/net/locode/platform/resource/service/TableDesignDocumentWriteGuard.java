package net.locode.platform.resource.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.service.ApplicationDocumentWriteGuard;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.resource.po.TableStruct;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.*;

/** Read-only source checks shared by explicit previews and every ordinary workspace document save. */
@Component
public class TableDesignDocumentWriteGuard implements ApplicationDocumentWriteGuard {
    @Autowired private ApplicationDocumentDao documents;
    @Autowired private ApplicationResourcesManager resources;
    @Autowired private ApplicationManager applications;
    @Autowired private ProjectWriteTargetResolver scopes;
    @Autowired private TableStructManager drafts;
    @Autowired private MetaDataManager metadata;

    @Override public boolean supports(String docType) {
        return ApplicationDocument.DOC_TYPE_TABLE_DESIGN.equals(docType);
    }

    @Override public String beforeWrite(ApplicationDocument current, String content, String userCode) {
        validate(current, content, userCode);
        // Validation must not reserialize, drop extensions or create/update/publish a shared table.
        return content;
    }

    @Override public void beforeDelete(ApplicationDocument current) {
        // Document deletion remains subject to the existing application write gate.
        // Shared tables are never deleted by a document lifecycle operation.
    }

    public JSONObject validate(ApplicationDocument target, String content, String userCode) {
        return validate(target, content, userCode, null);
    }

    /** Explicit previews preserve generic create-without-docId; no future ID proves source existence. */
    public JSONObject preview(ApplicationDocument target, String content, String userCode, boolean creating) {
        return validate(target, content, userCode, creating);
    }

    /** Import may move an owned design to another real module in the same application. */
    public JSONObject previewImport(ApplicationDocument target, String content, String userCode, boolean creating) {
        return validate(target, content, userCode, creating, true);
    }

    private JSONObject validate(ApplicationDocument target, String content, String userCode, Boolean creating) {
        return validate(target, content, userCode, creating, false);
    }

    private JSONObject validate(ApplicationDocument target, String content, String userCode, Boolean creating, boolean importing) {
        if (target == null || !supports(target.getDocType())
                || StringUtils.isBlank(target.getApplicationId())
                || (!Boolean.TRUE.equals(creating) && StringUtils.isBlank(target.getDocId())))
            throw invalid("identity");
        var app = applications.getApplicationInfoById(target.getApplicationId());
        if (app == null) throw invalid("identity");
        SecurityMetadata.assertAdminOrDeveloper(app.getTopUnit(), target.getApplicationId(), userCode);
        ApplicationDocument previous = StringUtils.isBlank(target.getDocId()) ? null : documents.getDocumentById(target.getDocId());
        if (Boolean.TRUE.equals(creating) && previous != null
                || Boolean.FALSE.equals(creating) && previous == null) throw invalid("identity");
        if (previous != null && (!Objects.equals(previous.getApplicationId(), target.getApplicationId())
                || !importing && !Objects.equals(previous.getModuleId(), target.getModuleId())
                || !Objects.equals(previous.getDocType(), target.getDocType())
                || Boolean.TRUE.equals(previous.isDeleted()))) throw invalid("identity");
        // A read-only update preview must enforce the same current stored module scope as a save.
        if (!importing || !Objects.equals(target.getApplicationId(), target.getModuleId()))
            scopes.assertCreationScope(target.getApplicationId(), target.getApplicationId(), target.getModuleId());
        JSONObject proposed = parse(content);
        JSONObject baseline = previous == null ? null : parseStored(previous.getDocContent());
        Map<String, JSONObject> before = baseline == null ? Map.of() : tables(baseline);
        Map<String, JSONObject> after = tables(proposed);
        Set<String> bound = new HashSet<>();
        for (ApplicationResources binding : resources.listApplicationResources(
                target.getApplicationId(), ApplicationResources.RES_TYPE_DATA_SERVICE, null)) {
            if (Objects.equals(target.getApplicationId(), binding.getApplicationId())) bound.add(binding.getResourceId());
        }
        Set<String> declared = new HashSet<>();
        JSONArray declaredResources = array(proposed.get("resources"));
        JSONArray previousResources = baseline == null ? new JSONArray() : array(baseline.get("resources"));
        for (Object value : declaredResources) {
            JSONObject resource = object(value);
            String id = text(resource.get("resourceId"));
            if (!declared.add(id) || !bound.contains(id) && !previousResources.contains(resource)) throw invalid("resource");
        }
        JSONArray reviewedDrafts = new JSONArray();
        for (var entry : after.entrySet()) {
            JSONObject table = entry.getValue();
            String resourceId = text(table.get("resourceId"));
            String tableName = text(table.get("tableName"));
            if (!declared.contains(resourceId)) throw invalid("resource");
            JSONObject sources = object(table.get("sources"));
            JSONObject original = before.get(entry.getKey());
            JSONObject oldSources = original == null ? null : object(original.get("sources"));
            boolean hasSource = false;
            for (String layer : List.of("draft", "metadata", "physical")) {
                if (!sources.containsKey(layer)) continue;
                hasSource = true;
                JSONObject source = object(sources.get(layer));
                // Exact unchanged snapshots are preserved comparison baselines, never proof for a new source.
                if (oldSources != null && Objects.equals(source, oldSources.get(layer))) continue;
                if (!bound.contains(resourceId)) throw invalid("resource");
                resources.assertDataServicePower(resourceId, userCode);
                var database = metadata.getDatabaseInfo(resourceId);
                if (database == null || !Objects.equals(database.getServiceId(), resourceId)
                        || !net.locode.platform.resource.po.DataService.TYPE_DATABASE.equals(database.getServiceType()))
                    throw invalid("resource");
                String sourceId = text(source.get("id"));
                if (source.containsKey("resourceId") && !Objects.equals(source.get("resourceId"), resourceId)
                        || source.containsKey("tableName") && !Objects.equals(identifier(source.get("tableName")), identifier(tableName)))
                    throw invalid("source");
                if ("draft".equals(layer)) {
                    TableStruct draft = drafts.getTableStruct(sourceId);
                    if (draft == null || !Objects.equals(sourceId, draft.getTableId())
                            || !Objects.equals(resourceId, draft.getServiceId())
                            || !Objects.equals(identifier(tableName), identifier(draft.getTableName()))) throw invalid("source");
                    String fingerprint = text(source.get("draftFingerprint"));
                    if (!Objects.equals(fingerprint, draft.getDraftFingerprint())) throw invalid("stale");
                    JSONObject definition = draft.getMetadataJson();
                    if (definition == null) throw invalid("columns");
                    compareColumns(array(source.get("columns")), array(definition.get("columns")), "draft");
                    reviewedDrafts.add(JSONObject.of("resourceId", resourceId, "tableId", sourceId,
                            "tableName", tableName, "draftFingerprint", fingerprint));
                } else if ("metadata".equals(layer)) {
                    var nativeTable = metadata.getMetaTableWithReferences(sourceId);
                    if (nativeTable == null || !Objects.equals(sourceId, nativeTable.getTableId())
                            || !Objects.equals(resourceId, nativeTable.getServiceId())
                            || !Objects.equals(identifier(tableName), identifier(nativeTable.getTableName()))
                            || nativeTable.getColumns() == null) throw invalid("source");
                    // Reuse the exact public /res/meta/columns response projection, including native
                    // Date/nullable serialization; do not compare bean objects against JSON wire values.
                    JSONObject wire = JSONObject.parseObject(PageQueryResult.createResult(nativeTable.getColumns(), null).toResponseData().toJSONString());
                    JSONArray nativeColumns = array(object(wire.get("data")).get("objList"));
                    compareColumns(array(source.get("columns")), nativeColumns, "metadata");
                } else {
                    JSONObject physical = metadata.getRealTableDetails(resourceId, source.containsKey("tableName") ? text(source.get("tableName")) : tableName);
                    if (physical == null || !Objects.equals(identifier(tableName), identifier(physical.get("tableName")))
                            || !Objects.equals(sourceId, resourceId + ":" + physical.getString("tableName"))) throw invalid("source");
                    compareColumns(array(source.get("columns")), array(physical.get("columns")), "physical");
                }
            }
            if (!hasSource && (original == null || !Objects.equals(table, original))) throw invalid("source");
        }
        return JSONObject.of("ok", true, "applicationId", target.getApplicationId(), "docId", target.getDocId(),
                "docType", target.getDocType(), "operation", previous == null ? "create" : "update",
                "reviewedDrafts", reviewedDrafts, "persisted", false);
    }

    /** Only the existing stored value can supply a V1 baseline; every submitted write stays V2. */
    private static JSONObject parseStored(String content) {
        JSONObject stored;
        try { stored = object(JSON.parse(content)); }
        catch (RuntimeException error) { throw invalid("structure"); }
        if (!Objects.equals(stored.get("version"), 1)) return parse(content);
        if (!Objects.equals(stored.get("type"), "database-er-module-table-design")) throw invalid("structure");
        JSONObject graph = object(stored.get("graph"));
        JSONArray members = array(stored.get("tables"));
        if (!Objects.equals(stored.get("format"), "unified")) {
            if (stored.containsKey("format") || !members.isEmpty()) throw invalid("structure");
            for (String key : List.of("views", "relations"))
                if (stored.containsKey(key) && !array(stored.get(key)).isEmpty()) throw invalid("structure");
            for (String key : List.of("nodes", "edges"))
                if (graph.containsKey(key) && !array(graph.get(key)).isEmpty()) throw invalid("structure");
        }
        String resourceId = stored.get("resourceId") instanceof String id ? id.trim() : "";
        if (resourceId.isEmpty() && !members.isEmpty()) throw invalid("resource");
        JSONArray declared = new JSONArray();
        if (!resourceId.isEmpty()) {
            String resourceName = stored.get("resourceName") instanceof String name && !name.isBlank()
                    ? name.trim() : resourceId;
            declared.add(JSONObject.of("resourceId", resourceId, "resourceName", resourceName));
        }
        for (Object value : members) object(value).put("resourceId", resourceId);
        stored.put("format", "unified"); stored.put("version", 2); stored.put("resources", declared);
        // This copy is a comparison baseline only. Neither the persisted body nor sources are written.
        return parse(stored.toJSONString());
    }

    private static JSONObject parse(String content) {
        Object value;
        try { value = JSON.parse(content); }
        catch (RuntimeException error) { throw invalid("structure"); }
        JSONObject document = object(value);
        if (!Objects.equals(document.get("type"), "database-er-module-table-design")
                || !Objects.equals(document.get("format"), "unified")
                || !(document.get("version") instanceof Number number) || number.intValue() != 2
                || number.doubleValue() != 2) throw invalid("structure");
        array(document.get("resources"));
        array(document.get("tables"));
        JSONObject graph = object(document.get("graph"));
        Map<String, JSONObject> members = tables(document);
        Set<String> ids = new HashSet<>();
        for (JSONObject member : members.values()) ids.add(member.getString("id"));
        if (graph.containsKey("tables")) {
            Set<String> layouts = new HashSet<>();
            for (Object layoutValue : array(graph.get("tables"))) {
                JSONObject layout = object(layoutValue);
                String id = text(layout.get("id"));
                if (!ids.contains(id) || !layouts.add(id)) throw invalid("structure");
                if (layout.get("data") instanceof JSONObject data && data.containsKey("columns"))
                    throw invalid("columns");
            }
        }
        return document;
    }

    private static Map<String, JSONObject> tables(JSONObject document) {
        Map<String, JSONObject> result = new HashMap<>();
        Set<String> nodes = new HashSet<>();
        for (Object value : array(document.get("tables"))) {
            JSONObject table = object(value);
            String id = text(table.get("id"));
            String resource = text(table.get("resourceId"));
            String name = text(table.get("tableName"));
            JSONObject sources = object(table.get("sources"));
            for (String layer : List.of("draft", "metadata", "physical")) {
                if (!sources.containsKey(layer)) continue;
                JSONObject source = object(sources.get(layer));
                text(source.get("id"));
                if (!source.containsKey("columns")) continue;
                Set<String> columns = new HashSet<>();
                for (Object item : array(source.get("columns"))) {
                    JSONObject column = object(item);
                    String nameKey = text(column.get("name")).toUpperCase(java.util.Locale.ROOT);
                    text(column.get("type"));
                    if (!columns.add(nameKey)) throw invalid("columns");
                    for (String misplaced : List.of("columnName", "fieldLabelName", "maxLength", "primaryKey", "mandatory"))
                        if (column.containsKey(misplaced)) throw invalid("columns");
                    for (String flag : List.of("isPrimaryKey", "isForeignKey", "notNull", "autoIncrement"))
                        if (column.containsKey(flag) && !(column.get(flag) instanceof Boolean)) throw invalid("columns");
                    for (String field : List.of("label", "comment", "fieldType", "propertyName", "defaultValue"))
                        if (column.containsKey(field) && !(column.get(field) instanceof String)) throw invalid("columns");
                    for (String field : List.of("length", "scale")) {
                        if (!column.containsKey(field)) continue;
                        Object number = column.get(field);
                        // JDBC numeric scales can be signed, including Oracle's unspecified -127.
                        if (!(number instanceof Number amount)
                                || ("length".equals(field) && amount.doubleValue() < 0)
                                || amount.doubleValue() < -9007199254740991d
                                || amount.doubleValue() > 9007199254740991d
                                || amount.doubleValue() != amount.longValue()) throw invalid("columns");
                    }
                    if (column.containsKey("raw")) object(column.get("raw"));
                }
            }
            if (!nodes.add(id) || result.put(resource + "\u0000" + name.toUpperCase(java.util.Locale.ROOT), table) != null) throw invalid("structure");
            if (table.containsKey("columns")) throw invalid("columns");
        }
        return result;
    }

    private static void compareColumns(JSONArray actual, JSONArray nativeColumns, String layer) {
        boolean draft = "draft".equals(layer);
        if (actual.size() != nativeColumns.size()) throw invalid("columns");
        Set<String> names = new HashSet<>();
        for (int index = 0; index < nativeColumns.size(); index++) {
            JSONObject raw = object(nativeColumns.get(index));
            JSONObject column = object(actual.get(index));
            String name = text(raw.get("columnName"));
            String type = draft ? text(raw.get("fieldType")) : displayType(raw);
            if (!names.add(name.toUpperCase(java.util.Locale.ROOT)) || !Objects.equals(identifier(column.get("name")), identifier(name))
                    || !Objects.equals(column.get("type"), type)) throw invalid("columns");
            compareValue(column, raw, "label", "fieldLabelName", true);
            compareValue(column, raw, "comment", "columnComment", true);
            if (column.containsKey("fieldType")) compareValue(column, raw, "fieldType", "fieldType", true);
            compareValue(column, raw, "propertyName", "propertyName", true);
            compareValue(column, raw, "defaultValue", "defaultValue", false);
            String lengthField = draft || raw.containsKey("maxLength") ? "maxLength" : "columnLength";
            if ("metadata".equals(layer) && java.util.Set.of("DECIMAL", "NUMERIC", "NUMBER").contains(type)
                    && raw.get(lengthField) instanceof Number length && length.doubleValue() == 0) {
                if (column.containsKey("length")) throw invalid("columns");
            } else compareValue(column, raw, "length", lengthField, false);
            compareValue(column, raw, "scale", "scale", false);
            compareBoolean(column, raw, "isPrimaryKey", "primaryKey");
            compareBoolean(column, raw, "notNull", "mandatory");
            compareBoolean(column, raw, "isForeignKey", "foreignKey");
            Object autoIncrement = raw.get("autoIncrement");
            if (Boolean.TRUE.equals(autoIncrement) != Boolean.TRUE.equals(column.get("autoIncrement")))
                throw invalid("columns");
            compareProjectedBehavior(column, raw);
            if (column.containsKey("raw")) compareRawColumn(object(column.get("raw")), raw);
            for (String misplaced : List.of("columnName", "fieldLabelName", "maxLength", "primaryKey", "mandatory"))
                if (column.containsKey(misplaced)) throw invalid("columns");
        }
    }

    private static void compareRawColumn(JSONObject actual, JSONObject nativeColumn) {
        // Native JSON serialization may omit null bean/map fields. All non-null fields,
        // nested values and unknown input fields remain exact; this is not a second source format.
        for (String key : actual.keySet())
            if (!nativeColumn.containsKey(key) || !Objects.equals(actual.get(key), nativeColumn.get(key)))
                throw invalid("columns");
        for (String key : nativeColumn.keySet())
            if (nativeColumn.get(key) != null && !actual.containsKey(key)) throw invalid("columns");
    }

    private static void compareProjectedBehavior(JSONObject column, JSONObject nativeColumn) {
        for (String field : List.of("autoCreateRule", "autoCreateCondition", "autoCreateParam", "referenceData")) {
            if (!column.containsKey(field)) continue;
            compareValue(column, nativeColumn, field, field, true);
        }
        String type = nativeColumn.getString("referenceType");
        type = type != null && java.util.Set.of("0", "1", "2", "3", "4").contains(type.trim()) ? type.trim() : "0";
        if (column.containsKey("referenceType") && !Objects.equals(column.get("referenceType"), type)) throw invalid("columns");
        if (!column.containsKey("reference")) return;
        String data = nativeColumn.get("referenceData") instanceof String text && !text.isBlank() ? text.trim() : null;
        boolean jsonData = false;
        if (data != null && (data.startsWith("{") || data.startsWith("["))) {
            try { JSON.parse(data); jsonData = true; } catch (RuntimeException ignored) { /* Literal catalog code. */ }
        }
        String kind = switch (type) {
            case "1" -> jsonData ? "json" : "userCode".equals(data) ? "user" : "unitCode".equals(data) ? "unit" : data == null ? "none" : "dictionary";
            case "2" -> "json";
            case "3" -> "sql";
            case "4" -> data == null ? "none" : "compound-dictionary";
            default -> "none";
        };
        JSONObject expected = JSONObject.of("kind", kind, "type", type);
        boolean catalog = data != null && !jsonData && ("1".equals(type) || "4".equals(type));
        if (catalog) expected.put("catalogCode", data);
        boolean display = java.util.Set.of("dictionary", "user", "unit", "sql").contains(kind) || "2".equals(type) || "4".equals(type) && catalog;
        String property = nativeColumn.get("propertyName") instanceof String text && !text.isBlank() ? text.trim() : null;
        if (property == null) {
            String name = text(nativeColumn.get("columnName"));
            if (name.matches("[a-z$][a-zA-Z0-9$]*")) property = name;
            else {
                String[] parts = name.split("[^a-zA-Z0-9]+");
                StringBuilder code = new StringBuilder();
                for (String part : parts) {
                    if (part.isEmpty()) continue;
                    String word = part.toLowerCase(java.util.Locale.ROOT);
                    code.append(code.isEmpty() ? word : Character.toUpperCase(word.charAt(0)) + word.substring(1));
                }
                property = code.toString();
            }
        }
        if (display && !property.isEmpty()) expected.put("displayPropertyName", property + "Desc");
        if (!Objects.equals(object(column.get("reference")), expected)) throw invalid("columns");
    }

    private static String displayType(JSONObject raw) {
        Object candidate = raw.get("columnType");
        if (candidate == null) candidate = raw.get("fieldType");
        String type = text(candidate).replaceFirst("\\(.*\\)$", "").trim().toUpperCase(java.util.Locale.ROOT);
        return switch (type) {
            case "STRING", "VARCHAR2" -> "VARCHAR";
            case "INTEGER" -> "INT";
            case "LONG" -> "BIGINT";
            case "BOOL" -> "BOOLEAN";
            case "CLOB" -> "TEXT";
            default -> type;
        };
    }

    private static void compareValue(JSONObject column, JSONObject raw, String target, String source, boolean omitBlank) {
        Object expected = raw.get(source);
        if (omitBlank && expected instanceof String text) expected = text.isBlank() ? null : text.trim();
        Object actual = column.get(target);
        if (expected instanceof Number left && actual instanceof Number right) {
            if (new java.math.BigDecimal(left.toString()).compareTo(new java.math.BigDecimal(right.toString())) == 0) return;
        }
        if (!Objects.equals(expected, actual)) throw invalid("columns");
    }

    private static void compareBoolean(JSONObject column, JSONObject raw, String target, String source) {
        Object actual = column.get(target);
        if (actual != null && !(actual instanceof Boolean)) throw invalid("columns");
        if (Boolean.TRUE.equals(raw.get(source)) != Boolean.TRUE.equals(actual)) throw invalid("columns");
    }

    private static JSONObject object(Object value) {
        if (!(value instanceof JSONObject object)) throw invalid("structure");
        return object;
    }
    private static JSONArray array(Object value) {
        if (!(value instanceof JSONArray array)) throw invalid("structure");
        return array;
    }
    private static String text(Object value) {
        if (!(value instanceof String text) || text.isBlank() || !text.equals(text.trim())) throw invalid("structure");
        return text;
    }
    // Same canonical code normalization used by current ER member/column identities.
    // Native IDs and resource ownership are still checked exactly and independently.
    private static String identifier(Object value) {
        return text(value).toUpperCase(java.util.Locale.ROOT);
    }
    private static ObjectException invalid(String reason) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.table_design." + reason));
    }
}
