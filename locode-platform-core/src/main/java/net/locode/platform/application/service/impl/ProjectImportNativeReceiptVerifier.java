package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.application.utils.TableDesignJsonUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/** 验证本体声明的原生ER表/列回执；只读实际已授权模块，原文和引用版本不能自称证明。 */
@Component
@Transactional(readOnly = true)
class ProjectImportNativeReceiptVerifier {
    @Autowired private ApplicationDocumentDao documents;

    Map<TypedKey, Map<String, String>> prove(ApplicationInfo app, List<ProjectImportDefinition> definitions,
                                           List<Binding> bindings, Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> targets) {
        return prove(app, definitions, bindings, targets, false);
    }

    Map<TypedKey, Map<String, String>> prove(ApplicationInfo app, List<ProjectImportDefinition> definitions, List<Binding> bindings, Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> targets, boolean currentRead) {
        Map<TypedKey, Binding> index = new LinkedHashMap<>(); bindings.forEach(binding -> index.put(binding.source(), binding));
        List<RequiredReceipt> required = new ArrayList<>(); Set<String> modules = new LinkedHashSet<>();
        for (ProjectImportDefinition definition : definitions) {
            JSONObject body = definition.body(); String sourceModule = body.getString("moduleId"); if (sourceModule == null) continue;
            Binding moduleBinding = index.get(TypedKey.of("module", JSONObject.of("moduleId", sourceModule))); if (moduleBinding == null) continue;
            var module = targets.get(moduleBinding.target()); if (module == null || !module.authorized() || !module.existing() || module.deleted()) continue;
            SnapshotDefinition nativeDefinition = new SnapshotDefinition(definition.sourceKey().kind(), definition.sourceKey().key(), definition.state(), definition.version(), definition.fileType(), definition.scope(), body);
            for (SnapshotReference reference : ProjectSnapshotReferences.extract(nativeDefinition, new JSONArray())) {
                if (!"table".equals(reference.kind()) || reference.version() == null || !reference.version().matches("[0-9a-f]{32}")) continue;
                TypedKey source = TypedKey.of("table", reference.sourceKey()); Binding binding = index.get(source); if (binding == null) continue;
                String targetReceipt = binding.exactVersions().get(reference.version()); if (targetReceipt == null || !targetReceipt.matches("[0-9a-f]{32}")) continue;
                var table = targets.get(binding.target()); if (table == null || !table.authorized() || !table.existing() || table.deleted()) continue;
                String parent = reference.path().substring(0, reference.path().lastIndexOf('.')); String column = null;
                try {
                    Object kind = ProjectImportDeclaredPath.value(body, parent + ".kind");
                    if ("column".equals(kind)) { Object value = ProjectImportDeclaredPath.value(body, parent + ".column"); if (!(value instanceof String name) || name.isBlank()) continue; column = name; }
                    else if (!"table".equals(kind)) continue;
                } catch (IllegalArgumentException error) { continue; }
                String moduleId = moduleBinding.target().key().getString("moduleId"); modules.add(moduleId);
                required.add(new RequiredReceipt(source, binding.target(), moduleId, column, reference.version(), targetReceipt));
            }
        }
        if (required.isEmpty()) return Map.of();
        List<Object> parameters = new ArrayList<>(List.of(app.getApplicationId(), ApplicationDocument.DOC_TYPE_TABLE_DESIGN)); parameters.addAll(modules);
        String sql = "select * from F_APPLICATION_DOCUMENT where APPLICATION_ID=? and DOC_TYPE=? and MODULE_ID in (" + String.join(",", Collections.nCopies(modules.size(), "?")) + ")";
        Map<ReceiptContext, Set<String>> actual = new LinkedHashMap<>();
        for (ApplicationDocument document : ProjectImportNativeKeys.safe(documents.listObjectsBySql(sql + (currentRead ? " order by DOC_ID for update" : ""), parameters.toArray()))) {
            if (Boolean.TRUE.equals(document.isDeleted()) || !app.getApplicationId().equals(document.getApplicationId()) || !modules.contains(document.getModuleId())) continue;
            JSONObject design; try { design = JSON.parseObject(document.getDocContent()); } catch (RuntimeException error) { continue; }
            if (!TableDesignJsonUtils.isUnifiedTableDesign(design)) continue;
            for (Object value : design.getJSONArray("tables")) if (value instanceof JSONObject canvas) {
                JSONObject snapshot = TableDesignJsonUtils.extraUnifiedTableSource(canvas, "metadata"); if (snapshot == null || snapshot.getString("id") == null) continue;
                TypedKey key = TypedKey.of("table", JSONObject.of("tableId", snapshot.getString("id"))); var target = targets.get(key);
                if (target == null || !target.authorized() || target.deleted() || !consistent(canvas, snapshot, target)) continue;
                // Hash the same metadata canvas that passed actual-native consistency. A different
                // canvas/physical fallback with the same ID must not supply its receipt instead.
                TableDesignJsonUtils.TableSnapshot receipts = TableDesignJsonUtils.extraUnifiedTableSnapshots(
                        JSONObject.of("format", "unified", "tables", JSONArray.of(canvas))).get(snapshot.getString("id")); if (receipts == null) continue;
                actual.computeIfAbsent(new ReceiptContext(key, document.getModuleId(), null), ignored -> new LinkedHashSet<>()).add(receipts.tableHash());
                receipts.columnHashes().forEach((column, hash) -> actual.computeIfAbsent(new ReceiptContext(key, document.getModuleId(), column), ignored -> new LinkedHashSet<>()).add(hash));
            }
        }
        Map<TypedKey, Map<String, Boolean>> checks = new LinkedHashMap<>(); Map<TypedKey, Map<String, String>> values = new LinkedHashMap<>();
        for (RequiredReceipt receipt : required) {
            boolean proven = actual.getOrDefault(new ReceiptContext(receipt.target(), receipt.moduleId(), receipt.column()), Set.of()).contains(receipt.targetReceipt());
            checks.computeIfAbsent(receipt.source(), ignored -> new LinkedHashMap<>()).merge(receipt.sourceVersion(), proven, (a, b) -> a && b);
            values.computeIfAbsent(receipt.source(), ignored -> new LinkedHashMap<>()).put(receipt.sourceVersion(), receipt.targetReceipt());
        }
        Map<TypedKey, Map<String, String>> result = new LinkedHashMap<>(); checks.forEach((key, versions) -> {
            Map<String, String> proven = new LinkedHashMap<>(); versions.forEach((version, valid) -> { if (valid) proven.put(version, values.get(key).get(version)); }); result.put(key, Map.copyOf(proven));
        }); return Map.copyOf(result);
    }

