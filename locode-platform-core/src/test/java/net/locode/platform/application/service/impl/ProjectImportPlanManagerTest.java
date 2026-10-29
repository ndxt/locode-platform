package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationImportMapping;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ProjectExchangeManager;
import net.locode.platform.application.service.ProjectImportApplyManager.Decision;
import net.locode.platform.application.service.ProjectImportApplyManager.FrozenPlan;
import net.locode.platform.application.service.ProjectImportApplyManager.SourceIdentity;
import net.locode.platform.application.service.ProjectImportBindingVerifier;
import net.locode.platform.application.service.ProjectImportBindingVerifier.BindingProof;
import net.locode.platform.application.service.ProjectImportMappingManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Selection/conversion/frozen facts are real. Existing-target database proofs are tested separately with H2. */
class ProjectImportPlanManagerTest {
    private ProjectImportPlanManagerImpl manager;
    private ProjectImportMappingManager mappings;
    private ProjectImportBindingVerifier verifier;
    private ProjectImportNativeTargetLoader targets;
    private ProjectArchivePackage archive;
    private ApplicationInfo app;
    private UserInfo user;

    @BeforeEach
    void setup() {
        ProjectSnapshotManagerImpl snapshots = new ProjectSnapshotManagerImpl();
        archive = snapshots.assemble(ProjectSnapshotManagerTest.mixed(), new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "source");
        app = new ApplicationInfo(); app.setApplicationId("B"); app.setTopUnit("tenant"); app.setAppStatus("T");
        app.setProjectIdentity("ZYXWVUTSRQPONMLKJIHGFE"); app.setProjectRevision(7L); app.setGeneration(2L);
        user = new UserInfo(); user.setUserCode("developer");
        ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class);
        Mockito.when(applications.getObjectById(Mockito.anyString())).thenAnswer(call -> call.getArgument(0).equals(app.getApplicationId()) ? app : null);
        ProjectExchangeManager exchange = Mockito.mock(ProjectExchangeManager.class);
        Mockito.when(exchange.uploadedArchive(Mockito.anyString(), Mockito.anyString(), Mockito.same(user))).thenReturn(archive);
        mappings = Mockito.mock(ProjectImportMappingManager.class); targets = Mockito.mock(ProjectImportNativeTargetLoader.class);
        Mockito.when(mappings.resolveMappings(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyList(), Mockito.same(targets))).thenReturn(List.of());
        verifier = Mockito.mock(ProjectImportBindingVerifier.class);
        Mockito.when(verifier.proveBindings(Mockito.any(), Mockito.any(), Mockito.anyList(), Mockito.anyList())).thenAnswer(call -> {
            Map<TypedKey, BindingProof> result = new LinkedHashMap<>();
            List<ProjectImportBindingIndex.Binding> bindings = call.getArgument(3);
            for (var binding : bindings) result.put(binding.source(), new BindingProof(binding.target(), app.getTopUnit(), app.getApplicationId(), app.getProjectIdentity(),
                    true, true, true, !"NEW".equals(binding.mode()), false, "NEW".equals(binding.mode()) ? null : "a".repeat(64), "W"));
            return result;
        });
        ProjectImportReferenceManagerImpl references = new ProjectImportReferenceManagerImpl(); ReflectionTestUtils.setField(references, "applicationInfoDao", applications);
        ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class);
        Mockito.when(modules.requireCommonModuleId("B")).thenReturn("persisted-common-identity");
        ReflectionTestUtils.setField(references, "modules", modules);
        manager = new ProjectImportPlanManagerImpl();
        ReflectionTestUtils.setField(manager, "modules", modules);
        ReflectionTestUtils.setField(manager, "applications", applications); ReflectionTestUtils.setField(manager, "exchange", exchange);
        ReflectionTestUtils.setField(manager, "snapshots", snapshots); ReflectionTestUtils.setField(manager, "mappings", mappings);
        ReflectionTestUtils.setField(manager, "targets", targets); ReflectionTestUtils.setField(manager, "verifier", verifier); ReflectionTestUtils.setField(manager, "references", references);
        ProjectImportIdentityResolver identities = new ProjectImportIdentityResolver(); ReflectionTestUtils.setField(identities, "modules", modules); ReflectionTestUtils.setField(identities, "targets", targets);
        ReflectionTestUtils.setField(manager, "identities", identities);
        ReflectionTestUtils.setField(manager, "workspace", Mockito.mock(net.locode.platform.application.service.WorkspaceSyncManager.class));
        Mockito.when(targets.loadNativeTargets(Mockito.any(), Mockito.anyList())).thenAnswer(call -> {
            Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> result = new LinkedHashMap<>();
            for (TypedKey key : (List<TypedKey>) call.getArgument(1)) result.put(key, new ProjectImportNativeTargetLoader.NativeTarget(key, true, true, false, false, "W", null, List.of(), false));
            return result;
        });
    }

    @Test
    void importedCommonBindsToTheActualStoredTargetIdentity() {
        LoadedProject source = ProjectSnapshotManagerTest.mixed();
        source.definitions().stream().filter(row -> "module".equals(row.kind())
                && "app_common".equals(row.sourceKey().getString("moduleId")))
                .forEach(row -> row.body().put("moduleType", "C"));
        archive = new ProjectSnapshotManagerImpl().assemble(source, new ProjectSnapshotRequest(
                ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL,
                List.of(), List.of()), "source");
        ProjectExchangeManager exchange = (ProjectExchangeManager) ReflectionTestUtils.getField(manager, "exchange");
        Mockito.when(exchange.uploadedArchive(Mockito.anyString(), Mockito.anyString(), Mockito.same(user))).thenReturn(archive);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject command = moduleCommand();
            command.getJSONObject("selection").getJSONArray("objectKeys").getJSONObject(0).put("portableKey", "app_common");
            JSONObject view = manager.plan("B", command, user);
            Assertions.assertTrue(view.getBooleanValue("canExecute"), view.toJSONString());
            FrozenPlan plan = manager.getFrozenPlan("B", view.getString("planId"), view.getString("fingerprint"), user);
            var binding = plan.bindings().get(TypedKey.of("module", JSONObject.of("moduleId", "app_common")));
            Assertions.assertEquals("persisted-common-identity", binding.target().key().getString("moduleId"));
            Assertions.assertEquals(ProjectImportRetentionReport.of(plan), view.getJSONObject("retention"));
            Assertions.assertEquals("EXISTING", binding.mode());
        }
    }

    @Test
    void samePackagePlansForBAndCAllocateIndependentNativeKeysAndNeverWriteMappings() {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject first = manager.plan("B", command(), user); Assertions.assertTrue(first.getBooleanValue("canExecute"), first.toJSONString());
            FrozenPlan b = manager.getFrozenPlan("B", first.getString("planId"), first.getString("fingerprint"), user);
            TypedKey source = TypedKey.of("document", JSONObject.of("docId", "plan")); String bKey = b.bindings().get(source).target().key().getString("docId");
            Assertions.assertEquals(32, bKey.length()); Assertions.assertNotEquals("plan", bKey);
            app.setApplicationId("C"); app.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV");
            JSONObject second = manager.plan("C", command(), user); Assertions.assertTrue(second.getBooleanValue("canExecute"), second.toJSONString());
            FrozenPlan c = manager.getFrozenPlan("C", second.getString("planId"), second.getString("fingerprint"), user);
            Assertions.assertNotEquals(bKey, c.bindings().get(source).target().key().getString("docId"));
            Assertions.assertEquals(archive.manifest().getString("sourceProjectIdentity"), b.archive().manifest().getString("sourceProjectIdentity"));
            Mockito.verify(mappings, Mockito.never()).recordMappings(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyList(), Mockito.any());
        }
    }

    @Test
    void frozenFactsRoundTripAndOwnerIdentityOrRevisionChangesInvalidateExecution() {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject view = manager.plan("B", command(), user); FrozenPlan frozen = manager.getFrozenPlan("B", view.getString("planId"), view.getString("fingerprint"), user);
            Assertions.assertEquals(frozen.digest(), FrozenPlan.fromFacts(frozen.toFacts(), frozen.archive()).digest());
            UserInfo other = new UserInfo(); other.setUserCode("other");
            Assertions.assertThrows(ObjectException.class, () -> manager.getFrozenPlan("B", view.getString("planId"), view.getString("fingerprint"), other));
            app.setProjectRevision(8L);
            Assertions.assertThrows(ObjectException.class, () -> manager.getFrozenPlan("B", view.getString("planId"), view.getString("fingerprint"), user));
        }
    }

    @Test
    void anExplicitSkippedPermissionIsFrozenAsPartialWithoutClaimingOrProvingItsNativeBinding() {
        JSONObject object = archive.manifest().getJSONArray("objects").stream().map(value -> (JSONObject) value)
                .filter(value -> "role".equals(value.getJSONObject("objectKey").getString("kind")) && value.getJSONObject("sourceKey").containsKey("optApiId")).findFirst().orElseThrow();
        TypedKey grant = TypedKey.of("role", object.getJSONObject("sourceKey"));
        JSONObject command = command(); command.put("selection", JSONObject.of("mode", "SELECTED", "nodeIds", new JSONArray(), "objectKeys", JSONArray.of(object.getJSONObject("objectKey"))));
        command.put("skippedObjectKeys", JSONArray.of(object.getJSONObject("objectKey")));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject preview = manager.plan("B", command, user);
            Assertions.assertTrue(preview.getBooleanValue("canExecute"), preview.toJSONString()); Assertions.assertEquals("PARTIAL", preview.getString("scope"));
            Assertions.assertEquals(1, preview.getIntValue("skippedObjects"));
            FrozenPlan plan = manager.getFrozenPlan("B", preview.getString("planId"), preview.getString("fingerprint"), user);
            Assertions.assertNull(plan.bindings().get(grant)); Assertions.assertEquals(Decision.SKIP, plan.actions().stream().filter(value -> value.sourceKey().equals(grant)).findFirst().orElseThrow().decision());
            Assertions.assertEquals(plan.digest(), FrozenPlan.fromFacts(plan.toFacts(), plan.archive()).digest());
            JSONObject invalid = command(); invalid.put("skippedObjectKeys", JSONArray.of(JSONObject.of("kind", "role", "portableKey", "not-in-this-selection")));
            Assertions.assertThrows(ObjectException.class, () -> manager.plan("B", invalid, user));
        }
    }

    @Test
    void unverifiedNewTargetKeepsPreciseDiagnosticsAndCannotBecomeAnExecutablePlan() {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Mockito.when(verifier.proveBindings(Mockito.any(), Mockito.any(), Mockito.anyList(), Mockito.anyList())).thenReturn(Map.of());
            JSONObject view = manager.plan("B", command(), user); Assertions.assertFalse(view.getBooleanValue("canExecute"));
            Assertions.assertTrue(view.getJSONArray("diagnostics").stream().anyMatch(row -> "import.reference.binding_unverified".equals(((JSONObject) row).getString("code"))));
            Assertions.assertThrows(ObjectException.class, () -> manager.getFrozenPlan("B", view.getString("planId"), view.getString("fingerprint"), user));
        }
    }

    @Test
    void unavailableMappedFileKeepsItsIdentityAndIsRestoredOrRecreatedWithoutAnUnrelatedRebind() {
        TypedKey source = TypedKey.of("document", JSONObject.of("docId", "plan"));
        TypedKey oldTarget = TypedKey.of("document", JSONObject.of("docId", "old-document"));
        TypedKey newTarget = TypedKey.of("document", JSONObject.of("docId", "prepared-document"));
        ApplicationImportMapping prior = new ApplicationImportMapping(); prior.setMappingId("M".repeat(22)); prior.setObjectKind("document");
        prior.setTargetKeyJson(oldTarget.keyJson()); prior.setMappingMode("CREATED"); prior.setLastSourceDigest("b".repeat(64));
        prior.setLastImportedTargetDigest("c".repeat(64)); prior.setLastOperationId("O".repeat(22));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            for (var state : List.of(ProjectImportMappingManager.TargetState.MISSING, ProjectImportMappingManager.TargetState.RECYCLED)) {
                Mockito.when(mappings.resolveMappings(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyList(), Mockito.same(targets)))
                        .thenReturn(List.of(new ProjectImportMappingManager.ResolvedMapping(source.projectMappingKey(), prior, null, false, state)));
                JSONObject preview = manager.plan("B", command(), user);
                Assertions.assertTrue(preview.getBooleanValue("canExecute"), preview.toJSONString());
                FrozenPlan frozen = manager.getFrozenPlan("B", preview.getString("planId"), preview.getString("fingerprint"), user);
                var action = frozen.actions().stream().filter(value -> source.equals(value.sourceKey())).findFirst().orElseThrow();
                Assertions.assertEquals(state == ProjectImportMappingManager.TargetState.MISSING ? Decision.CREATE : Decision.UPDATE, action.decision());
                Assertions.assertEquals("CREATED", action.mappingMode()); Assertions.assertTrue(action.confirmedUpdate());
                Assertions.assertEquals(oldTarget, frozen.bindings().get(source).target());
                Assertions.assertEquals(oldTarget.projectMappingKey(), action.expectedMapping().targetKey());
                Assertions.assertEquals(frozen.digest(), FrozenPlan.fromFacts(frozen.toFacts(), frozen.archive()).digest());
                JSONObject explicit = command(); explicit.put("resourceBindings", JSONArray.of(JSONObject.of("source", JSONObject.of("kind", "document", "portableKey", "plan"), "target", newTarget.key())));
                Assertions.assertThrows(ObjectException.class, () -> manager.plan("B", explicit, user));
            }
        }
    }

    @Test
    void anAvailableMappedTargetCannotBeSilentlyRetargetedEvenWithConfirmation() {
        TypedKey source = TypedKey.of("document", JSONObject.of("docId", "plan"));
        ApplicationImportMapping prior = new ApplicationImportMapping(); prior.setObjectKind("document"); prior.setTargetKeyJson("{\"docId\":\"old-document\"}");
        Mockito.when(mappings.resolveMappings(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyList(), Mockito.same(targets)))
                .thenReturn(List.of(new ProjectImportMappingManager.ResolvedMapping(source.projectMappingKey(), prior, "a".repeat(64), false, ProjectImportMappingManager.TargetState.AVAILABLE)));
        JSONObject explicit = command(); explicit.put("resourceBindings", JSONArray.of(JSONObject.of("source", JSONObject.of("kind", "document", "portableKey", "plan"), "target", JSONObject.of("docId", "new-document"))));
        explicit.put("confirmedUpdateKeys", JSONArray.of(JSONObject.of("kind", "document", "portableKey", "plan")));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) { Assertions.assertThrows(ObjectException.class, () -> manager.plan("B", explicit, user)); }
    }

    @Test
    void externalBuiltInAndTenantRolesBindExistingWhileProjectRolesAndTheirPowersAreImported() {
        roleArchive();
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject command = command(); command.put("selection", JSONObject.of("mode", "ALL", "nodeIds", new JSONArray(), "objectKeys", new JSONArray()));
            JSONObject view = manager.plan("B", command, user);
            Assertions.assertTrue(view.getBooleanValue("canExecute"), view.toJSONString());
            FrozenPlan frozen = manager.getFrozenPlan("B", view.getString("planId"), view.getString("fingerprint"), user);
            for (String id : List.of("public", "tenant-role")) {
                TypedKey source = TypedKey.of("role", JSONObject.of("roleCode", id));
                var binding = frozen.bindings().get(source);
                Assertions.assertEquals(source, binding.target()); Assertions.assertEquals("EXISTING", binding.mode()); Assertions.assertEquals("R", binding.requiredAccess());
                var action = frozen.actions().stream().filter(value -> source.equals(value.sourceKey())).findFirst().orElseThrow();
                Assertions.assertEquals(Decision.KEEP_TARGET, action.decision()); Assertions.assertNull(action.mappingMode());
                Assertions.assertNull(action.expectedMapping());
                TypedKey power = TypedKey.of("role", JSONObject.of("roleCode", id, "optApiId", "business"));
                Assertions.assertEquals(id, frozen.bindings().get(power).target().key().getString("roleCode"));
                Assertions.assertEquals(Decision.CREATE, frozen.actions().stream().filter(value -> power.equals(value.sourceKey())).findFirst().orElseThrow().decision());
            }
            TypedKey project = TypedKey.of("role", JSONObject.of("roleCode", "project-role"));
            Assertions.assertEquals("NEW", frozen.bindings().get(project).mode()); Assertions.assertNotEquals(project, frozen.bindings().get(project).target());
            Assertions.assertEquals(Decision.CREATE, frozen.actions().stream().filter(value -> project.equals(value.sourceKey())).findFirst().orElseThrow().decision());
            Assertions.assertEquals(frozen.digest(), FrozenPlan.fromFacts(frozen.toFacts(), frozen.archive()).digest());
            Mockito.verify(mappings).resolveMappings(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.argThat(keys -> !keys.contains(TypedKey.of("role", JSONObject.of("roleCode", "public")).projectMappingKey())
                    && !keys.contains(TypedKey.of("role", JSONObject.of("roleCode", "tenant-role")).projectMappingKey())), Mockito.same(targets));
        }
    }

    @Test
    void missingNativePermissionTargetsReturnAnErrorPlanWithBindingAndExplicitSkipExits() {
        LoadedProject original = ProjectSnapshotManagerTest.mixed();
        TypedKey grant = TypedKey.of("role", JSONObject.of("roleCode", "missing-role", "optApiId", "missing-api"));
        List<SnapshotDefinition> sourceDefinitions = new java.util.ArrayList<>();
        original.definitions().stream().filter(value -> "application".equals(value.kind())).forEach(sourceDefinitions::add);
        sourceDefinitions.add(new SnapshotDefinition("role", grant.key(), "CURRENT", null, null, "PROJECT",
                JSONObject.of("roleCode", "missing-role", "optApiId", "missing-api", "powerType", "A")));
        archive = new ProjectSnapshotManagerImpl().assemble(new LoadedProject(original.application(), new JSONObject(), sourceDefinitions, new JSONArray()),
                new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "source");
        ProjectExchangeManager exchange = (ProjectExchangeManager) ReflectionTestUtils.getField(manager, "exchange");
        Mockito.when(exchange.uploadedArchive(Mockito.anyString(), Mockito.anyString(), Mockito.same(user))).thenReturn(archive);
        JSONObject command = command(); command.put("selection", JSONObject.of("mode", "ALL", "nodeIds", new JSONArray(), "objectKeys", new JSONArray()));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject preview = manager.plan("B", command, user);
            Assertions.assertFalse(preview.getBooleanValue("canExecute"));
            Assertions.assertEquals(2, preview.getJSONArray("diagnostics").stream().map(value -> (JSONObject) value)
                    .filter(value -> "native_dependency_unbound".equals(value.getString("code")) && "ERROR".equals(value.getString("severity"))).count());
            Assertions.assertTrue(preview.getJSONArray("actions").stream().map(value -> (JSONObject) value)
                    .anyMatch(value -> "role".equals(value.getJSONObject("sourceKey").getString("kind")) && grant.key().equals(value.getJSONObject("sourceKey").getJSONObject("key"))));
            Assertions.assertThrows(ObjectException.class, () -> manager.getFrozenPlan("B", preview.getString("planId"), preview.getString("fingerprint"), user));

            JSONObject skipped = new JSONObject(command); skipped.put("skippedObjectKeys", JSONArray.of(JSONObject.of("kind", "role", "portableKey", grant.portableKey())));
            Assertions.assertTrue(skipped.containsKey("targetDirectoryId")); Assertions.assertNull(skipped.get("targetDirectoryId"));
            JSONObject skipView = manager.plan("B", skipped, user); Assertions.assertTrue(skipView.getBooleanValue("canExecute"), skipView.toJSONString());
            FrozenPlan skipPlan = manager.getFrozenPlan("B", skipView.getString("planId"), skipView.getString("fingerprint"), user);
            Assertions.assertTrue(skipPlan.bindings().bindings().isEmpty()); Assertions.assertEquals("PARTIAL", skipView.getString("scope"));
            Assertions.assertEquals(Decision.SKIP, skipPlan.actions().stream().filter(value -> grant.equals(value.sourceKey())).findFirst().orElseThrow().decision());

            JSONObject bound = new JSONObject(command); bound.put("resourceBindings", JSONArray.of(
                    JSONObject.of("source", JSONObject.of("kind", "role", "portableKey", "missing-role"), "target", JSONObject.of("roleCode", "authorized-role")),
                    JSONObject.of("source", JSONObject.of("kind", "api", "portableKey", "missing-api"), "target", JSONObject.of("optApiId", "authorized-api"))));
            JSONObject boundView = manager.plan("B", bound, user); Assertions.assertTrue(boundView.getBooleanValue("canExecute"), boundView.toJSONString());
            FrozenPlan plan = manager.getFrozenPlan("B", boundView.getString("planId"), boundView.getString("fingerprint"), user);
            Assertions.assertEquals(JSONObject.of("roleCode", "authorized-role", "optApiId", "authorized-api"), plan.bindings().get(grant).target().key());
            Assertions.assertEquals("EXISTING", plan.bindings().get(TypedKey.of("role", JSONObject.of("roleCode", "missing-role"))).mode());
            Mockito.verify(mappings, Mockito.never()).recordMappings(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyList(), Mockito.any());
        }
    }

    @Test
    void missingOrUnauthorizedExternalRoleProofCannotBeTurnedIntoAnExecutablePlan() {
        roleArchive();
        Mockito.doAnswer(call -> {
            Map<TypedKey, BindingProof> result = new LinkedHashMap<>();
            for (var binding : call.<List<ProjectImportBindingIndex.Binding>>getArgument(3)) {
                boolean publicRole = "role".equals(binding.source().kind()) && binding.source().key().size() == 1 && "public".equals(binding.source().key().getString("roleCode"));
                boolean tenantRole = "role".equals(binding.source().kind()) && binding.source().key().size() == 1 && "tenant-role".equals(binding.source().key().getString("roleCode"));
                result.put(binding.source(), new BindingProof(binding.target(), app.getTopUnit(), app.getApplicationId(), app.getProjectIdentity(), !tenantRole, true, true,
                        !publicRole && !"NEW".equals(binding.mode()), false, "NEW".equals(binding.mode()) || publicRole ? null : "a".repeat(64), "W"));
            }
            return result;
        }).when(verifier).proveBindings(Mockito.any(), Mockito.any(), Mockito.anyList(), Mockito.anyList());
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject command = command(); command.put("selection", JSONObject.of("mode", "ALL", "nodeIds", new JSONArray(), "objectKeys", new JSONArray()));
            JSONObject view = manager.plan("B", command, user); Assertions.assertFalse(view.getBooleanValue("canExecute"));
            Assertions.assertEquals(2, view.getJSONArray("diagnostics").stream().map(value -> (JSONObject) value).filter(value -> "import.reference.binding_unverified".equals(value.getString("code"))).count());
            Assertions.assertThrows(ObjectException.class, () -> manager.getFrozenPlan("B", view.getString("planId"), view.getString("fingerprint"), user));
        }
    }

    private void roleArchive() {
        LoadedProject original = ProjectSnapshotManagerTest.mixed(); List<SnapshotDefinition> definitions = new java.util.ArrayList<>();
        original.definitions().stream().filter(value -> "application".equals(value.kind()) || "module".equals(value.kind()) && "business".equals(value.sourceKey().getString("moduleId"))).forEach(definitions::add);
        for (String id : List.of("public", "tenant-role", "project-role")) {
            String type = "public".equals(id) ? "F" : "tenant-role".equals(id) ? "D" : "S";
            definitions.add(new SnapshotDefinition("role", JSONObject.of("roleCode", id), "CURRENT", null, null, "S".equals(type) ? "PROJECT" : "TENANT",
                    JSONObject.of("roleCode", id, "roleType", type, "topUnit", "F".equals(type) ? "system" : "tenant", "applicationId", "S".equals(type) ? "app" : null)));
            definitions.add(new SnapshotDefinition("role", JSONObject.of("roleCode", id, "optApiId", "business"), "CURRENT", null, null, "PROJECT",
                    JSONObject.of("roleCode", id, "optApiId", "business", "powerType", "M")));
        }
        archive = new ProjectSnapshotManagerImpl().assemble(new LoadedProject(original.application(), new JSONObject(), definitions, new JSONArray()),
                new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "source");
        ProjectExchangeManager exchange = (ProjectExchangeManager) ReflectionTestUtils.getField(manager, "exchange");
        Mockito.when(exchange.uploadedArchive(Mockito.anyString(), Mockito.anyString(), Mockito.same(user))).thenReturn(archive);
    }

    @Test
    void numericGenerationUnknownFieldsAndUnmappedUpdateConfirmationAreRejected() {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject numeric = command(); numeric.put("expectedGeneration", 2);
            Assertions.assertThrows(ObjectException.class, () -> manager.plan("B", numeric, user));
            JSONObject forged = command(); forged.put("topUnit", "forged");
            Assertions.assertThrows(ObjectException.class, () -> manager.plan("B", forged, user));
            JSONObject confirmation = command(); confirmation.put("confirmedUpdateKeys", JSONArray.of(JSONObject.of("kind", "document", "portableKey", "plan")));
            Assertions.assertThrows(ObjectException.class, () -> manager.plan("B", confirmation, user));
        }
    }

    @Test
    void aFreeNativeSourceIdIsPreservedAndAnOccupiedOriginalIdAllocatesAnIndependentKey() {
        TypedKey source = TypedKey.of("module", JSONObject.of("moduleId", "business"));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Mockito.when(targets.sourceIdentityTarget(Mockito.same(app), Mockito.eq(source), Mockito.anyList(), Mockito.eq(false)))
                    .thenReturn(new ProjectImportNativeTargetLoader.SourceIdentityTarget(new SourceIdentity("business", false, false), null));
            JSONObject free = manager.plan("B", moduleCommand(), user);
            Assertions.assertTrue(free.getBooleanValue("canExecute"), free.toJSONString());
            FrozenPlan preserved = manager.getFrozenPlan("B", free.getString("planId"), free.getString("fingerprint"), user);
            Assertions.assertEquals(source, preserved.bindings().get(source).target());
            Assertions.assertEquals(new SourceIdentity("business", false, false), preserved.actions().stream().filter(value -> source.equals(value.sourceKey())).findFirst().orElseThrow().sourceIdentity());
            Mockito.when(targets.sourceIdentityTarget(Mockito.same(app), Mockito.eq(source), Mockito.anyList(), Mockito.eq(false)))
                    .thenReturn(new ProjectImportNativeTargetLoader.SourceIdentityTarget(new SourceIdentity("business", false, true), null));
            JSONObject occupied = manager.plan("B", moduleCommand(), user);
            Assertions.assertTrue(occupied.getBooleanValue("canExecute"), occupied.toJSONString());
            FrozenPlan independent = manager.getFrozenPlan("B", occupied.getString("planId"), occupied.getString("fingerprint"), user);
            Assertions.assertNotEquals(source, independent.bindings().get(source).target());
            Assertions.assertEquals(22, independent.bindings().get(source).target().key().getString("moduleId").length());
        }
    }

    @Test
    void firstSameSourceIdentityMatchRequiresExplicitUpdateConfirmationAndFreezesItsEvidence() {
        TypedKey source = TypedKey.of("module", JSONObject.of("moduleId", "business"));
        TypedKey target = TypedKey.of("module", JSONObject.of("moduleId", "local-business"));
        SourceIdentity evidence = new SourceIdentity("business", true, true);
        Mockito.when(targets.sourceIdentityTarget(Mockito.same(app), Mockito.eq(source), Mockito.anyList(), Mockito.eq(false)))
                .thenReturn(new ProjectImportNativeTargetLoader.SourceIdentityTarget(evidence, target));
        ModuleInfo existing = new ModuleInfo(); existing.setModuleId("local-business"); existing.setApplicationId("B");
        existing.setModuleType("O"); existing.setModuleName("Current local business"); existing.setSourceId("business");
        List<ProjectImportDefinition> actual = List.of(ProjectImportDefinition.of("module", target.key(), "CURRENT", null, "PROJECT", null, ProjectImportNativeKeys.entity(existing)));
        String actualDigest = ProjectImportNativeTargetLoader.portableDigest("module", actual);
        Mockito.when(targets.loadNativeTargets(Mockito.same(app), Mockito.anyList())).thenReturn(Map.of(target,
                new ProjectImportNativeTargetLoader.NativeTarget(target, true, true, true, false, "W", actualDigest, actual, false)));
        Mockito.when(verifier.proveBindings(Mockito.any(), Mockito.any(), Mockito.anyList(), Mockito.anyList())).thenAnswer(call -> {
            Map<TypedKey, BindingProof> result = new LinkedHashMap<>();
            for (var binding : call.<List<ProjectImportBindingIndex.Binding>>getArgument(3)) result.put(binding.source(), new BindingProof(binding.target(),
                    app.getTopUnit(), app.getApplicationId(), app.getProjectIdentity(), true, true, true, !"NEW".equals(binding.mode()), false,
                    target.equals(binding.target()) ? actualDigest : "NEW".equals(binding.mode()) ? null : "a".repeat(64), "W"));
            return result;
        });
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject unconfirmed = manager.plan("B", moduleCommand(), user);
            Assertions.assertFalse(unconfirmed.getBooleanValue("canExecute"));
            Assertions.assertTrue(unconfirmed.getJSONArray("diagnostics").stream().anyMatch(value -> "update_confirmation_required".equals(((JSONObject) value).getString("code"))
                    && "EXISTING_SOURCE_ID_CONTENT_DIFFERENT".equals(((JSONObject) value).getString("reason"))));
            JSONObject command = moduleCommand(); command.put("confirmedUpdateKeys", JSONArray.of(JSONObject.of("kind", "module", "portableKey", "business")));
            JSONObject view = manager.plan("B", command, user);
            Assertions.assertTrue(view.getBooleanValue("canExecute"), view.toJSONString());
            FrozenPlan frozen = manager.getFrozenPlan("B", view.getString("planId"), view.getString("fingerprint"), user);
            var action = frozen.actions().stream().filter(value -> source.equals(value.sourceKey())).findFirst().orElseThrow();
            Assertions.assertEquals(Decision.UPDATE, action.decision()); Assertions.assertEquals("BOUND", action.mappingMode()); Assertions.assertNull(action.expectedMapping());
            Assertions.assertEquals(target, frozen.bindings().get(source).target()); Assertions.assertEquals(evidence, action.sourceIdentity());
            Assertions.assertEquals(frozen.digest(), FrozenPlan.fromFacts(frozen.toFacts(), frozen.archive()).digest());
            JSONObject drift = frozen.toFacts(); drift.getJSONArray("actions").stream().map(value -> (JSONObject) value).filter(value -> value.getJSONObject("sourceIdentity") != null).findFirst().orElseThrow().getJSONObject("sourceIdentity").put("originalIdOccupied", false);
            Assertions.assertThrows(ObjectException.class, () -> FrozenPlan.fromFacts(drift, frozen.archive()));
        }
    }

    private static JSONObject moduleCommand() {
        JSONObject command = command(); command.put("selection", JSONObject.of("mode", "SELECTED", "nodeIds", new JSONArray(), "objectKeys", JSONArray.of(JSONObject.of("kind", "module", "portableKey", "business")))); return command;
    }

    private static JSONObject command() {
        return JSONObject.of("uploadId", "uploaded-original", "selection", JSONObject.of("mode", "SELECTED", "nodeIds", new JSONArray(), "objectKeys", JSONArray.of(JSONObject.of("kind", "document", "portableKey", "plan"))),
                "targetDirectoryId", null, "moduleBindings", new JSONArray(), "resourceBindings", new JSONArray(), "confirmedUpdateKeys", new JSONArray(), "expectedRevision", "7", "expectedGeneration", "2");
    }
}
