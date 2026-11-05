package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectImportApplyManager.SourceIdentity;
import net.locode.platform.application.service.ProjectImportMappingManager.ResolvedMapping;
import net.locode.platform.application.service.ProjectImportMappingManager.TargetState;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.ontology.utils.OntologyIdentity;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Set;

/** One identity algorithm for ordinary imports and the earlier ER preparation stage. */
@Component
public class ProjectImportIdentityResolver {
    @Autowired private ModuleInfoDao modules;
    @Autowired private ProjectImportNativeTargetLoader targets;

    public record ResolvedIdentity(TypedKey target, boolean bound, SourceIdentity sourceIdentity, boolean restore) { }

    /** Formal identity depends on the resolved target module, never on a newly generated random ID. */
    public ResolvedIdentity resolveOntology(ApplicationInfo app, ProjectImportDefinition source,
                                            ResolvedMapping prior, TypedKey explicitTarget, TypedKey moduleTarget) {
        JSONObject definition = source.body().getJSONObject("definitionJson");
        if (moduleTarget == null || !"module".equals(moduleTarget.kind()) || definition == null
                || definition.getString("ontologyId") == null || definition.getString("ontologyId").isBlank()) throw invalid();
        TypedKey target = TypedKey.of("ontology", JSONObject.of("ontologyId", OntologyIdentity.storageId(
                app.getTopUnit(), app.getApplicationId(), moduleTarget.key().getString("moduleId"), definition.getString("ontologyId"))));
        if (explicitTarget != null && !target.equals(explicitTarget)
                || prior != null && !target.equals(new TypedKey("ontology", prior.mapping().getTargetKeyJson()))) throw invalid();
        var actual = targets.loadNativeTargets(app, List.of(target)).get(target);
        if (actual == null || !actual.authorized() || !actual.keyCapacityVerified()) throw invalid();
        return new ResolvedIdentity(target, actual.existing(), null, false);
    }

    public ResolvedIdentity resolve(ApplicationInfo app, TypedKey source, List<ProjectImportDefinition> definitions,
                                    ResolvedMapping prior, TypedKey explicitTarget) {
        if (app == null || source == null || definitions == null || definitions.isEmpty()) throw invalid();
        boolean common = "module".equals(source.kind()) && "C".equals(definitions.get(0).body().getString("moduleType"));
        var lineage = common ? null : targets.sourceIdentityTarget(app, source, definitions, false);
        SourceIdentity evidence = lineage == null ? null : lineage.evidence();
        TypedKey target;
        boolean bound;
        if (prior != null) {
            target = new TypedKey(source.kind(), prior.mapping().getTargetKeyJson());
            // A source file keeps its mapped identity even while recycled or physically absent.
            if (explicitTarget != null && !explicitTarget.equals(target)) {
                if (ordinaryFile(source.kind()) || prior.targetState() == TargetState.AVAILABLE) throw invalid();
                target = explicitTarget;
                bound = true;
            } else
            bound = prior.targetState() != TargetState.MISSING;
        } else if (explicitTarget != null) { target = explicitTarget; bound = true; }
        else if (common) { target = TypedKey.of("module", JSONObject.of("moduleId", modules.requireCommonModuleId(app.getApplicationId()))); bound = true; }
        else if (lineage != null && lineage.target() != null) { target = lineage.target(); bound = true; }
        else if (source.key().size() == 1) {
            String field = source.key().keySet().iterator().next();
            target = evidence != null && !evidence.originalIdOccupied() ? source
                    : TypedKey.of(source.kind(), JSONObject.of(field, "document".equals(source.kind()) ? UuidOpt.getUuidAsString() : UuidOpt.getUuidAsString22()));
            bound = false;
        } else return new ResolvedIdentity(null, false, evidence, false);
        if (lineage != null && lineage.target() != null && !lineage.target().equals(target)) throw invalid();
        if (lineage != null && prior != null && !"table".equals(source.kind())) {
            var actual = targets.loadNativeTargets(app, List.of(target)).get(target);
            String actualSourceId = actual == null ? null : ProjectImportSourceIdentity.actualSourceId(source.kind(), actual.definitions());
            if (actualSourceId != null && !actualSourceId.equals(evidence.sourceId())) throw invalid();
        }
        boolean restore = prior != null && prior.targetState() == TargetState.RECYCLED && ordinaryFile(source.kind());
        return new ResolvedIdentity(target, bound, evidence, restore);
    }

    /** Dictionaries are tenant resources: provenance wins, while a safe original code remains readable and stable. */
    public TypedKey resolveCatalog(ApplicationInfo app, TypedKey source, List<ProjectImportDefinition> definitions, TypedKey explicitTarget) {
        var lineage = targets.sourceIdentityTarget(app, source, definitions, false);
        if (lineage != null && lineage.target() != null) {
            if (explicitTarget != null && !explicitTarget.equals(lineage.target())) throw invalid();
            return lineage.target();
        }
        if (explicitTarget != null) return explicitTarget;
        var original = targets.loadNativeTargets(app, List.of(source)).get(source);
        if (original == null) throw invalid();
        if (!original.existing()) return source;
        String originalSourceId = ProjectImportSourceIdentity.actualSourceId("catalog", original.definitions());
        String sourceId = ProjectImportSourceIdentity.sourceId(source, definitions);
        if (original.authorized() && (originalSourceId == null || originalSourceId.equals(sourceId))) return source;
        return TypedKey.of("catalog", JSONObject.of("catalogCode", UuidOpt.getUuidAsString22()));
    }

    public static boolean ordinaryFile(String kind) { return Set.of("page", "api", "flow", "document", "directory", "file-node").contains(kind); }
    private static ObjectException invalid() { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_plan.binding_conflict")); }
}