    private static boolean consistent(JSONObject canvas, JSONObject snapshot, ProjectImportNativeTargetLoader.NativeTarget target) {
        List<ProjectImportDefinition> formal = target.definitions().stream().filter(definition -> "FORMAL_BASELINE".equals(definition.state())).toList(); if (formal.size() != 1) return false;
        JSONObject table = formal.get(0).body(); String service = canvas.getString("resourceId"); if (service == null) service = snapshot.getString("resourceId");
        if (!Objects.equals(service, table.getString("serviceId")) || !Objects.equals(snapshot.getString("tableName"), table.getString("tableName")) || !Objects.equals(snapshot.getString("tableType"), table.getString("tableType"))) return false;
        if (!(snapshot.get("columns") instanceof List<?> recorded) || !(table.get("columns") instanceof List<?> nativeColumns)) return false;
        Map<String, JSONObject> columns = new LinkedHashMap<>();
        for (Object value : nativeColumns) { if (!(value instanceof JSONObject column) || column.getString("columnName") == null || columns.putIfAbsent(column.getString("columnName"), column) != null) return false; }
        if (recorded.size() != columns.size()) return false; Set<String> seen = new HashSet<>();
        for (Object value : recorded) {
            if (!(value instanceof JSONObject column)) return false; JSONObject raw = column.getJSONObject("raw"); if (raw == null) return false;
            String name = raw.getString("columnName"); if (name == null || !name.equals(column.getString("name")) || !seen.add(name)) return false;
            JSONObject nativeColumn = columns.get(name); if (nativeColumn == null || raw.getString("tableId") != null && !table.getString("tableId").equals(raw.getString("tableId"))) return false;
            for (String field : List.of("columnType", "fieldType", "columnLength", "scale", "primaryKey", "mandatory"))
                if (!Arrays.equals(ProjectArchiveSupport.canonicalBytes(raw.get(field)), ProjectArchiveSupport.canonicalBytes(nativeColumn.get(field)))) return false;
        }
        return true;
    }
    private record RequiredReceipt(TypedKey source, TypedKey target, String moduleId, String column, String sourceVersion, String targetReceipt) { }
    private record ReceiptContext(TypedKey target, String moduleId, String column) { }
}
