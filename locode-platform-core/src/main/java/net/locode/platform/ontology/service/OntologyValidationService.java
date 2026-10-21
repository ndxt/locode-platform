package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.ontology.binding.OntologyDriftDetector;
import net.locode.platform.ontology.validation.*;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * One structure/reference/analysis check chain. A malformed element does not hide independent
 * diagnostics; external contract reads still require a valid authorized scope.
 */
@Service
public class OntologyValidationService {

    private static final Comparator<OntologyDiagnostic> BY_SEVERITY = Comparator.comparing(
            (OntologyDiagnostic d) -> switch (d.getSeverity()) {
                case OntologyDiagnostic.SEVERITY_ERROR -> 0;
                case OntologyDiagnostic.SEVERITY_WARNING -> 1;
                default -> 2;
            });

    @Autowired
    private DefinitionSchemaValidator definitionSchemaValidator;

    @Autowired
    private ReferenceValidator referenceValidator;

    @Autowired
    private SemanticGraphValidator semanticGraphValidator;

    @Autowired
    private CrossArtifactValidator crossArtifactValidator;

    @Autowired
    private ImplementationValidator implementationValidator;

    @Autowired
    private OntologyDriftDetector driftDetector;

    @Autowired
    private net.locode.platform.ontology.validation.OntologySourceScope sourceScope;

    /**
     * 校验合并后的本体定义（草稿或发布前快照），返回排序后的诊断列表
     */
    public List<OntologyDiagnostic> validate(JSONObject mergedDefinition) {
        return validateBody(mergedDefinition, definitionSchemaValidator.validate(mergedDefinition), true);
    }

    /** Original file structures are checked before merge skips an unreadable source collection. */
    public List<OntologyDiagnostic> validateDocuments(Map<String, JSONObject> documents) {
        List<OntologyDiagnostic> diagnostics = new ArrayList<>(definitionSchemaValidator.validateSources(documents));
        JSONObject merged = OntologyDraftStore.mergeDocuments(documents);
        JSONObject rootScope = merged.get("scope") instanceof JSONObject scope ? scope : null;
        boolean sourceScopesReadable = true;
        for (Map.Entry<String, JSONObject> source : documents.entrySet()) {
            JSONObject body = source.getValue();
            if (body == null || !body.containsKey("scope")) { continue; }
            if (!(body.get("scope") instanceof JSONObject scope)) {
                sourceScopesReadable = false;
                continue;
            }
            if (rootScope != null && !source.getKey().isEmpty()
                    && !List.of("topUnit", "applicationId", "moduleId").stream()
                    .allMatch(key -> Objects.equals(rootScope.get(key), scope.get(key)))) {
                OntologyDiagnostic error = new OntologyDiagnostic("error", "ONT-SEC-502", "$.scope",
                        I18nSupport.getMessage("error.ontology.source.denied"), "OntologySourceScope");
                error.getSource().put("group", source.getKey());
                diagnostics.add(error);
                sourceScopesReadable = false;
            }
        }
        return validateBody(merged, diagnostics, sourceScopesReadable);
    }

    private List<OntologyDiagnostic> validateBody(JSONObject mergedDefinition,
                                                 List<OntologyDiagnostic> initialDiagnostics,
                                                 boolean sourceScopesReadable) {
        List<OntologyDiagnostic> diagnostics = new ArrayList<>(initialDiagnostics);
        JSONObject readable = definitionSchemaValidator.readableDefinition(mergedDefinition);
        if (readable == null) { return diagnostics; }
        JSONObject scope = readable.getJSONObject("scope");
        boolean scopeReadable = scope != null && StringUtils.isNotBlank(scope.getString("topUnit"))
                && StringUtils.isNotBlank(scope.getString("applicationId"))
                && (!scope.containsKey("moduleId") || StringUtils.isNotBlank(scope.getString("moduleId")));
        boolean authorized = false;
        if (scopeReadable && sourceScopesReadable) {
            List<OntologyDiagnostic> sourceDiagnostics = sourceScope.validate(readable);
            diagnostics.addAll(sourceDiagnostics);
            authorized = !hasBlockingError(sourceDiagnostics);
        }
        diagnostics.addAll(referenceValidator.validate(readable));
        diagnostics.addAll(semanticGraphValidator.validate(readable));
        diagnostics.addAll(crossArtifactValidator.validate(readable));
        if (authorized) {
            diagnostics.addAll(implementationValidator.validate(readable));
            diagnostics.addAll(driftDetector.detectSnapshot(scope.getString("applicationId"),
                    scope.getString("moduleId"), readable));
        }
        // One external binding can be observed by both implementation and drift readers.
        // Distinct Schema reasons at the same path and diagnostics in different files remain separate.
        Map<DiagnosticKey, OntologyDiagnostic> unique = new LinkedHashMap<>();
        for (OntologyDiagnostic diagnostic : diagnostics) {
            String group = diagnostic.getSource() == null ? ""
                    : StringUtils.defaultString(diagnostic.getSource().getString("group"));
            String reason = "ONT-SCH-101".equals(diagnostic.getCode()) ? diagnostic.getMessage() : null;
            unique.putIfAbsent(new DiagnosticKey(diagnostic.getSeverity(), diagnostic.getCode(),
                    diagnostic.getPath(), group, reason), diagnostic);
        }
        diagnostics = new ArrayList<>(unique.values());
        diagnostics.sort(BY_SEVERITY.thenComparing(OntologyDiagnostic::getCode,
                Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(OntologyDiagnostic::getPath, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(OntologyDiagnostic::getMessage, Comparator.nullsLast(Comparator.naturalOrder())));
        return diagnostics;
    }

    private record DiagnosticKey(String severity, String code, String path, String group, String reason) { }

    /**
     * 是否存在阻断发布的 error 级诊断（发布门禁：只有 error 阻断；warning 供需求和实现复核）
     */
    public boolean hasBlockingError(List<OntologyDiagnostic> diagnostics) {
        return diagnostics != null && diagnostics.stream()
                .anyMatch(d -> OntologyDiagnostic.SEVERITY_ERROR.equals(d.getSeverity()));
    }
}
