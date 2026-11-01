package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.utils.ProjectDocumentArchiveFormat;
import net.locode.platform.framework.common.I18nSupport;

import java.util.List;
import java.util.Map;

/** SOURCE_ID is native provenance, independent of actual typed primary keys and reference paths. */
final class ProjectImportSourceIdentity {
    private static final Map<String, String> FIELDS = Map.of("module", "moduleId", "page", "pageId",
            "api", "optApiId", "flow", "flowCode", "table", "tableId", "catalog", "catalogCode");

    private ProjectImportSourceIdentity() { }

    static boolean supported(String kind) { return FIELDS.containsKey(kind); }

    static String sourceId(TypedKey key, List<ProjectImportDefinition> definitions) {
        if (!supported(key.kind())) return null;
        List<ProjectImportDefinition> current = ProjectImportNativeTargetLoader.currentDefinitions(definitions);
        if (current.isEmpty() || "table".equals(key.kind()) && !"DRAFT".equals(current.get(0).state())) return null;
        JSONObject body = current.get(0).body();
        Object value = body.get("sourceId");
        if (value == null) value = key.key().get(FIELDS.get(key.kind()));
        if (!(value instanceof String text) || text.isBlank()) throw invalid();
        return text;
    }

    static String actualSourceId(String kind, List<ProjectImportDefinition> definitions) {
        if (!supported(kind)) return null;
        List<ProjectImportDefinition> current = ProjectImportNativeTargetLoader.currentDefinitions(definitions);
        if (current.isEmpty()) return null;
        String result = null;
        for (ProjectImportDefinition definition : current) {
            Object value = definition.body().get("sourceId");
            if (value == null) continue;
            if (!(value instanceof String text) || text.isBlank() || result != null && !result.equals(text)) throw invalid();
            result = text;
        }
        return result;
    }

    static SnapshotDefinition exportDefinition(SnapshotDefinition definition) {
        if ("document".equals(definition.kind())) return exportDocumentDefinition(definition);
        if (!supported(definition.kind()) || "table".equals(definition.kind()) && !"DRAFT".equals(definition.state())
                || definition.body().get("sourceId") != null) return definition;
        JSONObject body = com.alibaba.fastjson2.JSON.parseObject(com.alibaba.fastjson2.JSON.toJSONString(definition.body(),
                com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue));
        body.put("sourceId", definition.sourceKey().getString(FIELDS.get(definition.kind())));
        return new SnapshotDefinition(definition.kind(), definition.sourceKey(), definition.state(), definition.version(),
                definition.docType(), definition.scope(), body);
    }

    static SnapshotDefinition exportDocumentDefinition(SnapshotDefinition definition) {
        if (!"document".equals(definition.kind())) return definition;
        return new SnapshotDefinition(definition.kind(), definition.sourceKey(), definition.state(), definition.version(),
                definition.docType(), definition.scope(), ProjectDocumentArchiveFormat.toArchive(definition.body()));
    }

    private static ObjectException invalid() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_reference.binding_invalid"));
    }
}
