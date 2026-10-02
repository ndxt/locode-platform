package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectExchangeManager;
import net.locode.platform.application.service.ProjectImportApplyManager.FrozenPlan;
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
                    true, true, true, !"NEW".equals(binding.mode()), false, "NEW".equals(binding.mode()) ? null : "a".repeat(64), "W", binding.exactVersions()));
            return result;
        });
        ProjectImportReferenceManagerImpl references = new ProjectImportReferenceManagerImpl(); ReflectionTestUtils.setField(references, "applicationInfoDao", applications);
        manager = new ProjectImportPlanManagerImpl();
        ReflectionTestUtils.setField(manager, "applications", applications); ReflectionTestUtils.setField(manager, "exchange", exchange);
        ReflectionTestUtils.setField(manager, "snapshots", snapshots); ReflectionTestUtils.setField(manager, "mappings", mappings);
        ReflectionTestUtils.setField(manager, "targets", targets); ReflectionTestUtils.setField(manager, "verifier", verifier); ReflectionTestUtils.setField(manager, "references", references);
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
    void unverifiedNewTargetKeepsPreciseDiagnosticsAndCannotBecomeAnExecutablePlan() {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Mockito.when(verifier.proveBindings(Mockito.any(), Mockito.any(), Mockito.anyList(), Mockito.anyList())).thenReturn(Map.of());
            JSONObject view = manager.plan("B", command(), user); Assertions.assertFalse(view.getBooleanValue("canExecute"));
            Assertions.assertTrue(view.getJSONArray("diagnostics").stream().anyMatch(row -> "import.reference.binding_unverified".equals(((JSONObject) row).getString("code"))));
            Assertions.assertThrows(ObjectException.class, () -> manager.getFrozenPlan("B", view.getString("planId"), view.getString("fingerprint"), user));
        }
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

    private static JSONObject command() {
        return JSONObject.of("uploadId", "uploaded-original", "selection", JSONObject.of("mode", "SELECTED", "nodeIds", new JSONArray(), "objectKeys", JSONArray.of(JSONObject.of("kind", "document", "portableKey", "plan"))),
                "targetDirectoryId", null, "moduleBindings", new JSONArray(), "resourceBindings", new JSONArray(), "confirmedUpdateKeys", new JSONArray(), "expectedRevision", "7", "expectedGeneration", "2");
    }
}
