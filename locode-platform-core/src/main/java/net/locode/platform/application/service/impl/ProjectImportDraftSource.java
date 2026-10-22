package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.service.ProjectImportApplyManager.OntologyShadow;
import net.locode.platform.application.service.ProjectImportBindingVerifier;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.framework.common.I18nSupport;

import java.util.*;

/** 仅导入候选选择：冻结包原字节不变；RELEASE本体通过真实sourceDraftId使用正式正文生成文档候选。 */
public final class ProjectImportDraftSource {
    private ProjectImportDraftSource() { }

    public static List<ProjectImportDefinition> candidates(ProjectArchivePackage archive, List<TypedKey> selected, List<OntologyShadow> shadows) {
        if (archive == null || selected == null || shadows == null || new HashSet<>(selected).size() != selected.size()) throw invalid();
        Set<TypedKey> requested = new HashSet<>(selected); Map<TypedKey, List<ProjectImportDefinition>> nativeRows = new LinkedHashMap<>();
        for (ProjectArchiveIO.DecodedDefinition row : ProjectArchiveIO.decodeDefinitions(archive)) {
            TypedKey key = TypedKey.of(row.objectKey().getString("kind"), row.sourceKey());
            if (requested.contains(key)) nativeRows.computeIfAbsent(key, ignored -> new ArrayList<>()).add(ProjectImportDefinition.of(key.kind(), key.key(), row.state(), row.version(), row.scope(), null, row.body()));
        }
        if (!nativeRows.keySet().equals(requested)) throw invalid();
        Map<TypedKey, ProjectImportDefinition> replacements = new HashMap<>(); Set<TypedKey> shadowOntologies = new HashSet<>(), shadowDocuments = new HashSet<>();
        for (OntologyShadow shadow : shadows) {
            if (!requested.contains(shadow.ontologySource()) || !requested.contains(shadow.documentSource())
                    || !shadowOntologies.add(shadow.ontologySource()) || !shadowDocuments.add(shadow.documentSource())) throw invalid();
            ProjectImportDefinition ontology = ProjectImportNativeTargetLoader.currentDefinitions(nativeRows.get(shadow.ontologySource())).stream()
                    .filter(value -> "PUBLISHED".equals(value.state())).findFirst().orElseThrow(ProjectImportDraftSource::invalid);
            ProjectImportDefinition document = ProjectImportNativeTargetLoader.currentDefinitions(nativeRows.get(shadow.documentSource())).stream().findFirst().orElseThrow(ProjectImportDraftSource::invalid);
            JSONObject formal = ontology.body(), body = document.body();
            if (!shadow.documentSource().key().getString("docId").equals(formal.getString("sourceDraftId"))
                    || !Objects.equals(formal.getString("moduleId"), body.getString("moduleId"))
                    || formal.getString("applicationId") != null && !Objects.equals(formal.getString("applicationId"), body.getString("applicationId"))
                    || !"ontology".equals(body.getString("docType")) || !(formal.get("definitionJson") instanceof String)) throw invalid();
            if ("RELEASE".equals(archive.manifest().getString("snapshotType"))) {
                body.put("docContent", formal.getString("definitionJson")); body.remove("docSummary");
                String evidence = ProjectImportNativeTargetLoader.sourceDefinitionDigest(List.of(ontology));
                replacements.put(shadow.documentSource(), ProjectImportDefinition.of("document", shadow.documentSource().key(), "CURRENT", "ontology-shadow:" + evidence, document.scope(), null, body));
            }
        }
        if ("RELEASE".equals(archive.manifest().getString("snapshotType")) && nativeRows.keySet().stream().anyMatch(value -> "ontology".equals(value.kind()) && !shadowOntologies.contains(value))) throw invalid();
        List<TypedKey> unproven = unprovenReleaseOntologyDocuments(archive, selected, shadows);
        if (!unproven.isEmpty()) {
            String message = I18nSupport.getMessage("error.project_import_apply.release_group_unproven");
            throw new ObjectException(JSONObject.of("code", "RELEASE_ONTOLOGY_GROUP_UNPROVEN", "severity", "ERROR", "canExecute", false,
                    "sourceKeys", unproven.stream().map(value -> JSONObject.of("kind", value.kind(), "key", value.key())).toList(), "referencePath", "$.docContent", "message", message), ObjectException.DATA_VALIDATE_ERROR, message);
        }
        List<ProjectImportDefinition> result = new ArrayList<>();
        for (Map.Entry<TypedKey, List<ProjectImportDefinition>> entry : nativeRows.entrySet()) {
            if ("ontology".equals(entry.getKey().kind())) continue; // 正式本体是shadow证据，不生成未来正式对象映射。
            if (replacements.containsKey(entry.getKey())) result.add(replacements.get(entry.getKey()));
            else result.addAll(ProjectImportNativeTargetLoader.currentDefinitions(entry.getValue()));
        }
        return List.copyOf(result);
    }

