package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectImportBindingVerifier.BindingProof;
import net.locode.platform.application.service.ProjectImportReferenceManager.Preflight;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.workflow.commons.WorkflowQueryCondition;
import net.locode.platform.workflow.commons.WorkflowQueryType;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Workflow-query FLOW_CODE filters are native references; opaque query values are not. */
class ProjectWorkflowQueryReferencesTest {
    private static final String DIGEST = "a".repeat(64);

    @Test
    void actualBackendAndEditorMapsExposeBothOptionalWorkflowPathsWithoutVersionOrTextScanning() {
        for (String kind : List.of("task-list", "flow-query")) for (Object flow : List.of("source-flow", constant("source-flow"))) {
            JSONObject body = api(kind, parameters(flow)); String original = body.toJSONString();
            JSONArray diagnostics = new JSONArray(); List<SnapshotReference> refs = ProjectSnapshotReferences.extract(snapshot(body), diagnostics);
            Assertions.assertTrue(diagnostics.isEmpty()); Assertions.assertEquals(2, refs.size());
            Assertions.assertEquals(List.of("$.dataOptDescJson.nodes[0].callParams.queryParams.flowCode",
                    "$.schemaProps.gatewayEditorDocument.nodes[0].config.queryParams.flowCode"), refs.stream().map(SnapshotReference::path).toList());
            for (SnapshotReference ref : refs) {
                Assertions.assertEquals("flow", ref.kind()); Assertions.assertEquals(JSONObject.of("flowCode", "source-flow"), ref.sourceKey());
                Assertions.assertNull(ref.version(), "Workflow filters do not select an exact published definition version");
            }
            Assertions.assertEquals(original, body.toJSONString());
        }
    }

    @Test
    void realConversionChangesOnlyTheDeclaredMapFlowCodeAndKeepsOpaqueSourceTextAndLocalIds() {
        for (String kind : List.of("task-list", "flow-query")) for (Object flow : List.of("source-flow", constant("source-flow"))) {
            JSONObject body = api(kind, parameters(flow)); String original = body.toJSONString();
            Preflight result = convert(body, true); Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
            Assertions.assertEquals(1, result.definitions().size()); JSONObject changed = result.definitions().get(0).body();
            Assertions.assertEquals("target-api", changed.getString("optApiId")); Assertions.assertEquals("source-api", changed.getString("sourceId"));
            for (JSONObject graph : graphs(changed)) {
                JSONObject config = configuration(graph); JSONObject params = config.getJSONObject("queryParams");
                Object converted = params.get("flowCode");
                Assertions.assertEquals("target-flow", converted instanceof JSONObject wrapped ? wrapped.getString("value") : converted);
                Assertions.assertEquals("source-flow", params.getString("flowOptTag")); Assertions.assertEquals(7, params.getIntValue("flowVersion"));
                Assertions.assertEquals("userCode", params.getJSONObject("userCode").getString("value"));
                Assertions.assertEquals("return 'source-flow';", config.getString("scriptText"));
                Assertions.assertEquals("source-api", graph.getString("id"));
                Assertions.assertEquals("source-flow === flowCode", graph.getJSONArray("edges").getJSONObject(0).getString("expression"));
            }
            Assertions.assertEquals(original, body.toJSONString());
        }
    }

    @Test
    void listAsMapUsesOnlyExactFlowCodeValuePathsAndConvertsTypedConstantsInBothRepresentations() {
        for (String kind : List.of("task-list", "flow-query")) for (Object flow : List.of("source-flow", constant("source-flow"))) {
            JSONObject params = list(flow); JSONObject body = api(kind, params); JSONArray diagnostics = new JSONArray();
            List<SnapshotReference> refs = ProjectSnapshotReferences.extract(snapshot(body), diagnostics);
            Assertions.assertTrue(diagnostics.isEmpty()); Assertions.assertEquals(2, refs.size());
            Assertions.assertTrue(refs.stream().allMatch(ref -> ref.path().endsWith(".queryParams.value[1].value")));
            Preflight result = convert(body, true); Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
            for (JSONObject graph : graphs(result.definitions().get(0).body())) {
                JSONArray entries = configuration(graph).getJSONObject("queryParams").getJSONArray("value");
                Object converted = entries.getJSONObject(1).get("value");
                Assertions.assertEquals("target-flow", converted instanceof JSONObject wrapped ? wrapped.getString("value") : converted);
                Assertions.assertEquals("{userCode}", entries.getJSONObject(0).getString("template"));
                Assertions.assertEquals("source-flow", entries.getJSONObject(2).getString("value"));
            }
        }
    }

