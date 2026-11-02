package net.locode.platform.application.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.service.ProjectImportApplyManager.PreparedBinding;
import net.locode.platform.application.service.ProjectImportBindingVerifier;
import net.locode.platform.application.service.ProjectImportBindingVerifier.BindingProof;
import net.locode.platform.framework.common.I18nSupport;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Server-frozen design-stage facts; never accepted as HTTP target proofs. */
final class ProjectImportPreparedProofs {
    private ProjectImportPreparedProofs() { }

    static ProjectImportBindingVerifier wrap(ProjectImportBindingVerifier delegate, List<PreparedBinding> prepared,
                                             ProjectImportNativeTargetLoader targets, boolean currentRead) {
        if (prepared.isEmpty()) return delegate;
        return (app, user, definitions, bindings) -> {
            Map<TypedKey, BindingProof> proven = delegate.proveBindings(app, user, definitions, bindings);
            if (proven == null) throw stale();
            Map<TypedKey, BindingProof> result = new LinkedHashMap<>(proven);
            var actual = targets.loadNativeTargets(app, prepared.stream().map(PreparedBinding::target).distinct().toList(), currentRead);
            for (PreparedBinding value : prepared) {
                var target = actual.get(value.target());
                var binding = bindings.stream().filter(row -> row.source().equals(value.source())).findFirst().orElseThrow(ProjectImportPreparedProofs::stale);
                if (!binding.target().equals(value.target()) || !value.targetDigest().equals(binding.expectedTargetDigest())
                        || target == null || !target.authorized() || !target.existing() || target.deleted() || !target.keyCapacityVerified()
                        || !value.targetDigest().equals(target.contentDigest())) throw stale();
                if (!"table".equals(value.source().kind())) continue;
                String chosen = value.chosenSourceTableId() == null ? value.source().key().getString("tableId") : value.chosenSourceTableId();
                List<ProjectImportDefinition> chosenDefinitions = definitions.stream().filter(row -> "table".equals(row.sourceKey().kind())
                        && chosen.equals(row.sourceKey().key().getString("tableId")) && "FORMAL_BASELINE".equals(row.state())).toList();
                List<ProjectImportDefinition> aliases = definitions.stream().filter(row -> value.source().equals(row.sourceKey()) && "FORMAL_BASELINE".equals(row.state())).toList();
                List<ProjectImportDefinition> formal = target.definitions().stream().filter(row -> "FORMAL_BASELINE".equals(row.state())).toList();
                if (chosenDefinitions.size() != 1 || aliases.size() != 1 || formal.size() != 1) throw stale();
                String name = chosenDefinitions.get(0).body().getString("tableName");
                if (name == null || !name.equalsIgnoreCase(formal.get(0).body().getString("tableName"))
                        || !name.equalsIgnoreCase(aliases.get(0).body().getString("tableName"))) throw stale();
                BindingProof proof = result.get(value.source());
                if (proof == null || !proof.authorized() || !proof.keyCapacityVerified() || !proof.existing() || proof.deleted()) throw stale();
                // The session proved the chosen source projection against this exact real metadata digest.
                // Other source aliases intentionally use that same table; their discarded schemas are not a second target contract.
                result.put(value.source(), new BindingProof(proof.target(), proof.topUnit(), proof.applicationId(), proof.projectIdentity(),
                        proof.authorized(), proof.keyCapacityVerified(), true, proof.existing(), proof.deleted(), proof.contentDigest(), proof.allowedAccess()));
            }
            return Map.copyOf(result);
        };
    }

    private static ObjectException stale() { return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.project_import_plan.stale")); }
}