    /** 无关的租户资源是包的说明上下文；所选对象的真实资源引用仍由严格引用预检要求绑定。 */
    public static List<ProjectImportDefinition> forPreflight(List<ProjectImportDefinition> candidates, ProjectImportBindingIndex index) {
        if (candidates == null || index == null) throw invalid();
        return candidates.stream().filter(value -> !Set.of("service", "catalog", "rule", "formula").contains(value.sourceKey().kind())
                || index.get(value.sourceKey()) != null).toList();
    }

    /** 正式快照只有主sourceDraftId关联证据，不能把未证明分组文档的当前D1混入B0导入。 */
    public static List<TypedKey> unprovenReleaseOntologyDocuments(ProjectArchivePackage archive, List<TypedKey> selected, List<OntologyShadow> shadows) {
        if (archive == null || selected == null || shadows == null) throw invalid();
        if (!"RELEASE".equals(archive.manifest().getString("snapshotType"))) return List.of();
        Set<TypedKey> requested = new HashSet<>(selected), proven = new HashSet<>(); for (OntologyShadow shadow : shadows) proven.add(shadow.documentSource());
        Set<TypedKey> result = new LinkedHashSet<>();
        for (ProjectArchiveIO.DecodedDefinition row : ProjectArchiveIO.decodeDefinitions(archive)) if ("document".equals(row.objectKey().getString("kind")) && "ontology".equals(row.body().getString("docType"))) {
            TypedKey key = TypedKey.of("document", row.sourceKey()); if (requested.contains(key) && !proven.contains(key)) result.add(key);
        }
        return List.copyOf(result);
    }

    /** 精确版本的证明读取包内完整原生状态，写入候选仍只取当前定义；不把历史正式正文写成多个草稿。 */
    public static List<ProjectImportDefinition> verificationDefinitions(ProjectArchivePackage archive, List<TypedKey> selected, List<OntologyShadow> shadows) {
        List<ProjectImportDefinition> candidates = candidates(archive, selected, shadows);
        Set<TypedKey> selection = new HashSet<>(selected), shadowDocuments = new HashSet<>();
        for (OntologyShadow shadow : shadows) if ("RELEASE".equals(archive.manifest().getString("snapshotType"))) shadowDocuments.add(shadow.documentSource());
        List<ProjectImportDefinition> result = new ArrayList<>();
        for (ProjectArchiveIO.DecodedDefinition row : ProjectArchiveIO.decodeDefinitions(archive)) {
            TypedKey key = TypedKey.of(row.objectKey().getString("kind"), row.sourceKey());
            if (selection.contains(key) && !shadowDocuments.contains(key)) result.add(ProjectImportDefinition.of(key.kind(), key.key(), row.state(), row.version(), row.scope(), null, row.body()));
        }
        for (ProjectImportDefinition candidate : candidates) if (shadowDocuments.contains(candidate.sourceKey())) result.add(candidate);
        return List.copyOf(result);
    }

    public static ProjectImportBindingVerifier withSourceEvidence(ProjectArchivePackage archive, List<TypedKey> selected, List<OntologyShadow> shadows,
                                                                  ProjectImportBindingVerifier actualVerifier) {
        if (actualVerifier == null) throw invalid();
        List<ProjectImportDefinition> evidence = verificationDefinitions(archive, selected, shadows);
        return (application, user, definitions, bindings) -> actualVerifier.proveBindings(application, user, evidence, bindings);
    }

    public static boolean context(ProjectImportDefinition definition) {
        String kind = definition.sourceKey().kind();
        return Set.of("application", "resource-binding", "service", "catalog", "rule", "formula").contains(kind)
                || "document".equals(kind) && !ApplicationDocument.isFileDocType(String.valueOf(definition.body().get("docType")));
    }

    private static ObjectException invalid() { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_apply.shadow_invalid")); }
}