    @Test
    void omittedNullBlankOptionalFiltersDoNotBecomeRequiredReferences() {
        List<JSONObject> values = List.of(new JSONObject(), JSONObject.of("flowCode", null), JSONObject.of("flowCode", ""),
                JSONObject.of("flowCode", "  "), JSONObject.of("flowCode", constant(null)), JSONObject.of("flowCode", constant("")),
                JSONObject.of("__type__", "list-as-map", "value", JSONArray.of(JSONObject.of("key", "flowCode", "value", null))),
                JSONObject.of("__type__", "list-as-map", "value", JSONArray.of(JSONObject.of("key", "flowCode", "template", ""))));
        for (String kind : List.of("task-list", "flow-query")) for (JSONObject params : values) {
            JSONObject body = api(kind, params); JSONArray diagnostics = new JSONArray();
            Assertions.assertTrue(ProjectSnapshotReferences.extract(snapshot(body), diagnostics).isEmpty()); Assertions.assertTrue(diagnostics.isEmpty());
            Preflight converted = convert(body, false);
            Assertions.assertTrue(converted.canExecute(), converted.diagnostics().toString());
        }
        for (String kind : List.of("task-list", "flow-query")) {
            JSONObject body = api(kind, null); JSONArray diagnostics = new JSONArray();
            Assertions.assertTrue(ProjectSnapshotReferences.extract(snapshot(body), diagnostics).isEmpty()); Assertions.assertTrue(diagnostics.isEmpty());
        }
    }

    @Test
    void emptyExplicitMapTemplateOverridesTheValueInTheRealParameterResolverWithoutAddingAFlowFilter() {
        JSONObject params = JSONObject.of("__type__", "list-as-map", "value", JSONArray.of(
                JSONObject.of("key", "flowCode", "template", "", "value", "source-flow"),
                JSONObject.of("key", "flowOptTag", "value", "source-flow")));
        OptNode node = new OptNode(JSONObject.of("id", "query", "type", "flowQuery", "callParams", JSONObject.of("queryParams", params)));
        Map<String, Object> actual = OptNodeParamUtil.getMapParam(node, null, "queryParams");
        Assertions.assertTrue(actual.containsKey("flowCode")); Assertions.assertNull(actual.get("flowCode"));
        Assertions.assertEquals("source-flow", actual.get("flowOptTag"));
        WorkflowQueryCondition condition = WorkflowQueryCondition.fromMap(actual); condition.applyTrustTenant("tenant", "B");
        Assertions.assertFalse(condition.toFilterMap(WorkflowQueryType.FLOW).containsKey("flowCode"));
        for (String kind : List.of("task-list", "flow-query")) {
            JSONObject body = api(kind, params); String original = body.toJSONString(); JSONArray diagnostics = new JSONArray();
            Assertions.assertTrue(ProjectSnapshotReferences.extract(snapshot(body), diagnostics).isEmpty()); Assertions.assertTrue(diagnostics.isEmpty());
            Assertions.assertTrue(convert(body, false).canExecute()); Assertions.assertEquals(original, body.toJSONString());
        }
    }

    @Test
    void missingStaticWorkflowBindingBlocksActualConversionInsteadOfKeepingTheSourceFlowCode() {
        for (String kind : List.of("task-list", "flow-query")) {
            JSONObject body = api(kind, parameters("source-flow")); String original = body.toJSONString(); Preflight result = convert(body, false);
            Assertions.assertFalse(result.canExecute()); Assertions.assertTrue(result.definitions().isEmpty());
            Assertions.assertTrue(result.diagnostics().stream().anyMatch(value -> "ERROR".equals(value.severity())
                    && value.referencePath().endsWith(".queryParams.flowCode")));
            Assertions.assertEquals(original, body.toJSONString());
        }
    }

