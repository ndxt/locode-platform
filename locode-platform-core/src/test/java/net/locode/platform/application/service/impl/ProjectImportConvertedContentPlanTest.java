package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationImportMapping;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectExchangeManager;
import net.locode.platform.application.service.ProjectImportApplyManager.Decision;
import net.locode.platform.application.service.ProjectImportApplyManager.FrozenPlan;
import net.locode.platform.application.service.ProjectImportBindingVerifier;
import net.locode.platform.application.service.ProjectImportBindingVerifier.BindingProof;
import net.locode.platform.application.service.ProjectImportMappingManager;
import net.locode.platform.application.service.ProjectImportMappingManager.ExpectedMapping;
import net.locode.platform.application.service.ProjectImportMappingManager.ResolvedMapping;
import net.locode.platform.application.service.ProjectImportReferenceManager.ConvertedDefinition;
import net.locode.platform.dde.po.OptApiDraft;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.page.po.PageDefine;
import net.locode.platform.page.po.PageDraft;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.workflow.po.FlowInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.*;

/** Actual snapshot, reference conversion and native portable digests; database ownership is covered by the H2 binding tests. */
class ProjectImportConvertedContentPlanTest {
    @Test
    void unchangedTargetBaselineAllowsConvertedReferenceUpdatesWithoutManualConfirmation() throws ClassNotFoundException {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            for (String kind : List.of("module", "page", "api", "flow")) {
                Fixture fixture = fixture(kind);
                TypedKey key = source(kind); ResolvedMapping prior = fixture.prior().get(key);
                Assertions.assertFalse(prior.targetChanged());
                Assertions.assertEquals(prior.mapping().getLastImportedTargetDigest(), prior.currentTargetDigest());
                JSONObject view = fixture.manager().plan("B", command(), fixture.user());
                Assertions.assertTrue(view.getBooleanValue("canExecute"), view.toJSONString());
                FrozenPlan frozen = fixture.manager().getFrozenPlan("B", view.getString("planId"), view.getString("fingerprint"), fixture.user());
                Assertions.assertEquals(1, frozen.actions().stream().filter(action -> action.decision() == Decision.UPDATE).count());
                var action = frozen.actions().stream().filter(value -> value.sourceKey().equals(key)).findFirst().orElseThrow();
                Assertions.assertEquals(Decision.UPDATE, action.decision()); Assertions.assertTrue(action.confirmedUpdate());
                Assertions.assertEquals(ApplicationImportMapping.MODE_CREATED, action.mappingMode());
                Assertions.assertEquals(ExpectedMapping.of(prior.mapping()), action.expectedMapping());
                Assertions.assertEquals("7", view.getString("expectedRevision")); Assertions.assertEquals("2", view.getString("expectedGeneration"));
                Assertions.assertEquals(frozen.digest(), FrozenPlan.fromFacts(frozen.toFacts(), frozen.archive()).digest());
                Assertions.assertEquals(fixture.archive().manifest().getString("contentDigest"), frozen.archive().manifest().getString("contentDigest"));
                if ("api".equals(kind)) {
                    JSONObject api = fixture.converted().get(key).body();
                    Assertions.assertEquals("target-flow", JSON.parseObject(api.getString("dataOptDescJson")).getJSONArray("nodes").getJSONObject(0)
                            .getJSONObject("callParams").getJSONObject("queryParams").getString("flowCode"));
                    Assertions.assertEquals("target-flow", api.getJSONObject("schemaProps").getJSONObject("gatewayEditorDocument").getJSONArray("nodes")
                            .getJSONObject(0).getJSONObject("config").getJSONObject("queryParams").getString("flowCode"));
                }
                assertReadOnly(fixture);
            }
        }
    }

    @Test
    void identicalConvertedNativeDraftsReuseExistingKeysWithoutAdvancingCountersOrChangingMappingCas() throws ClassNotFoundException {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Fixture fixture = fixture(null); JSONObject view = fixture.manager().plan("B", command(), fixture.user());
            Assertions.assertTrue(view.getBooleanValue("canExecute"), view.toJSONString());
            FrozenPlan frozen = fixture.manager().getFrozenPlan("B", view.getString("planId"), view.getString("fingerprint"), fixture.user());
            Assertions.assertTrue(frozen.actions().stream().allMatch(action -> action.decision() == Decision.REUSE || action.decision() == Decision.KEEP_TARGET));
            for (var action : frozen.actions()) {
                ResolvedMapping prior = fixture.prior().get(action.sourceKey());
                if (prior == null) { Assertions.assertEquals(Decision.KEEP_TARGET, action.decision()); continue; }
                Assertions.assertEquals(ExpectedMapping.of(prior.mapping()), action.expectedMapping());
                Assertions.assertEquals(prior.mapping().getTargetKeyJson(), frozen.bindings().get(action.sourceKey()).target().keyJson());
            }
            for (String kind : List.of("page", "api", "flow")) {
                var actual = fixture.nativeTargets().get(target(source(kind)));
                Assertions.assertEquals(Set.of("DRAFT", "PUBLISHED"), actual.definitions().stream().map(ProjectImportDefinition::state).collect(java.util.stream.Collectors.toSet()));
                Assertions.assertNotEquals(actual.contentDigest(), ProjectImportNativeTargetLoader.portableDigest(kind,
                        actual.definitions().stream().filter(value -> "DRAFT".equals(value.state())).toList()));
            }
            Assertions.assertEquals(frozen.digest(), FrozenPlan.fromFacts(frozen.toFacts(), frozen.archive()).digest());
            assertReadOnly(fixture);
        }
    }

    @Test
    void unchangedPublishedOnlyTargetsAllowDraftCreationWhileKeepingTheWholeDefinitionCas() throws ClassNotFoundException {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            for (String kind : List.of("page", "api", "flow")) {
                Fixture fixture = fixture(null); TypedKey key = source(kind); var original = fixture.nativeTargets().get(target(key));
                List<ProjectImportDefinition> formal = original.definitions().stream().filter(value -> "PUBLISHED".equals(value.state())).toList();
                String digest = ProjectImportNativeTargetLoader.portableDigest(kind, formal);
                fixture.nativeTargets().put(target(key), nativeTarget(target(key), formal, digest));
                fixture.actualDigests().put(key, digest); ResolvedMapping old = fixture.prior().get(key);
                old.mapping().setLastImportedTargetDigest(digest);
                fixture.prior().put(key, new ResolvedMapping(old.sourceKey(), old.mapping(), digest, false, old.targetState()));
                JSONObject view = fixture.manager().plan("B", command(), fixture.user()); Assertions.assertTrue(view.getBooleanValue("canExecute"), view.toJSONString());
                FrozenPlan frozen = fixture.manager().getFrozenPlan("B", view.getString("planId"), view.getString("fingerprint"), fixture.user());
                Assertions.assertEquals(1, frozen.actions().stream().filter(value -> value.decision() == Decision.UPDATE).count());
                Assertions.assertEquals(digest, frozen.bindings().get(key).expectedTargetDigest());
                Assertions.assertEquals(formal, fixture.nativeTargets().get(target(key)).definitions());
                assertReadOnly(fixture);
            }
        }
    }

    @Test
    void sourceOnlyUpdatesAreAuthorizedWithoutConfirmationsWhileKeepingThePreviousMappingCas() throws ClassNotFoundException {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            for (String kind : List.of("module", "page", "api", "flow", "document")) {
                Fixture fixture = fixture(null); TypedKey key = source(kind); ResolvedMapping prior = fixture.prior().get(key);
                prior.mapping().setLastSourceDigest("b".repeat(64));
                JSONObject view = fixture.manager().plan("B", command(), fixture.user());
                Assertions.assertTrue(view.getBooleanValue("canExecute"), view.toJSONString());
                FrozenPlan frozen = fixture.manager().getFrozenPlan("B", view.getString("planId"), view.getString("fingerprint"), fixture.user());
                var action = frozen.actions().stream().filter(value -> value.sourceKey().equals(key)).findFirst().orElseThrow();
                Assertions.assertEquals(Decision.UPDATE, action.decision()); Assertions.assertTrue(action.confirmedUpdate());
                Assertions.assertEquals(ExpectedMapping.of(prior.mapping()), action.expectedMapping());
                Assertions.assertEquals(prior.currentTargetDigest(), frozen.bindings().get(key).expectedTargetDigest());
                assertReadOnly(fixture);
            }
        }
    }

    @Test
    void targetDriftRequiresExplicitConfirmationEvenWithSourceChangesOrAnAlreadyMatchingDraft() throws ClassNotFoundException {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            for (boolean sourceChanged : List.of(false, true)) for (boolean convertedChanged : List.of(false, true)) {
                Fixture fixture = fixture(convertedChanged ? "api" : null); TypedKey key = source("api"); ResolvedMapping prior = fixture.prior().get(key);
                prior.mapping().setLastImportedTargetDigest("b".repeat(64));
                if (sourceChanged) prior.mapping().setLastSourceDigest("c".repeat(64));
                fixture.prior().put(key, new ResolvedMapping(prior.sourceKey(), prior.mapping(), prior.currentTargetDigest(), true, prior.targetState()));
                JSONObject rejected = fixture.manager().plan("B", command(), fixture.user());
                Assertions.assertFalse(rejected.getBooleanValue("canExecute"), rejected.toJSONString());
                List<JSONObject> errors = rejected.getJSONArray("diagnostics").stream().map(value -> (JSONObject) value).filter(value -> "ERROR".equals(value.getString("severity"))).toList();
                Assertions.assertEquals(1, errors.size(), rejected.toJSONString());
                Assertions.assertEquals("update_confirmation_required", errors.get(0).getString("code"));
                Assertions.assertEquals("TARGET_CHANGED", errors.get(0).getString("reason"));
                Assertions.assertThrows(ObjectException.class, () -> fixture.manager().getFrozenPlan("B", rejected.getString("planId"), rejected.getString("fingerprint"), fixture.user()));
                JSONObject confirmed = command(); confirmed.put("confirmedUpdateKeys", JSONArray.of(JSONObject.of("kind", "api", "portableKey", key.portableKey())));
                JSONObject view = fixture.manager().plan("B", confirmed, fixture.user());
                Assertions.assertTrue(view.getBooleanValue("canExecute"), view.toJSONString());
                FrozenPlan frozen = fixture.manager().getFrozenPlan("B", view.getString("planId"), view.getString("fingerprint"), fixture.user());
                var action = frozen.actions().stream().filter(value -> value.sourceKey().equals(key)).findFirst().orElseThrow();
                Assertions.assertEquals(Decision.UPDATE, action.decision()); Assertions.assertTrue(action.confirmedUpdate());
                Assertions.assertEquals(ExpectedMapping.of(prior.mapping()), action.expectedMapping());
                Assertions.assertEquals(prior.currentTargetDigest(), frozen.bindings().get(key).expectedTargetDigest());
                assertReadOnly(fixture);
            }
        }
    }

    @Test
    void aChangedFullNativeProofBetweenBindingAndDraftReadCannotProduceAPlan() throws ClassNotFoundException {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Fixture fixture = fixture(null); TypedKey target = target(source("api")); var original = fixture.nativeTargets().get(target);
            fixture.nativeTargets().put(target, nativeTarget(target, original.definitions(), "b".repeat(64)));
            Assertions.assertThrows(ObjectException.class, () -> fixture.manager().plan("B", command(), fixture.user()));
            assertReadOnly(fixture);
        }
    }

    @Test
    void boundTablesAndRelationsRemainReferenceOnlyAndActualBindingDriftStillBlocks() throws ClassNotFoundException {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Fixture fixture = fixture(null);
            for (String kind : List.of("table", "relation")) fixture.prior().get(source(kind)).mapping().setLastSourceDigest("b".repeat(64));
            JSONObject view = fixture.manager().plan("B", command(), fixture.user());
            Assertions.assertTrue(view.getBooleanValue("canExecute"), view.toJSONString());
            FrozenPlan frozen = fixture.manager().getFrozenPlan("B", view.getString("planId"), view.getString("fingerprint"), fixture.user());
            for (String kind : List.of("table", "relation")) {
                var action = frozen.actions().stream().filter(value -> value.sourceKey().equals(source(kind))).findFirst().orElseThrow();
                Assertions.assertEquals(Decision.REUSE, action.decision()); Assertions.assertEquals(ApplicationImportMapping.MODE_BOUND, action.mappingMode());
            }
            TypedKey table = source("table"); ResolvedMapping prior = fixture.prior().get(table);
            fixture.prior().put(table, new ResolvedMapping(prior.sourceKey(), prior.mapping(), prior.currentTargetDigest(), true, prior.targetState()));
            JSONObject drift = fixture.manager().plan("B", command(), fixture.user());
            Assertions.assertFalse(drift.getBooleanValue("canExecute"));
            Assertions.assertTrue(drift.getJSONArray("diagnostics").stream().anyMatch(value -> "binding_target_changed".equals(((JSONObject) value).getString("code"))));
            assertReadOnly(fixture);
        }
    }

    private static Fixture fixture(String changedKind) throws ClassNotFoundException {
        ApplicationInfo sourceApp = application("A", "ABCDEFGHIJKLMNOPQRSTUV", 3L, 0L);
        ApplicationInfo targetApp = application("B", "ZYXWVUTSRQPONMLKJIHGFE", 7L, 2L);
        UserInfo user = new UserInfo(); user.setUserCode("developer");
        ProjectSnapshotManagerImpl snapshots = new ProjectSnapshotManagerImpl();
        List<SnapshotDefinition> rows = new ArrayList<>();
        rows.add(new SnapshotDefinition("application", JSONObject.of("applicationId", "A"), "CURRENT", null, null, "PROJECT",
                JSONObject.of("applicationId", "A", "topUnit", "tenant", "appName", "Source application", "appSetUp", new JSONObject())));
        rows.add(row("module", JSONObject.of("moduleId", "source-parent", "applicationId", "A", "moduleType", "O")));
        rows.add(row("module", JSONObject.of("moduleId", "source-module", "applicationId", "A", "moduleType", "O", "preModuleId", "source-parent")));
        rows.add(row("page", JSONObject.of("pageId", "source-page", "applicationId", "A", "moduleId", "source-module", "pageDefinition", "{\"body\":{\"componentName\":\"div\"}}", "dataStructure", "{}")));
        JSONObject params = JSONObject.of("flowCode", "source-flow", "userCode", JSONObject.of("__type__", "variable", "value", "input.actor"));
        JSONObject config = JSONObject.of("taskType", "all", "queryParams", params);
        rows.add(row("api", JSONObject.of("optApiId", "source-api", "applicationId", "A", "moduleId", "source-module",
                "dataOptDescJson", JSONObject.of("nodes", JSONArray.of(JSONObject.of("id", "tasks", "type", "taskList", "callParams", config))).toJSONString(),
                "schemaProps", JSONObject.of("gatewayEditorDocument", JSONObject.of("type", "api-gateway", "nodes", JSONArray.of(JSONObject.of("id", "tasks", "kind", "task-list", "config", config)))))));
        rows.add(row("flow", JSONObject.of("flowCode", "source-flow", "applicationId", "A", "moduleId", "source-module", "flowVersion", 0,
                "flowState", "A", "flowJsonDesc", JSONObject.of("nodeList", new JSONArray(), "transList", new JSONArray()).toJSONString())));
        rows.add(row("table", JSONObject.of("tableId", "source-table", "columns", new JSONArray())));
        rows.add(row("relation", JSONObject.of("relationId", "source-relation", "parentTableId", "source-table", "childTableId", "source-table")));
        rows.add(row("document", JSONObject.of("docId", "source-document", "applicationId", "A", "docType", "plan", "docContent", "# source-flow stays ordinary text")));
        ProjectArchivePackage archive = snapshots.assemble(new LoadedProject(sourceApp, JSONObject.of("nodes", new JSONArray()), rows, new JSONArray()),
                new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "source");
        List<TypedKey> selected = archive.manifest().getJSONArray("objects").stream().map(value -> {
            JSONObject object = (JSONObject) value; return TypedKey.of(object.getJSONObject("objectKey").getString("kind"), object.getJSONObject("sourceKey"));
        }).toList();
        List<ProjectImportDefinition> candidates = ProjectImportDraftSource.candidates(archive, selected);
        Map<TypedKey, List<ProjectImportDefinition>> originals = new LinkedHashMap<>();
        for (var definition : candidates) if (!ProjectImportDraftSource.context(definition)) originals.computeIfAbsent(definition.sourceKey(), ignored -> new ArrayList<>()).add(definition);
        List<Binding> bindings = originals.keySet().stream().map(key -> new Binding(key, target(key), "EXISTING", "W", "a".repeat(64))).toList();
        ProjectImportBindingVerifier conversionProof = (app, actor, definitions, values) -> proofs(targetApp, values, null);
        ProjectImportReferenceManagerImpl references = new ProjectImportReferenceManagerImpl();
        var converted = references.convert(targetApp, candidates, new ProjectImportBindingIndex(bindings), conversionProof, user);
        Assertions.assertTrue(converted.canExecute(), converted.diagnostics().toString());
        Map<TypedKey, String> actualDigests = new LinkedHashMap<>();
        Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> nativeTargets = new LinkedHashMap<>();
        Map<TypedKey, ConvertedDefinition> convertedDefinitions = new LinkedHashMap<>();
        for (ConvertedDefinition definition : converted.definitions()) {
            convertedDefinitions.put(definition.sourceKey(), definition);
            JSONObject body = nativeCurrentDraft(definition);
            if (definition.sourceKey().equals(changedKind == null ? null : source(changedKind))) {
                if ("module".equals(changedKind)) body.put("preModuleId", "source-parent");
                else if ("api".equals(changedKind)) {
                    JSONObject graph = JSON.parseObject(body.getString("dataOptDescJson"));
                    graph.getJSONArray("nodes").getJSONObject(0).getJSONObject("callParams").getJSONObject("queryParams").put("flowCode", "source-flow");
                    body.put("dataOptDescJson", graph.toJSONString());
                    body.getJSONObject("schemaProps").getJSONObject("gatewayEditorDocument").getJSONArray("nodes").getJSONObject(0)
                            .getJSONObject("config").getJSONObject("queryParams").put("flowCode", "source-flow");
                } else body.put("moduleId", "source-module");
            }
            List<ProjectImportDefinition> actual = new ArrayList<>();
            actual.add(new ProjectImportDefinition(definition.targetKey(), definition.sourceState(), definition.sourceVersion(), "PROJECT", definition.targetKey().kind(), JSON.toJSONString(body, JSONWriter.Feature.WriteMapNullValue)));
            if (List.of("page", "api", "flow").contains(definition.sourceKey().kind())) {
                Object published = switch (definition.sourceKey().kind()) {
                    case "page" -> definition.body().toJavaObject(PageDefine.class);
                    case "api" -> definition.body().toJavaObject(OptApiInfo.class);
                    default -> { FlowInfo flow = definition.body().toJavaObject(FlowInfo.class); flow.setFlowVersion(1); yield flow; }
                };
                actual.add(new ProjectImportDefinition(definition.targetKey(), "PUBLISHED", "1", "PROJECT", definition.targetKey().kind(), JSON.toJSONString(ProjectImportNativeKeys.entity(published), JSONWriter.Feature.WriteMapNullValue)));
            }
            String digest = ProjectImportNativeTargetLoader.portableDigest(definition.sourceKey().kind(), actual);
            actualDigests.put(definition.sourceKey(), digest); nativeTargets.put(definition.targetKey(), nativeTarget(definition.targetKey(), actual, digest));
        }
        Map<TypedKey, ResolvedMapping> prior = new LinkedHashMap<>();
        for (Binding binding : bindings) {
            TypedKey key = binding.source(); ApplicationImportMapping mapping = new ApplicationImportMapping();
            mapping.setMappingId("mapping-" + key.kind() + "-" + key.portableKey()); mapping.setTargetTopUnit("tenant"); mapping.setTargetApplicationId("B");
            mapping.setTargetProjectIdentity(targetApp.getProjectIdentity()); mapping.setSourceProjectIdentity(sourceApp.getProjectIdentity());
            mapping.setObjectKind(key.kind()); mapping.setPortableKey(key.portableKey()); mapping.setSourceKeyJson(key.keyJson()); mapping.setTargetKeyJson(binding.target().keyJson());
            mapping.setMappingMode(List.of("table", "relation").contains(key.kind()) ? ApplicationImportMapping.MODE_BOUND : ApplicationImportMapping.MODE_CREATED);
            mapping.setLastSourceDigest(ProjectImportNativeTargetLoader.sourceDefinitionDigest(originals.get(key)));
            mapping.setLastImportedTargetDigest(actualDigests.get(key)); mapping.setLastOperationId("original-import");
            prior.put(key, new ResolvedMapping(key.projectMappingKey(), mapping, actualDigests.get(key), false, ProjectImportMappingManager.TargetState.AVAILABLE));
        }
        ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class); Mockito.when(applications.getObjectById("B")).thenReturn(targetApp);
        ReflectionTestUtils.setField(references, "applicationInfoDao", applications);
        ProjectExchangeManager exchange = Mockito.mock(ProjectExchangeManager.class); Mockito.when(exchange.uploadedArchive(Mockito.anyString(), Mockito.anyString(), Mockito.same(user))).thenReturn(archive);
        ProjectImportMappingManager mappings = Mockito.mock(ProjectImportMappingManager.class); ProjectImportNativeTargetLoader targets = Mockito.mock(ProjectImportNativeTargetLoader.class);
        Mockito.when(targets.loadNativeTargets(Mockito.same(targetApp), Mockito.anyList())).thenAnswer(call -> {
            Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> result = new LinkedHashMap<>();
            for (TypedKey key : call.<List<TypedKey>>getArgument(1)) if (nativeTargets.containsKey(key)) result.put(key, nativeTargets.get(key));
            return result;
        });
        Mockito.when(mappings.resolveMappings(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyList(), Mockito.same(targets))).thenAnswer(call -> List.copyOf(prior.values()));
        ProjectImportBindingVerifier verifier = Mockito.mock(ProjectImportBindingVerifier.class);
        Mockito.when(verifier.proveBindings(Mockito.any(), Mockito.any(), Mockito.anyList(), Mockito.anyList())).thenAnswer(call -> proofs(targetApp, call.getArgument(3), actualDigests));
        ProjectImportPlanManagerImpl manager = new ProjectImportPlanManagerImpl();
        ReflectionTestUtils.setField(manager, "applications", applications); ReflectionTestUtils.setField(manager, "exchange", exchange); ReflectionTestUtils.setField(manager, "snapshots", snapshots);
        ReflectionTestUtils.setField(manager, "mappings", mappings); ReflectionTestUtils.setField(manager, "targets", targets); ReflectionTestUtils.setField(manager, "verifier", verifier); ReflectionTestUtils.setField(manager, "references", references);
        ProjectImportIdentityResolver identities = new ProjectImportIdentityResolver(); ReflectionTestUtils.setField(identities, "modules", Mockito.mock(net.locode.platform.application.dao.ModuleInfoDao.class)); ReflectionTestUtils.setField(identities, "targets", targets); ReflectionTestUtils.setField(manager, "identities", identities);
        ReflectionTestUtils.setField(manager, "workspace", Mockito.mock(net.locode.platform.application.service.WorkspaceSyncManager.class));
        return new Fixture(manager, mappings, archive, targetApp, user, prior, convertedDefinitions, nativeTargets, actualDigests);
    }

    private static JSONObject nativeCurrentDraft(ConvertedDefinition definition) throws ClassNotFoundException {
        Object value = definition.nativeObject();
        if (value instanceof PageDraft page) { page.setDeleted(false); page.setPublishTime(null); }
        if (value instanceof OptApiDraft api) { api.setDeleted(false); api.setOptStatus("N"); api.setPublishTime(null); }
        if (value instanceof FlowInfo flow) { flow.setFlowVersion(0); flow.setFlowState(FlowInfo.FLOW_STATE_DRAFT); flow.setDeleted(false); flow.setFirstNodeId(null); }
        JSONObject body = ProjectImportNativeKeys.entity(value);
        if (value instanceof FlowInfo) { body.put("nodeList", new JSONArray()); body.put("transList", new JSONArray()); }
        return body;
    }
    private static Map<TypedKey, BindingProof> proofs(ApplicationInfo app, List<Binding> bindings, Map<TypedKey, String> digests) {
        Map<TypedKey, BindingProof> result = new LinkedHashMap<>();
        for (Binding binding : bindings) result.put(binding.source(), new BindingProof(binding.target(), app.getTopUnit(), app.getApplicationId(), app.getProjectIdentity(),
                true, true, true, true, false, digests == null ? binding.expectedTargetDigest() : digests.get(binding.source()), "W"));
        return result;
    }
    private static ProjectImportNativeTargetLoader.NativeTarget nativeTarget(TypedKey target, List<ProjectImportDefinition> definitions, String digest) {
        return new ProjectImportNativeTargetLoader.NativeTarget(target, true, true, true, false, "W", digest, definitions, false);
    }
    private static SnapshotDefinition row(String kind, JSONObject body) {
        String field = field(kind), state = List.of("module", "document").contains(kind) ? "CURRENT" : List.of("table", "relation").contains(kind) ? "FORMAL_BASELINE" : "DRAFT";
        return new SnapshotDefinition(kind, JSONObject.of(field, body.get(field)), state, "DRAFT".equals(state) ? "0" : null, kind, "PROJECT", body);
    }
    private static TypedKey source(String kind) { return TypedKey.of(kind, JSONObject.of(field(kind), "source-" + kind)); }
    private static TypedKey target(TypedKey source) { return TypedKey.of(source.kind(), JSONObject.of(field(source.kind()), source.key().getString(field(source.kind())).replace("source-", "target-"))); }
    private static String field(String kind) { return Map.of("module", "moduleId", "page", "pageId", "api", "optApiId", "flow", "flowCode", "table", "tableId", "relation", "relationId", "document", "docId").get(kind); }
    private static ApplicationInfo application(String id, String identity, long revision, long generation) {
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId(id); app.setTopUnit("tenant"); app.setAppStatus("T"); app.setProjectIdentity(identity);
        app.setProjectRevision(revision); app.setGeneration(generation); app.setAppSetUp(new JSONObject()); return app;
    }
    private static JSONObject command() { return JSONObject.of("uploadId", "uploaded-original", "selection", JSONObject.of("mode", "ALL", "nodeIds", new JSONArray(), "objectKeys", new JSONArray()),
            "targetDirectoryId", null, "moduleBindings", new JSONArray(), "resourceBindings", new JSONArray(), "confirmedUpdateKeys", new JSONArray(), "expectedRevision", "7", "expectedGeneration", "2"); }
    private static void assertReadOnly(Fixture fixture) {
        Assertions.assertEquals(7L, fixture.application().getProjectRevision()); Assertions.assertEquals(2L, fixture.application().getGeneration());
        Mockito.verify(fixture.mappings(), Mockito.never()).recordMappings(Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyList(), Mockito.any());
    }
    private record Fixture(ProjectImportPlanManagerImpl manager, ProjectImportMappingManager mappings, ProjectArchivePackage archive,
                           ApplicationInfo application, UserInfo user, Map<TypedKey, ResolvedMapping> prior, Map<TypedKey, ConvertedDefinition> converted,
                           Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> nativeTargets, Map<TypedKey, String> actualDigests) { }
}
