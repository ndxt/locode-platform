package net.locode.platform.ontology.service;

import net.locode.platform.ontology.validation.DefinitionSchemaValidator;
import net.locode.platform.ontology.validation.CrossArtifactValidator;
import net.locode.platform.ontology.validation.ImplementationValidator;
import net.locode.platform.ontology.validation.OntologyDiagnostic;
import net.locode.platform.ontology.validation.PolicyValidator;
import net.locode.platform.ontology.validation.ReferenceValidator;
import net.locode.platform.ontology.validation.SemanticGraphValidator;
import com.alibaba.fastjson2.JSONObject;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * 本体校验门面：按序运行结构/引用/语义图校验器，诊断按 error→warning→info 排序。
 * 实现契约校验（ONT-IMPL）、权限校验（ONT-POL）与漂移检测（ONT-BIND）在 M2 后续任务接入。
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
    private PolicyValidator policyValidator;
    @Autowired
    private net.locode.platform.ontology.validation.OntologySourceScope sourceScope;

    /**
     * 校验合并后的本体定义（草稿或发布前快照），返回排序后的诊断列表
     */
    public List<OntologyDiagnostic> validate(JSONObject mergedDefinition) {
        List<OntologyDiagnostic> diagnostics = new ArrayList<>();
        diagnostics.addAll(definitionSchemaValidator.validate(mergedDefinition));
        if (hasBlockingError(diagnostics)) {
            return diagnostics;
        }
        diagnostics.addAll(sourceScope.validate(mergedDefinition));
        if (hasBlockingError(diagnostics)) {
            return diagnostics;
        }
        diagnostics.addAll(referenceValidator.validate(mergedDefinition));
        diagnostics.addAll(semanticGraphValidator.validate(mergedDefinition));
        diagnostics.addAll(crossArtifactValidator.validate(mergedDefinition));
        diagnostics.addAll(implementationValidator.validate(mergedDefinition));
        diagnostics.addAll(policyValidator.validate(mergedDefinition));
        diagnostics.sort(BY_SEVERITY.thenComparing(OntologyDiagnostic::getCode,
                Comparator.nullsLast(Comparator.naturalOrder())));
        return diagnostics;
    }

    /**
     * 是否存在阻断发布的 error 级诊断（发布门禁：error 阻断，warning 需确认，info 仅提示）
     */
    public boolean hasBlockingError(List<OntologyDiagnostic> diagnostics) {
        return diagnostics != null && diagnostics.stream()
                .anyMatch(d -> OntologyDiagnostic.SEVERITY_ERROR.equals(d.getSeverity()));
    }
}