    @Test
    void dynamicWholeMapsFlowValuesAndMapTemplatesLocateWithoutEvaluatingAndBlockImport() {
        List<Object> values = List.of(JSONObject.of("__type__", "variable", "value", "queryParams"), "=${queryParams}",
                JSONObject.of("flowCode", JSONObject.of("__type__", "variable", "value", "flowCode")),
                JSONObject.of("flowCode", "${flowCode}"),
                JSONObject.of("__type__", "list-as-map", "value", JSONArray.of(JSONObject.of("key", "flowCode", "template", "{flowCode}"))),
                JSONObject.of("__type__", "list-as-map", "value", JSONArray.of(JSONObject.of("key", "flowCode", "value", JSONObject.of("__type__", "variable", "value", "flowCode")))));
        for (String kind : List.of("task-list", "flow-query")) for (Object params : values) {
            JSONObject body = api(kind, params); String original = body.toJSONString(); JSONArray diagnostics = new JSONArray();
            Assertions.assertTrue(ProjectSnapshotReferences.extract(snapshot(body), diagnostics).isEmpty()); Assertions.assertEquals(2, diagnostics.size());
            for (Object value : diagnostics) {
                JSONObject diagnostic = (JSONObject) value;
                Assertions.assertEquals("snapshot.dynamic_reference", diagnostic.getString("code")); Assertions.assertEquals("WARN", diagnostic.getString("severity"));
                Assertions.assertTrue(diagnostic.getString("referencePath").contains(".queryParams"));
            }
            Preflight rejected = convert(body, false); Assertions.assertFalse(rejected.canExecute()); Assertions.assertTrue(rejected.definitions().isEmpty());
            Assertions.assertTrue(rejected.diagnostics().stream().allMatch(value -> "ERROR".equals(value.severity())));
            Assertions.assertEquals(original, body.toJSONString());
        }
    }

    @Test
    void malformedFlowWrappersAndDuplicateFlowEntriesAreRejectedWithoutChangingBodies() {
        for (String kind : List.of("task-list", "flow-query")) for (Object params : List.of(
                JSONObject.of("flowCode", JSONObject.of("__type__", "constant")),
                JSONObject.of("flowCode", 22), JSONObject.of("__type__", "unknown", "value", "source-flow"),
                JSONObject.of("__type__", "list-as-map", "value", JSONArray.of("invalid-entry")),
                JSONObject.of("__type__", "list-as-map", "value", JSONArray.of(JSONObject.of("key", "flowCode", "value", "source-flow"),
                        JSONObject.of("key", "flowCode", "value", "other-flow"))))) {
            JSONObject body = api(kind, params); String original = body.toJSONString(); JSONArray diagnostics = new JSONArray();
            ProjectSnapshotReferences.extract(snapshot(body), diagnostics);
            Assertions.assertTrue(diagnostics.stream().anyMatch(value -> "ERROR".equals(((JSONObject) value).getString("severity"))));
            Assertions.assertFalse(convert(body, true).canExecute()); Assertions.assertEquals(original, body.toJSONString());
        }
    }

