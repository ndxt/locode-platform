package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectImportApplyManager.PreparedBinding;
import net.locode.platform.application.service.ProjectImportBindingVerifier;
import net.locode.platform.application.service.ProjectImportBindingVerifier.BindingProof;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.List;
import java.util.Map;

class ProjectImportPreparedProofsTest {
    private static final String DIGEST = "a".repeat(64);
    private static final TypedKey CHOSEN = key("chosen"), ALIAS = key("discarded-schema"), TARGET = key("real-metadata");

    @Test void explicitChosenSchemaAllowsAnAliasWithoutPretendingItsDifferentSchemaWasApplied() {
        ApplicationInfo app = app(); var loader = loader(true, DIGEST);
        ProjectImportBindingVerifier base = (application, user, definitions, bindings) -> Map.of(ALIAS, proof(true, false));
        PreparedBinding prepared = new PreparedBinding(ALIAS, TARGET, DIGEST, false, "chosen", false, "real-draft", "d".repeat(64));
        var result = ProjectImportPreparedProofs.wrap(base, List.of(prepared), loader, true).proveBindings(app, null, sources(), List.of(binding()));
        Assertions.assertTrue(result.get(ALIAS).compatible()); Assertions.assertTrue(result.get(ALIAS).authorized());
        Assertions.assertEquals("integer", sources().get(1).body().getJSONArray("columns").getJSONObject(0).getString("fieldType"), "Original discarded schema remains source evidence");
        Mockito.verify(loader).loadNativeTargets(app, List.of(TARGET), true);
    }

    @Test void chosenSchemaNeverOverridesActualAuthorizationOrADriftedTarget() {
        PreparedBinding prepared = new PreparedBinding(ALIAS, TARGET, DIGEST, false, "chosen", true, "real-draft", "d".repeat(64));
        ProjectImportBindingVerifier denied = (application, user, definitions, bindings) -> Map.of(ALIAS, proof(false, false));
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportPreparedProofs.wrap(denied, List.of(prepared), loader(true, DIGEST), true).proveBindings(app(), null, sources(), List.of(binding())));
        ProjectImportBindingVerifier allowed = (application, user, definitions, bindings) -> Map.of(ALIAS, proof(true, false));
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportPreparedProofs.wrap(allowed, List.of(prepared), loader(false, DIGEST), true).proveBindings(app(), null, sources(), List.of(binding())));
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportPreparedProofs.wrap(allowed, List.of(prepared), loader(true, "b".repeat(64)), true).proveBindings(app(), null, sources(), List.of(binding())));
    }

    @Test void onlyAnActualSameNameChosenSourceMaySupplyTheTargetTableContract() {
        ProjectImportBindingVerifier base = (application, user, definitions, bindings) -> Map.of(ALIAS, proof(true, false));
        PreparedBinding unknown = new PreparedBinding(ALIAS, TARGET, DIGEST, false, "not-in-package", false, "real-draft", "d".repeat(64));
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportPreparedProofs.wrap(base, List.of(unknown), loader(true, DIGEST), false).proveBindings(app(), null, sources(), List.of(binding())));
        List<ProjectImportDefinition> changedName = List.of(sources().get(0), source(ALIAS, "OTHER_TABLE", "integer"));
        PreparedBinding prepared = new PreparedBinding(ALIAS, TARGET, DIGEST, false, "chosen", false, "real-draft", "d".repeat(64));
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportPreparedProofs.wrap(base, List.of(prepared), loader(true, DIGEST), false).proveBindings(app(), null, changedName, List.of(binding())));
    }

    private static ProjectImportNativeTargetLoader loader(boolean authorized, String digest) {
        var loader = Mockito.mock(ProjectImportNativeTargetLoader.class);
        var actual = new ProjectImportNativeTargetLoader.NativeTarget(TARGET, authorized, true, true, false, "W", digest,
                List.of(source(TARGET, "SHARED_TABLE", "string")), true);
        Mockito.when(loader.loadNativeTargets(Mockito.any(), Mockito.anyList(), Mockito.anyBoolean())).thenReturn(Map.of(TARGET, actual)); return loader;
    }
    private static Binding binding() { return new Binding(ALIAS, TARGET, "EXISTING", "W", DIGEST); }
    private static BindingProof proof(boolean authorized, boolean compatible) { return new BindingProof(TARGET, "tenant", "B", "B".repeat(22), authorized, true, compatible, true, false, DIGEST, "W"); }
    private static List<ProjectImportDefinition> sources() { return List.of(source(CHOSEN, "SHARED_TABLE", "string"), source(ALIAS, "SHARED_TABLE", "integer")); }
    private static ProjectImportDefinition source(TypedKey key, String name, String type) { return ProjectImportDefinition.of("table", key.key(), "FORMAL_BASELINE", null, "PROJECT", null,
            JSONObject.of("tableId", key.key().getString("tableId"), "tableName", name, "tableType", "T", "columns", JSONArray.of(JSONObject.of("columnName", "ID", "fieldType", type)))); }
    private static TypedKey key(String id) { return TypedKey.of("table", JSONObject.of("tableId", id)); }
    private static ApplicationInfo app() { ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("B"); app.setTopUnit("tenant"); app.setProjectIdentity("B".repeat(22)); return app; }
}
