package net.locode.platform.application.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ProjectImportBindingVerifier;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.framework.common.I18nSupport;

import java.util.*;

/** 冻结包按原生对象选取当前定义；本体文档是辅助需求资料，不依赖本体发布状态。 */
public final class ProjectImportDraftSource {
    private ProjectImportDraftSource() { }

    public static List<ProjectImportDefinition> candidates(ProjectArchivePackage archive, List<TypedKey> selected) {
        if (archive == null || selected == null || new HashSet<>(selected).size() != selected.size()) throw invalid();
        Set<TypedKey> requested = new HashSet<>(selected); Map<TypedKey, List<ProjectImportDefinition>> nativeRows = new LinkedHashMap<>();
        for (ProjectArchiveIO.DecodedDefinition row : ProjectArchiveIO.decodeDefinitions(archive)) {
            TypedKey key = TypedKey.of(row.objectKey().getString("kind"), row.sourceKey());
            if (requested.contains(key)) nativeRows.computeIfAbsent(key, ignored -> new ArrayList<>()).add(ProjectImportDefinition.of(key.kind(), key.key(), row.state(), row.version(), row.scope(), null, row.body()));
        }
        if (!nativeRows.keySet().equals(requested)) throw invalid();
        List<ProjectImportDefinition> result = new ArrayList<>();
        for (Map.Entry<TypedKey, List<ProjectImportDefinition>> entry : nativeRows.entrySet()) {
            // 正式本体保留为归档辅助事实；仅导入原生文档，不创建正式本体。
            if (!"ontology".equals(entry.getKey().kind())) result.addAll(ProjectImportNativeTargetLoader.currentDefinitions(entry.getValue()));
        }
        return List.copyOf(result);
    }

    /** 无关的租户资源是包的说明上下文；所选对象的真实资源引用仍由严格引用预检要求绑定。 */
    public static List<ProjectImportDefinition> forPreflight(List<ProjectImportDefinition> candidates, ProjectImportBindingIndex index) {
        if (candidates == null || index == null) throw invalid();
        return candidates.stream().filter(value -> !Set.of("service", "catalog", "rule", "formula").contains(value.sourceKey().kind())
                || index.get(value.sourceKey()) != null).toList();
    }

    /** 绑定证明读取冻结包原生事实；不会为调用参数中的流程版本补采历史定义。 */
    public static List<ProjectImportDefinition> verificationDefinitions(ProjectArchivePackage archive, List<TypedKey> selected) {
        candidates(archive, selected);
        Set<TypedKey> selection = new HashSet<>(selected);
        List<ProjectImportDefinition> result = new ArrayList<>();
        for (ProjectArchiveIO.DecodedDefinition row : ProjectArchiveIO.decodeDefinitions(archive)) {
            TypedKey key = TypedKey.of(row.objectKey().getString("kind"), row.sourceKey());
            if (selection.contains(key)) result.add(ProjectImportDefinition.of(key.kind(), key.key(), row.state(), row.version(), row.scope(), null, row.body()));
        }
        return List.copyOf(result);
    }

    public static ProjectImportBindingVerifier withSourceEvidence(ProjectArchivePackage archive, List<TypedKey> selected,
                                                                  ProjectImportBindingVerifier actualVerifier) {
        if (actualVerifier == null) throw invalid();
        List<ProjectImportDefinition> evidence = verificationDefinitions(archive, selected);
        return (application, user, definitions, bindings) -> actualVerifier.proveBindings(application, user, evidence, bindings);
    }

    public static boolean context(ProjectImportDefinition definition) {
        String kind = definition.sourceKey().kind();
        return Set.of("application", "resource-binding", "service", "catalog", "rule", "formula").contains(kind)
                || externalRole(definition)
                || "document".equals(kind) && !ApplicationDocument.isFileDocType(String.valueOf(definition.body().get("docType")));
    }

    /** Tenant/built-in roles are existing authorization context, never new application roles. */
    public static boolean externalRole(ProjectImportDefinition definition) {
        return "role".equals(definition.sourceKey().kind()) && definition.sourceKey().key().size() == 1
                && !"S".equals(definition.body().getString("roleType"));
    }

    private static ObjectException invalid() { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_apply.source_invalid")); }
}