    @Test
    void selectedWorkflowQueryApiAddsTheReferencedWorkflowToTheRealSnapshotClosure() {
        for (String kind : List.of("task-list", "flow-query")) {
            JSONObject body = api(kind, parameters("source-flow"));
            ApplicationInfo app = application("A");
            SnapshotDefinition application = new SnapshotDefinition("application", JSONObject.of("applicationId", "A"), "CURRENT", null, null, "PROJECT",
                    JSONObject.of("applicationId", "A", "topUnit", "tenant", "appName", "Workflow query", "appSetUp", new JSONObject()));
            SnapshotDefinition api = snapshot(body);
            SnapshotDefinition flow = new SnapshotDefinition("flow", JSONObject.of("flowCode", "source-flow"), "DRAFT", "0", "flow", "PROJECT",
                    JSONObject.of("flowCode", "source-flow", "flowVersion", 0, "flowState", "A", "flowJsonDesc", JSONObject.of("nodeList", new JSONArray())));
            LoadedProject loaded = new LoadedProject(app, JSONObject.of("nodes", new JSONArray()), List.of(application, api, flow), new JSONArray());
            ProjectSnapshotRequest selection = new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                    ProjectSnapshotRequest.SelectionMode.SELECTED, List.of(), List.of(ProjectArchiveSupport.objectKey("api", api.sourceKey())));
            ProjectArchivePackage archive = new ProjectSnapshotManagerImpl().assemble(loaded, selection, "developer"); ProjectArchiveIO.validate(archive);
            Assertions.assertTrue(archive.manifest().getJSONArray("objects").stream().anyMatch(value ->
                    "flow".equals(((JSONObject) value).getJSONObject("objectKey").getString("kind"))
                            && flow.sourceKey().equals(((JSONObject) value).getJSONObject("sourceKey"))));
            Assertions.assertTrue(archive.manifest().getJSONArray("dependencies").stream().anyMatch(value ->
                    "flow".equals(((JSONObject) value).getJSONObject("toObjectKey").getString("kind"))
                            && ((JSONObject) value).getString("referencePath").endsWith(".queryParams.flowCode")));
        }
    }

    private static JSONObject constant(Object value) { return JSONObject.of("__type__", "constant", "value", value); }
    private static JSONObject parameters(Object flow) {
        return JSONObject.of("flowCode", flow, "flowVersion", 7, "flowOptTag", "source-flow",
                "userCode", JSONObject.of("__type__", "variable", "value", "userCode"));
    }
    private static JSONObject list(Object flow) {
        return JSONObject.of("__type__", "list-as-map", "value", JSONArray.of(JSONObject.of("key", "userCode", "template", "{userCode}"),
                JSONObject.of("key", "flowCode", "value", flow), JSONObject.of("key", "flowOptTag", "value", "source-flow")));
    }
    private static JSONObject api(String kind, Object params) {
        JSONObject config = JSONObject.of("queryParams", params, "scriptText", "return 'source-flow';");
        JSONObject backend = JSONObject.of("id", "source-api", "nodes", JSONArray.of(JSONObject.of("id", "query", "type",
                "task-list".equals(kind) ? "taskList" : "flowQuery", "callParams", config)),
                "edges", JSONArray.of(JSONObject.of("id", "local-edge", "expression", "source-flow === flowCode")));
        JSONObject editor = JSONObject.of("id", "source-api", "type", "api-gateway", "nodes", JSONArray.of(JSONObject.of("id", "query", "kind", kind, "config", config)),
                "edges", JSONArray.of(JSONObject.of("id", "local-edge", "expression", "source-flow === flowCode")));
        return JSONObject.of("optApiId", "source-api", "applicationId", "A", "dataOptDescJson", JSON.toJSONString(backend, JSONWriter.Feature.WriteMapNullValue),
                "schemaProps", JSONObject.of("gatewayEditorDocument", editor));
    }
    private static SnapshotDefinition snapshot(JSONObject body) {
        return new SnapshotDefinition("api", JSONObject.of("optApiId", "source-api"), "DRAFT", "0", "api", "PROJECT", body);
    }
    private static List<JSONObject> graphs(JSONObject body) {
        return List.of(JSON.parseObject(body.getString("dataOptDescJson")), body.getJSONObject("schemaProps").getJSONObject("gatewayEditorDocument"));
    }
    private static JSONObject configuration(JSONObject graph) {
        JSONObject node = graph.getJSONArray("nodes").getJSONObject(0);
        return node.getJSONObject(node.containsKey("kind") ? "config" : "callParams");
    }
    private static ApplicationInfo application(String id) {
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId(id); app.setTopUnit("tenant"); app.setProjectIdentity(id.repeat(22));
        app.setProjectRevision(1L); app.setGeneration(0L); app.setAppSetUp(new JSONObject()); return app;
    }
    private static Preflight convert(JSONObject body, boolean flowBinding) {
        TypedKey api = TypedKey.of("api", JSONObject.of("optApiId", "source-api"));
        Binding own = new Binding(api, TypedKey.of("api", JSONObject.of("optApiId", "target-api")), "NEW", "W", null, Map.of());
        Binding flow = new Binding(TypedKey.of("flow", JSONObject.of("flowCode", "source-flow")),
                TypedKey.of("flow", JSONObject.of("flowCode", "target-flow")), "EXISTING", "R", DIGEST, Map.of());
        List<Binding> bindings = flowBinding ? List.of(own, flow) : List.of(own);
        ProjectImportDefinition definition = new ProjectImportDefinition(api, "DRAFT", "0", "PROJECT", null,
                new String(ProjectArchiveSupport.canonicalBytes(body), StandardCharsets.UTF_8));
        return new ProjectImportReferenceManagerImpl().convert(application("B"), List.of(definition), new ProjectImportBindingIndex(bindings),
                (app, user, definitions, values) -> {
                    Map<TypedKey, BindingProof> result = new HashMap<>();
                    for (Binding binding : values) result.put(binding.source(), new BindingProof(binding.target(), "tenant", "B", "B".repeat(22),
                            true, true, true, !"NEW".equals(binding.mode()), false, binding.expectedTargetDigest(), "W", Map.of()));
                    return result;
                }, null);
    }
}
