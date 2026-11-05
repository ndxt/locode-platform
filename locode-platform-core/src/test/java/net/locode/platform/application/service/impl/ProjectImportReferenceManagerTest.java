package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.application.dao.ModuleInfoDao;
import net.locode.platform.application.dto.ProjectImportBindingIndex;
import net.locode.platform.application.dto.ProjectImportBindingIndex.Binding;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectImportBindingVerifier;
import net.locode.platform.application.service.ProjectImportBindingVerifier.BindingProof;
import net.locode.platform.application.service.ProjectImportReferenceManager.Diagnostic;
import net.locode.platform.application.service.ProjectImportReferenceManager.Preflight;
import net.locode.platform.ontology.utils.OntologyIdentity;
import net.locode.platform.resource.dao.DataCatalogDao;
import net.locode.platform.resource.dao.DataDictionaryDao;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

/** Narrow native-definition conversion fixtures, not runnable OA or production target-authorization evidence. */
class ProjectImportReferenceManagerTest {
    private static final String DIGEST = "a".repeat(64);
    private final ProjectImportReferenceManagerImpl manager = new ProjectImportReferenceManagerImpl();

    @BeforeEach
    void assignmentCatalogs() {
        ReflectionTestUtils.setField(manager, "assignmentReferences", new ProjectImportAssignmentReferences(
                Mockito.mock(DataCatalogDao.class), Mockito.mock(DataDictionaryDao.class)));
    }

    @Test
    void pageObjectAndFrozenStringBodiesRemapDeclaredReferencesWithoutDroppingNullsOrSourceText() throws Exception {
        String source = "export default () => <div>old-page old-node</div>;\r\n";
        String module = "export const value = null;\r\n";
        JSONObject definition = JSONObject.of("nullable", null,
                "body", JSONObject.of("actions", JSONArray.of(JSONObject.of("type", "callGateway", "gatewayFileId", "old-node", "nullable", null))),
                "config", JSONObject.of("type", "react-page", "source", source, "modules", JSONObject.of("./main.tsx", module)));
        for (boolean frozenString : List.of(false, true)) {
            Object content = frozenString ? JSON.toJSONString(definition, JSONWriter.Feature.WriteMapNullValue) : definition;
            JSONObject page = JSONObject.of("pageId", "old-page", "applicationId", "A",
                    "pageDefinition", content, "appPageDefinition", content, "dataStructure", content);
            Preflight result = convert(List.of(def("page", "pageId", "old-page", page)),
                    List.of(newBinding("page", "pageId", "old-page", "new-page"), newBinding("file-node", "id", "old-node", "new-node")));
            Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
            JSONObject converted = result.definitions().get(0).body();
            for (String field : List.of("pageDefinition", "appPageDefinition", "dataStructure")) {
                JSONObject actual = converted.getJSONObject(field);
                Assertions.assertTrue(actual.containsKey("nullable"), field);
                JSONObject action = actual.getJSONObject("body").getJSONArray("actions").getJSONObject(0);
                Assertions.assertTrue(action.containsKey("nullable"), field);
                Assertions.assertEquals("new-node", action.getString("gatewayFileId"));
                Assertions.assertEquals(source, actual.getJSONObject("config").getString("source"));
                Assertions.assertEquals(module, actual.getJSONObject("config").getJSONObject("modules").getString("./main.tsx"));
            }
            net.locode.platform.page.po.PageDraft nativePage = (net.locode.platform.page.po.PageDraft) result.definitions().get(0).nativeObject();
            Assertions.assertTrue(nativePage.getPageDefinition().containsKey("nullable"));
            Assertions.assertEquals("old-node", definition.getJSONObject("body").getJSONArray("actions").getJSONObject(0).getString("gatewayFileId"));
        }
    }

    @Test
    void pageActionsAndTypedAttachmentsChangeWhileOrdinaryTextScriptsAndArbitraryIdFieldsStayExact() throws Exception {
        JSONObject page = JSONObject.of("pageId", "old-page", "applicationId", "A", "moduleId", "old-module", "pageName", "Demo",
                "creator", "old-user", "sourceId", "old-source", "generation", "7",
                "pageDefinition", JSONObject.of("body", JSONObject.of("apiId", "old-api", "label", "old-page old-file",
                        "actions", JSONArray.of(JSONObject.of("type", "callGateway", "gatewayFileId", "old-api-node")),
                        "attachment", JSONObject.of("__type__", "fileId", "value", "old-file"),
                        "ordinaryAttachment", JSONObject.of("fileId", "old-file")),
                        "methods", JSONObject.of("code", "const oldId = 'old-page';")));
        List<Binding> bindings = List.of(newBinding("page", "pageId", "old-page", "new-page"), newBinding("module", "moduleId", "old-module", "new-module"),
                newBinding("file-node", "id", "old-api-node", "new-api-node"), external("old-file", "target-file"));
        Preflight result = convert(List.of(def("page", "pageId", "old-page", page)), bindings);
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        JSONObject body = result.definitions().get(0).body(); JSONObject view = body.getJSONObject("pageDefinition");
        Assertions.assertEquals("new-page", body.getString("pageId")); Assertions.assertEquals("B", body.getString("applicationId"));
        Assertions.assertEquals("new-module", body.getString("moduleId"));
        Assertions.assertEquals("new-api-node", view.getJSONObject("body").getJSONArray("actions").getJSONObject(0).getString("gatewayFileId"));
        Assertions.assertEquals("target-file", view.getJSONObject("body").getJSONObject("attachment").getString("value"));
        Assertions.assertEquals("old-file", view.getJSONObject("body").getJSONObject("ordinaryAttachment").getString("fileId"));
        Assertions.assertEquals("old-api", view.getJSONObject("body").getString("apiId"));
        Assertions.assertEquals("old-page old-file", view.getJSONObject("body").getString("label"));
        Assertions.assertEquals("const oldId = 'old-page';", view.getJSONObject("methods").getString("code"));
        Assertions.assertFalse(body.containsKey("creator")); Assertions.assertEquals("old-source", body.getString("sourceId")); Assertions.assertFalse(body.containsKey("generation"));
        Assertions.assertInstanceOf(net.locode.platform.page.po.PageDraft.class, result.definitions().get(0).nativeObject());
        body.put("pageId", "tampered"); Assertions.assertEquals("new-page", result.definitions().get(0).body().getString("pageId"));
    }

    @Test
    void rolePowerAUsesApiWhileMUsesModuleAndScopeListsAreTyped() {
        List<Binding> bindings = new ArrayList<>();
        bindings.add(newBinding("role", "roleCode", "source-role", "target-role"));
        bindings.add(newBinding("api", "optApiId", "same-id", "target-api")); bindings.add(newBinding("module", "moduleId", "same-id", "target-module"));
        bindings.add(newBinding("data-scope", "optScopeCode", "scope-one", "scope-new-one")); bindings.add(newBinding("data-scope", "optScopeCode", "scope-two", "scope-new-two"));
        JSONObject aKey = JSONObject.of("roleCode", "source-role", "optApiId", "same-id");
        // A/M cannot be two objects with the same actual RolePower PK; use separate role identities to make that native distinction explicit.
        JSONObject mKey = JSONObject.of("roleCode", "source-role-m", "optApiId", "same-id");
        bindings.add(newBinding("role", "roleCode", "source-role-m", "target-role-m"));
        bindings.add(binding("role", aKey, JSONObject.of("roleCode", "target-role", "optApiId", "target-api")));
        bindings.add(binding("role", mKey, JSONObject.of("roleCode", "target-role-m", "optApiId", "target-module")));
        JSONObject a = JSONObject.of("roleCode", "source-role", "optApiId", "same-id", "powerType", "A", "optScopeCodes", "scope-one,scope-two");
        JSONObject m = JSONObject.of("roleCode", "source-role-m", "optApiId", "same-id", "powerType", "M", "optScopeCodes", null);
        Preflight result = convert(List.of(ProjectImportDefinition.of("role", aKey, "CURRENT", null, "PROJECT", null, a),
                ProjectImportDefinition.of("role", mKey, "CURRENT", null, "PROJECT", null, m)), bindings);
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        Assertions.assertEquals("target-api", result.definitions().get(0).body().getString("optApiId"));
        Assertions.assertEquals("scope-new-one,scope-new-two", result.definitions().get(0).body().getString("optScopeCodes"));
        Assertions.assertEquals("target-module", result.definitions().get(1).body().getString("optApiId"));
        Assertions.assertNull(result.definitions().get(1).body().get("optScopeCodes"));
        for (String blank : List.of("", "  ", "\t")) {
            m.put("optScopeCodes", blank);
            Preflight emptyScope = convert(List.of(ProjectImportDefinition.of("role", mKey, "CURRENT", null, "PROJECT", null, m)), bindings);
            Assertions.assertTrue(emptyScope.canExecute(), emptyScope.diagnostics().toString());
            Assertions.assertNull(emptyScope.definitions().get(0).body().get("optScopeCodes"));
            Assertions.assertEquals(blank, m.getString("optScopeCodes"), "Frozen source is unchanged");
        }
        m.put("optScopeCodes", "all");
        Assertions.assertFalse(convert(List.of(ProjectImportDefinition.of("role", mKey, "CURRENT", null, "PROJECT", null, m)), bindings).canExecute());
    }

    @Test
    void persistedGatewayAndPageModuleIdentitiesUseBindingsAndLeaveLocalIdsAndCodeExact() {
        JSONObject graph = JSONObject.of("id", "source-api", "type", "api-gateway", "meta", JSONObject.of("moduleId", "old-module"),
                "nodes", JSONArray.of(JSONObject.of("id", "source-api", "kind", "call-module", "config", JSONObject.of("optApiId", "source-api", "id", "source-api",
                        "sql", "select 'old-module', 'source-api'", "script", "return 'source-api';", "expression", "${old-module}"))), "edges", new JSONArray());
        JSONObject api = JSONObject.of("optApiId", "source-api", "applicationId", "A", "moduleId", null,
                "schemaProps", JSONObject.of("gatewayEditorDocument", graph).toJSONString());
        JSONObject pageDefinition = JSONObject.of("moduleId", "old-module", "body", JSONObject.of("id", "source-api", "moduleId", "old-module", "text", "source-api old-module"));
        JSONObject page = JSONObject.of("pageId", "source-page", "applicationId", "A", "moduleId", null,
                "pageDefinition", pageDefinition.toJSONString(), "appPageDefinition", JSONObject.of("moduleId", "old-module"),
                "dataStructure", JSONObject.of("moduleId", "old-module", "state", JSONObject.of("moduleId", "local-value")));
        Preflight result = convert(List.of(def("api", "optApiId", "source-api", api), def("page", "pageId", "source-page", page)),
                List.of(newBinding("api", "optApiId", "source-api", "target-api"), newBinding("page", "pageId", "source-page", "target-page"),
                        newBinding("module", "moduleId", "old-module", "target-module")));
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        JSONObject actualGraph = result.definitions().get(0).body().getJSONObject("schemaProps").getJSONObject("gatewayEditorDocument");
        Assertions.assertEquals("target-api", actualGraph.getString("id")); Assertions.assertEquals("target-module", actualGraph.getJSONObject("meta").getString("moduleId"));
        JSONObject sourceNode = graph.getJSONArray("nodes").getJSONObject(0), actualNode = actualGraph.getJSONArray("nodes").getJSONObject(0);
        Assertions.assertEquals(sourceNode.getString("id"), actualNode.getString("id"));
        JSONObject actualConfig = actualNode.getJSONObject("config"), expectedConfig = new JSONObject(sourceNode.getJSONObject("config"));
        expectedConfig.put("optApiId", "target-api"); Assertions.assertEquals(expectedConfig, actualConfig);
        JSONObject actualPage = result.definitions().get(1).body();
        Assertions.assertEquals("target-module", actualPage.getJSONObject("pageDefinition").getString("moduleId"));
        Assertions.assertEquals("target-module", actualPage.getJSONObject("appPageDefinition").getString("moduleId"));
        Assertions.assertEquals("target-module", actualPage.getJSONObject("dataStructure").getString("moduleId"));
        Assertions.assertEquals(page.getJSONObject("dataStructure").getJSONObject("state"), actualPage.getJSONObject("dataStructure").getJSONObject("state"));
        Assertions.assertEquals(pageDefinition.getJSONObject("body"), actualPage.getJSONObject("pageDefinition").getJSONObject("body"));
        graph.put("id", "other-api"); api.put("schemaProps", JSONObject.of("gatewayEditorDocument", graph));
        Assertions.assertFalse(convert(List.of(def("api", "optApiId", "source-api", api)),
                List.of(newBinding("api", "optApiId", "source-api", "target-api"), newBinding("module", "moduleId", "old-module", "target-module"))).canExecute());
    }

    @Test
    void declaredEditorApplicationRootsFollowTargetApplicationWithoutModuleBindings() {
        JSONObject graph = JSONObject.of("id", "source-api", "type", "api-gateway", "meta", JSONObject.of("moduleId", "A"), "nodes", new JSONArray());
        JSONObject api = JSONObject.of("optApiId", "source-api", "applicationId", "A", "moduleId", "A", "schemaProps", JSONObject.of("gatewayEditorDocument", graph));
        JSONObject page = JSONObject.of("pageId", "source-page", "applicationId", "A", "moduleId", "A", "pageDefinition", "{\"moduleId\":\"A\",\"text\":\"A stays\"}",
                "appPageDefinition", JSONObject.of("moduleId", "A", "label", "A stays"), "dataStructure", JSONObject.of("moduleId", "A", "expression", "${A}"));
        Preflight result = convert(List.of(def("api", "optApiId", "source-api", api), def("page", "pageId", "source-page", page)),
                List.of(newBinding("api", "optApiId", "source-api", "target-api"), newBinding("page", "pageId", "source-page", "target-page")));
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        JSONObject actualApi = result.definitions().get(0).body(), actualPage = result.definitions().get(1).body();
        Assertions.assertEquals("B", actualApi.getString("moduleId")); Assertions.assertEquals("target-api", actualApi.getJSONObject("schemaProps").getJSONObject("gatewayEditorDocument").getString("id"));
        Assertions.assertEquals("B", actualApi.getJSONObject("schemaProps").getJSONObject("gatewayEditorDocument").getJSONObject("meta").getString("moduleId"));
        Assertions.assertEquals("B", actualPage.getString("moduleId")); Assertions.assertEquals("B", actualPage.getJSONObject("pageDefinition").getString("moduleId"));
        Assertions.assertEquals("B", actualPage.getJSONObject("appPageDefinition").getString("moduleId"));
        Assertions.assertEquals("B", actualPage.getJSONObject("dataStructure").getString("moduleId"));
        Assertions.assertEquals("${A}", actualPage.getJSONObject("dataStructure").getString("expression"));
        Assertions.assertEquals("A stays", actualPage.getJSONObject("pageDefinition").getString("text"));
        Assertions.assertEquals("A stays", actualPage.getJSONObject("appPageDefinition").getString("label"));
        Assertions.assertEquals("A", graph.getJSONObject("meta").getString("moduleId"));
    }

    @Test
    void bothGatewayRepresentationsAndSelfCallsUseDeclaredPathsAndKeepSql() {
        JSONObject graph = JSONObject.of("type", "api-gateway", "nodes", JSONArray.of(JSONObject.of("kind", "call-module",
                "config", JSONObject.of("optApiId", "source-api", "sql", "select 'source-api'"))));
        JSONObject api = JSONObject.of("optApiId", "source-api", "applicationId", "A", "apiName", "Self call", "dataOptDescJson", graph.toJSONString(),
                "schemaProps", JSONObject.of("gatewayEditorDocument", JSON.parseObject(graph.toJSONString())));
        Preflight result = convert(List.of(def("api", "optApiId", "source-api", api)), List.of(newBinding("api", "optApiId", "source-api", "target-api")));
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        JSONObject body = result.definitions().get(0).body();
        for (JSONObject target : List.of(JSON.parseObject(body.getString("dataOptDescJson")), body.getJSONObject("schemaProps").getJSONObject("gatewayEditorDocument"))) {
            JSONObject config = target.getJSONArray("nodes").getJSONObject(0).getJSONObject("config");
            Assertions.assertEquals("target-api", config.getString("optApiId"));
            Assertions.assertEquals("select 'source-api'", config.getString("sql"));
        }
    }

    @Test
    void flowNativeAndGraphReferencesMoveTogetherWhileLocalCodesStayAndFormalSourceIsOnlyProvenance() {
        JSONObject node = JSONObject.of("nodeId", "local-node", "nodeCode", "local-code", "nodeType", "C", "optCode", "old-page",
                "optParam", JSONObject.of("viewPageId", "old-page"), "subFlowCode", "old-child");
        JSONObject flow = JSONObject.of("flowCode", "old-flow", "flowVersion", 3, "moduleId", "old-module", "nodeList", JSONArray.of(node),
                "flowJsonDesc", JSONObject.of("nodeList", JSONArray.of(JSON.parseObject(node.toJSONString())), "transList", new JSONArray()));
        List<Binding> bindings = List.of(newBinding("flow", "flowCode", "old-flow", "target-flow"), newBinding("flow", "flowCode", "old-child", "target-child"),
                newBinding("module", "moduleId", "old-module", "target-module"), newBinding("page", "pageId", "old-page", "target-page"));
        Preflight result = convert(List.of(ProjectImportDefinition.of("flow", JSONObject.of("flowCode", "old-flow"), "PUBLISHED", "3", "PROJECT", "flow", flow)), bindings);
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString()); Assertions.assertEquals("PROVENANCE_ONLY", result.definitions().get(0).disposition());
        for (JSONArray nodes : List.of(result.definitions().get(0).body().getJSONArray("nodeList"), result.definitions().get(0).body().getJSONObject("flowJsonDesc").getJSONArray("nodeList"))) {
            Assertions.assertEquals("target-page", nodes.getJSONObject(0).getString("optCode"));
            Assertions.assertEquals("target-child", nodes.getJSONObject(0).getString("subFlowCode"));
            Assertions.assertEquals("local-code", nodes.getJSONObject(0).getString("nodeCode"));
        }
    }

    @Test
    void flowGraphOwnerMirrorsFollowTheSameMappingForNewAndRepeatedImports() {
        JSONObject graph = JSONObject.of("attrs", JSONObject.of("flowCode", "source-flow", "moduleId", "source-module",
                        "flowDesc", "source-flow and source-module are literal documentation"),
                "nodeList", JSONArray.of(JSONObject.of("nodeId", "local-node", "nodeCode", "local-code", "flowCode", "source-flow",
                        "applicationId", "A", "subFlowCode", "source-child")),
                "transList", JSONArray.of(JSONObject.of("transId", "local-edge", "flowCode", "source-flow")),
                "roles", JSONArray.of(JSONObject.of("roleCode", "local-role", "moduleId", "source-module")),
                "variables", JSONArray.of(JSONObject.of("varName", "flowCode", "defaultValue", "source-flow")));
        for (boolean frozenString : List.of(false, true)) {
            JSONObject source = JSONObject.of("flowCode", "source-flow", "flowVersion", 0, "applicationId", "A", "moduleId", "source-module",
                    "flowJsonDesc", frozenString ? graph.toJSONString() : graph);
            ProjectImportDefinition definition = def("flow", "flowCode", "source-flow", source);
            String frozenSource = definition.bodyJson();
            for (String targetFlow : List.of("source-flow", "allocated-target-flow")) {
                JSONObject first = null;
                for (boolean repeated : List.of(false, true)) {
                    Binding owner = repeated ? existing("flow", "flowCode", "source-flow", targetFlow)
                            : newBinding("flow", "flowCode", "source-flow", targetFlow);
                    Preflight result = convert(List.of(definition), List.of(owner,
                            existing("module", "moduleId", "source-module", "target-module"),
                            existing("flow", "flowCode", "source-child", "target-child")));
                    Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
                    JSONObject converted = result.definitions().get(0).body();
                    JSONObject document = converted.getJSONObject("flowJsonDesc");
                    Assertions.assertEquals(targetFlow, converted.getString("flowCode"));
                    Assertions.assertEquals(targetFlow, document.getJSONObject("attrs").getString("flowCode"));
                    Assertions.assertEquals("target-module", document.getJSONObject("attrs").getString("moduleId"));
                    Assertions.assertEquals("source-flow", converted.getString("sourceId"));
                    Assertions.assertEquals(graph.getJSONObject("attrs").getString("flowDesc"), document.getJSONObject("attrs").getString("flowDesc"));
                    JSONObject node = document.getJSONArray("nodeList").getJSONObject(0);
                    Assertions.assertEquals(targetFlow, node.getString("flowCode"));
                    Assertions.assertEquals("B", node.getString("applicationId"));
                    Assertions.assertEquals("target-child", node.getString("subFlowCode"));
                    Assertions.assertEquals("local-node", node.getString("nodeId"));
                    Assertions.assertEquals("local-code", node.getString("nodeCode"));
                    Assertions.assertEquals(targetFlow, document.getJSONArray("transList").getJSONObject(0).getString("flowCode"));
                    Assertions.assertEquals("local-role", document.getJSONArray("roles").getJSONObject(0).getString("roleCode"));
                    Assertions.assertEquals("target-module", document.getJSONArray("roles").getJSONObject(0).getString("moduleId"));
                    Assertions.assertEquals(graph.getJSONArray("variables"), document.getJSONArray("variables"));
                    if (first == null) first = converted;
                    else Assertions.assertEquals(first, converted, "A proven repeated binding must retain the same native and graph identities");
                    Assertions.assertEquals(frozenSource, definition.bodyJson(), "Conversion must not rewrite the frozen source");
                    Assertions.assertEquals(graph, definition.body().getJSONObject("flowJsonDesc"));
                }
            }
        }
    }

    @Test
    void conflictingFlowGraphOwnerMirrorsCannotBeSilentlyReboundEvenToTheSelectedTarget() {
        for (boolean frozenString : List.of(false, true)) {
            for (String field : List.of("flowCode", "moduleId")) {
                for (Object conflict : List.of("foreign-owner", "flowCode".equals(field) ? "target-flow" : "target-module", "", 123)) {
                    JSONObject attrs = JSONObject.of("flowCode", "source-flow", "moduleId", "source-module");
                    attrs.put(field, conflict);
                    JSONObject graph = JSONObject.of("attrs", attrs, "nodeList", new JSONArray(), "transList", new JSONArray());
                    JSONObject source = JSONObject.of("flowCode", "source-flow", "flowVersion", 0, "moduleId", "source-module",
                            "flowJsonDesc", frozenString ? graph.toJSONString() : graph);
                    Preflight result = convert(List.of(def("flow", "flowCode", "source-flow", source)), List.of(
                            newBinding("flow", "flowCode", "source-flow", "target-flow"),
                            existing("module", "moduleId", "source-module", "target-module")));
                    Assertions.assertFalse(result.canExecute(), field + "=" + conflict);
                    Assertions.assertTrue(result.definitions().isEmpty());
                    Assertions.assertTrue(result.diagnostics().stream().anyMatch(value -> "ERROR".equals(value.severity())));
                }
            }
        }
    }

    @Test
    void absentFlowGraphOwnerMirrorsRemainAbsentAndCannotSubstituteForANativeModuleBinding() {
        JSONObject graph = JSONObject.of("attrs", JSONObject.of("flowDesc", "No redundant owner fields"), "nodeList", new JSONArray());
        JSONObject source = JSONObject.of("flowCode", "source-flow", "flowVersion", 0, "moduleId", "source-module", "flowJsonDesc", graph);
        ProjectImportDefinition definition = def("flow", "flowCode", "source-flow", source);
        Binding flow = newBinding("flow", "flowCode", "source-flow", "target-flow");
        Preflight converted = convert(List.of(definition), List.of(flow, existing("module", "moduleId", "source-module", "target-module")));
        Assertions.assertTrue(converted.canExecute(), converted.diagnostics().toString());
        Assertions.assertEquals(graph.getJSONObject("attrs"), converted.definitions().get(0).body().getJSONObject("flowJsonDesc").getJSONObject("attrs"));
        Preflight missingModule = convert(List.of(definition), List.of(flow));
        Assertions.assertFalse(missingModule.canExecute());
        Assertions.assertTrue(missingModule.diagnostics().stream().anyMatch(value -> "ERROR".equals(value.severity()) && "$.moduleId".equals(value.referencePath())));
    }

    @Test
    void compositeLocalKeysAndI18nTextArePreservedInsteadOfRenamingCodes() {
        JSONObject source = JSONObject.of("applicationId", "A", "msgKey", "local-message");
        JSONObject target = JSONObject.of("applicationId", "B", "msgKey", "local-message");
        JSONObject message = JSONObject.of("applicationId", "A", "msgKey", "local-message", "msgValue", "literal A old-module unchanged");
        Preflight result = convert(List.of(ProjectImportDefinition.of("i18n", source, "CURRENT", null, "PROJECT", null, message)), List.of(binding("i18n", source, target)));
        Assertions.assertTrue(result.canExecute()); Assertions.assertEquals("literal A old-module unchanged", result.definitions().get(0).body().getString("msgValue"));
        target.put("msgKey", "silently-renamed");
        Assertions.assertFalse(convert(List.of(ProjectImportDefinition.of("i18n", source, "CURRENT", null, "PROJECT", null, message)), List.of(binding("i18n", source, target))).canExecute());
    }

    @Test
    void formalOntologyMapsItsImplementationWhilePreservingPoliciesAndNotes() {
        JSONObject ontology = JSONObject.of("ontologyId", "local-slug", "scope", JSONObject.of("applicationId", "A", "topUnit", "source-tenant", "moduleId", "old-module"),
                "objects", new JSONArray(), "actions", JSONArray.of(JSONObject.of("implementation", JSONObject.of(
                        "kind", "dde-api", "optApiId", "missing-api", "nodeId", "record-node", "note", "Pending trace explanation"))),
                "policies", JSONArray.of(JSONObject.of("roles", JSONArray.of("missing-role"))),
                "attachment", JSONObject.of("__type__", "fileId", "value", "unverified-note-file"),
                "x-design-review", JSONObject.of("approvedBy", "source-user"));
        JSONObject original = JSONObject.parseObject(ontology.toJSONString());
        JSONObject body = JSONObject.of("ontologyId", "source-storage", "version", 2, "publishState", "published",
                "moduleId", "old-module", "applicationId", "A", "topUnit", "source-tenant", "definitionJson", original, "dependencyEvidence", new JSONArray());
        String storage = OntologyIdentity.storageId("tenant", "B", "target-module", "local-slug");
        Preflight result = convert(List.of(ProjectImportDefinition.of("ontology", JSONObject.of("ontologyId", "source-storage"), "PUBLISHED", "2", "PROJECT", null, body)),
                List.of(newBinding("ontology", "ontologyId", "source-storage", storage), newBinding("module", "moduleId", "old-module", "target-module"),
                        existing("api", "optApiId", "missing-api", "target-api")));
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        JSONObject output = result.definitions().get(0).body();
        Assertions.assertEquals("target-api", output.getJSONObject("definitionJson").getJSONArray("actions").getJSONObject(0).getJSONObject("implementation").getString("optApiId"));
        for (String field : List.of("policies", "attachment", "x-design-review"))
            Assertions.assertEquals(original.get(field), output.getJSONObject("definitionJson").get(field));
        Assertions.assertEquals("local-slug", output.getJSONObject("definitionJson").getString("ontologyId"));
        Assertions.assertEquals("FORMAL_ONLY", result.definitions().get(0).disposition());
        Assertions.assertEquals("published", output.getString("publishState"));
        Assertions.assertEquals(2, output.getIntValue("version"));
        Assertions.assertEquals("target-module", output.getString("moduleId"));
        Assertions.assertEquals("B", output.getString("applicationId"));
        Assertions.assertEquals(original, body.get("definitionJson"));
    }

    @Test
    void actualBindingFactsFailClosedWhileUnknownRuntimeConfigurationRemainsAnEditableDraft() {
        ProjectImportDefinition definition = def("module", "moduleId", "source", JSONObject.of("moduleId", "source", "moduleType", "O", "moduleConfig", JSONObject.of("unknown", "source")));
        List<Binding> bindings = List.of(newBinding("module", "moduleId", "source", "target"));
        Preflight editable = convert(List.of(definition), bindings);
        Assertions.assertTrue(editable.canExecute());
        Assertions.assertEquals(definition.body().get("moduleConfig"), editable.definitions().get(0).body().get("moduleConfig"));
        Assertions.assertTrue(editable.diagnostics().stream().anyMatch(item -> "WARN".equals(item.severity()) && item.referencePath().equals("$.moduleConfig")));
        ProjectImportBindingVerifier foreign = (app, user, sourceDefinitions, values) -> {
            Map<TypedKey, BindingProof> proofs = proven(values);
            Binding item = values.get(0); proofs.put(item.source(), new BindingProof(item.target(), "untrusted-tenant", "B", "B".repeat(22), true, true, true, false, false, null, "W"));
            return proofs;
        };
        Preflight result = manager.convert(targetApplication(), List.of(definition), new ProjectImportBindingIndex(bindings), foreign, null);
        Assertions.assertFalse(result.canExecute()); Assertions.assertTrue(result.diagnostics().stream().anyMatch(item -> item.code().endsWith("binding_unverified")));
    }

    @Test
    void applicationAndWorkspaceSingletonDoNotBecomeTargetReplacementDefinitions() {
        JSONObject sourceApp = JSONObject.of("applicationId", "A", "appSetUp", JSONObject.of("overwriteTarget", true));
        JSONObject workspace = JSONObject.of("docId", "source-singleton", "applicationId", "A", "docType", "workspace", "docContent", "{\"fileTree\":{\"applicationId\":\"A\"}}");
        Preflight result = convert(List.of(def("application", "applicationId", "A", sourceApp), def("document", "docId", "source-singleton", workspace)), List.of());
        Assertions.assertTrue(result.canExecute()); Assertions.assertTrue(result.definitions().isEmpty());
        Assertions.assertTrue(result.diagnostics().stream().allMatch(item -> "INFO".equals(item.severity())));
    }

    @Test
    void createFlowKeepsRequestedVersionWithoutRequiringAPublishedVersion() {
        JSONObject options = JSONObject.of("flowVersion", 1, "moduleId", "old-module");
        JSONObject api = JSONObject.of("optApiId", "api", "dataOptDescJson", JSONObject.of("type", "api-gateway", "nodes", JSONArray.of(JSONObject.of("kind", "create-flow",
                "config", JSONObject.of("flowCode", "old-flow", "optParams", options)))));
        api.put("schemaProps", JSONObject.of("gatewayEditorDocument", JSON.parseObject(api.getJSONObject("dataOptDescJson").toJSONString())));
        Binding flow = existing("flow", "flowCode", "old-flow", "target-flow");
        List<Binding> bindings = List.of(newBinding("api", "optApiId", "api", "target-api"), flow, newBinding("module", "moduleId", "old-module", "target-module"));
        Preflight result = convert(List.of(def("api", "optApiId", "api", api)), bindings);
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        JSONObject converted = result.definitions().get(0).body().getJSONObject("dataOptDescJson").getJSONArray("nodes").getJSONObject(0).getJSONObject("config");
        Assertions.assertEquals("target-flow", converted.getString("flowCode"));
        Assertions.assertEquals("target-module", converted.getJSONObject("optParams").getString("moduleId"));
        Assertions.assertEquals(1, converted.getJSONObject("optParams").getIntValue("flowVersion"));
        Assertions.assertEquals(1, result.diagnostics().stream().filter(value -> value.code().equals("import.reference.flow_start_version_preserved") && value.severity().equals("WARN")).count(), "Native and editor mirrors share one non-blocking version notice");
        options.put("flowVersion", "${obsoleteVersion}");
        Assertions.assertTrue(convert(List.of(def("api", "optApiId", "api", api)), bindings).canExecute());
        Preflight missing = convert(List.of(def("api", "optApiId", "api", api)), List.of(bindings.get(0), bindings.get(2)));
        Assertions.assertTrue(missing.canExecute());
        Assertions.assertEquals("old-flow", missing.definitions().get(0).body().getJSONObject("dataOptDescJson").getJSONArray("nodes").getJSONObject(0).getJSONObject("config").getString("flowCode"));
        Assertions.assertTrue(missing.diagnostics().stream().anyMatch(value -> "WARN".equals(value.severity()) && value.referencePath().endsWith(".flowCode")));
        options.put("parentFlowInstId", "actual-old-instance");
        Preflight runtimeParent = convert(List.of(def("api", "optApiId", "api", api)), bindings);
        Assertions.assertTrue(runtimeParent.canExecute());
        Assertions.assertTrue(runtimeParent.diagnostics().stream().anyMatch(value -> "WARN".equals(value.severity()) && value.referencePath().endsWith(".parentFlowInstId")));
        Assertions.assertEquals("actual-old-instance", runtimeParent.definitions().get(0).body().getJSONObject("dataOptDescJson").getJSONArray("nodes").getJSONObject(0).getJSONObject("config").getJSONObject("optParams").getString("parentFlowInstId"));
    }

    @Test
    void scopeSwapsUseOriginalTokensOnceAndNewTargetKeysCannotCollide() {
        JSONObject key = JSONObject.of("roleCode", "role", "optApiId", "api");
        JSONObject power = JSONObject.of("roleCode", "role", "optApiId", "api", "powerType", "A", "optScopeCodes", "one,two");
        Preflight result = convert(List.of(ProjectImportDefinition.of("role", key, "CURRENT", null, "PROJECT", null, power)),
                List.of(binding("role", key, key), newBinding("role", "roleCode", "role", "role"), newBinding("api", "optApiId", "api", "api"),
                        newBinding("data-scope", "optScopeCode", "one", "two"), newBinding("data-scope", "optScopeCode", "two", "one")));
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        Assertions.assertEquals("two,one", result.definitions().get(0).body().getString("optScopeCodes"));
        Assertions.assertThrows(RuntimeException.class, () -> new ProjectImportBindingIndex(List.of(newBinding("page", "pageId", "one", "same"), newBinding("page", "pageId", "two", "same"))));
    }

    @Test
    void tableDesignMovesOnlyExplicitDraftMetadataAndRelationLeavesAndRequiresActualFormalBindings() {
        JSONObject design = JSONObject.of("format", "unified", "tables", JSONArray.of(JSONObject.of("id", "canvas-node", "sources", JSONObject.of(
                "draft", JSONObject.of("id", "draft-table", "content", JSONObject.of("tableId", "draft-table")),
                "metadata", JSONObject.of("id", "formal-table"), "physical", JSONObject.of("id", "physical-name")))),
                "graph", JSONObject.of("relations", JSONArray.of(JSONObject.of("id", "local-edge", "metadataRelationId", "formal-relation", "source", "canvas-node", "target", "canvas-node"))));
        JSONObject document = JSONObject.of("docId", "er", "docType", "tableDesign", "docContent", design.toJSONString());
        List<Binding> bindings = List.of(newBinding("document", "docId", "er", "target-er"), newBinding("table", "tableId", "draft-table", "target-draft"),
                existing("table", "tableId", "formal-table", "target-formal"), existing("relation", "relationId", "formal-relation", "target-relation"));
        Preflight result = convert(List.of(def("document", "docId", "er", document)), bindings);
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        JSONObject output = JSON.parseObject(result.definitions().get(0).body().getString("docContent"));
        JSONObject sources = output.getJSONArray("tables").getJSONObject(0).getJSONObject("sources");
        Assertions.assertEquals("target-draft", sources.getJSONObject("draft").getString("id"));
        Assertions.assertEquals("draft-table", sources.getJSONObject("draft").getJSONObject("content").getString("tableId"));
        Assertions.assertEquals("target-formal", sources.getJSONObject("metadata").getString("id"));
        Assertions.assertEquals("physical-name", sources.getJSONObject("physical").getString("id"));
        Assertions.assertEquals("target-relation", output.getJSONObject("graph").getJSONArray("relations").getJSONObject(0).getString("metadataRelationId"));
        List<Binding> unsafe = new ArrayList<>(bindings); unsafe.set(2, newBinding("table", "tableId", "formal-table", "new-unpublished"));
        Preflight rejected = convert(List.of(def("document", "docId", "er", document)), unsafe);
        Assertions.assertFalse(rejected.canExecute()); Assertions.assertTrue(rejected.diagnostics().stream().anyMatch(item -> item.code().endsWith("formal_table_binding_required")));
        unsafe = new ArrayList<>(bindings); unsafe.set(3, newBinding("relation", "relationId", "formal-relation", "new-unpublished-relation"));
        rejected = convert(List.of(def("document", "docId", "er", document)), unsafe);
        Assertions.assertFalse(rejected.canExecute()); Assertions.assertTrue(rejected.diagnostics().stream().anyMatch(item -> item.code().endsWith("formal_table_binding_required")));
    }

    @Test
    void apiTableReferencesUseImportedDraftForCreationAndRepeatWhileFormalBaselineIsProvenance() {
        JSONObject api = JSONObject.of("optApiId", "api", "applicationId", "A", "dataOptDescJson", JSONObject.of("nodes", JSONArray.of(
                JSONObject.of("id", "local-node", "type", "query", "callParams", JSONObject.of("tableId", "source-table", "querySql", "select 'source-table'")))),
                "schemaProps", JSONObject.of("gatewayEditorDocument", JSONObject.of("id", "api", "type", "api-gateway", "nodes", JSONArray.of(
                        JSONObject.of("id", "local-node", "kind", "query", "config", JSONObject.of("tableId", "source-table", "label", "source-table"))))));
        JSONObject draft = JSONObject.of("tableId", "source-table", "serviceId", "source-db", "tableName", "SOURCE_TABLE", "metadataJson", "{\"columns\":[]}");
        JSONObject formal = JSONObject.of("tableId", "source-table", "serviceId", "source-db", "tableName", "SOURCE_TABLE", "tableType", "T", "columns", new JSONArray());
        List<ProjectImportDefinition> definitions = List.of(def("api", "optApiId", "api", api), def("table", "tableId", "source-table", draft),
                ProjectImportDefinition.of("table", JSONObject.of("tableId", "source-table"), "FORMAL_BASELINE", null, "PROJECT", null, formal));
        for (Binding table : List.of(newBinding("table", "tableId", "source-table", "target-table"), existing("table", "tableId", "source-table", "target-table"))) {
            Preflight result = convert(definitions, List.of(newBinding("api", "optApiId", "api", "target-api"), table,
                    resource("service", "serviceId", "source-db", "target-db")));
            Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
            JSONObject output = result.definitions().stream().filter(value -> "api".equals(value.sourceKey().kind())).findFirst().orElseThrow().body();
            JSONObject backend = output.getJSONObject("dataOptDescJson").getJSONArray("nodes").getJSONObject(0);
            JSONObject editor = output.getJSONObject("schemaProps").getJSONObject("gatewayEditorDocument");
            Assertions.assertEquals("target-table", backend.getJSONObject("callParams").getString("tableId"));
            Assertions.assertEquals("target-table", editor.getJSONArray("nodes").getJSONObject(0).getJSONObject("config").getString("tableId"));
            Assertions.assertEquals("target-api", editor.getString("id"));
            Assertions.assertEquals("local-node", backend.getString("id"));
            Assertions.assertEquals("select 'source-table'", backend.getJSONObject("callParams").getString("querySql"));
            Assertions.assertEquals("source-table", editor.getJSONArray("nodes").getJSONObject(0).getJSONObject("config").getString("label"));
            var importedDraft = result.definitions().stream().filter(value -> "table".equals(value.sourceKey().kind()) && "DRAFT".equals(value.sourceState())).findFirst().orElseThrow();
            Assertions.assertEquals("DRAFT_ONLY", importedDraft.disposition());
            Assertions.assertEquals("target-db", importedDraft.body().getString("serviceId"));
            Assertions.assertEquals("PROVENANCE_ONLY", result.definitions().stream().filter(value -> "FORMAL_BASELINE".equals(value.sourceState())).findFirst().orElseThrow().disposition());
        }
        Preflight unknown = convert(List.of(def("api", "optApiId", "api", api)), List.of(newBinding("api", "optApiId", "api", "target-api")));
        Assertions.assertTrue(unknown.canExecute());
        Assertions.assertTrue(unknown.diagnostics().stream().anyMatch(value -> value.code().endsWith("dependency_unbound") && value.referencePath().endsWith(".tableId")));
        Assertions.assertEquals("source-table", unknown.definitions().get(0).body().getJSONObject("dataOptDescJson").getJSONArray("nodes").getJSONObject(0).getJSONObject("callParams").getString("tableId"));
    }

    @Test
    void metadataJsonColumnRulesAndCatalogsUseExactStringBoundaryAndKeepLocalColumnNames() {
        JSONObject body = JSONObject.of("tableId", "draft", "serviceId", "database", "metadataJson", JSONObject.of("columns", JSONArray.of(JSONObject.of(
                "columnName", "database", "checkRuleId", "rule", "referenceType", "1", "referenceData", "catalog"))).toJSONString());
        Preflight result = convert(List.of(def("table", "tableId", "draft", body)), List.of(newBinding("table", "tableId", "draft", "target-draft"),
                resource("service", "serviceId", "database", "target-db"), resource("rule", "ruleId", "rule", "target-rule"), resource("catalog", "catalogCode", "catalog", "target-catalog")));
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        JSONObject column = JSON.parseObject(result.definitions().get(0).body().getString("metadataJson")).getJSONArray("columns").getJSONObject(0);
        Assertions.assertEquals("target-rule", column.getString("checkRuleId")); Assertions.assertEquals("target-catalog", column.getString("referenceData"));
        Assertions.assertEquals("database", column.getString("columnName"));
    }

    @Test
    void gatewayDatabaseResourcesAreTypedAndCommitLiteralListsDoNotTreatStringsAsCsv() {
        JSONObject graph = JSONObject.of("type", "api-gateway", "nodes", JSONArray.of(
                JSONObject.of("kind", "sql-query", "config", JSONObject.of("databaseId", "db", "sql", "select 'db'")),
                JSONObject.of("kind", "schema-inspect", "config", JSONObject.of("databaseId", "db", "tableNames", "db", "tableId", "ordinary-field")),
                JSONObject.of("kind", "commit", "config", JSONObject.of("databaseCodes", JSONArray.of("db", "db-two"))),
                JSONObject.of("kind", "commit", "config", JSONObject.of("databaseCodes", "db,db-two"))));
        JSONObject api = JSONObject.of("optApiId", "api", "dataOptDescJson", graph.toJSONString());
        Preflight result = convert(List.of(def("api", "optApiId", "api", api)), List.of(newBinding("api", "optApiId", "api", "target-api"),
                resource("service", "serviceId", "db", "target-db"), resource("service", "serviceId", "db-two", "target-db-two"), resource("service", "serviceId", "db,db-two", "one-native-service")));
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        JSONArray nodes = JSON.parseObject(result.definitions().get(0).body().getString("dataOptDescJson")).getJSONArray("nodes");
        Assertions.assertEquals("target-db", nodes.getJSONObject(0).getJSONObject("config").getString("databaseId"));
        Assertions.assertEquals("select 'db'", nodes.getJSONObject(0).getJSONObject("config").getString("sql"));
        Assertions.assertEquals("ordinary-field", nodes.getJSONObject(1).getJSONObject("config").getString("tableId"));
        Assertions.assertEquals("db", nodes.getJSONObject(1).getJSONObject("config").getString("tableNames"));
        Assertions.assertEquals(JSONArray.of("target-db", "target-db-two"), nodes.getJSONObject(2).getJSONObject("config").getJSONArray("databaseCodes"));
        Assertions.assertEquals("one-native-service", nodes.getJSONObject(3).getJSONObject("config").getString("databaseCodes"));
    }

    @Test
    void flowRoleDiscriminatorsAndLocalWorkTeamsKeepTheirDifferentMeanings() {
        JSONArray nodes = JSONArray.of(JSONObject.of("nodeCode", "ro", "roleType", "RO", "roleCode", "same"),
                JSONObject.of("nodeCode", "sf", "roleType", "SF", "roleCode", "same"), JSONObject.of("nodeCode", "bj", "roleType", "BJ", "roleCode", "same"));
        JSONObject flow = JSONObject.of("flowCode", "flow", "flowVersion", 0, "nodeList", nodes, "flowJsonDesc", JSONObject.of("nodeList", JSON.parseArray(nodes.toJSONString())));
        List<Binding> bindings = List.of(newBinding("flow", "flowCode", "flow", "target-flow"), newBinding("role", "roleCode", "same", "target-role"), resource("formula", "formulaCode", "same", "target-formula"));
        Preflight result = convert(List.of(def("flow", "flowCode", "flow", flow)), bindings);
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        for (JSONArray output : List.of(result.definitions().get(0).body().getJSONArray("nodeList"), result.definitions().get(0).body().getJSONObject("flowJsonDesc").getJSONArray("nodeList"))) {
            Assertions.assertEquals("target-role", output.getJSONObject(0).getString("roleCode")); Assertions.assertEquals("target-formula", output.getJSONObject(1).getString("roleCode"));
            Assertions.assertEquals("same", output.getJSONObject(2).getString("roleCode"));
        }
        nodes.getJSONObject(0).put("roleType", "GW");
        Preflight preserved = convert(List.of(def("flow", "flowCode", "flow", flow)), bindings);
        Assertions.assertTrue(preserved.canExecute());
        Assertions.assertEquals("same", preserved.definitions().get(0).body().getJSONArray("nodeList").getJSONObject(0).getString("roleCode"));
        Assertions.assertTrue(preserved.diagnostics().stream().anyMatch(value -> "WARN".equals(value.severity()) && value.referencePath().endsWith(".roleCode")));
    }

    @Test
    void ontologyDraftMapsDeclaredSourceBindingsFromTheBodyAndPreservesAuxiliaryContent() {
        JSONObject column = JSONObject.of("kind", "column", "serviceId", "source-db", "tableId", "source-table", "column", "ID",
                "checkRuleId", "source-rule", "referenceType", "1", "dictionaryCode", "source-dictionary", "version", "source-version");
        JSONObject content = JSONObject.of("scope", JSONObject.of("applicationId", "A"), "description", "source-db source-table are literal notes",
                "objects", JSONArray.of(JSONObject.of("key", JSONObject.of("source", JSONObject.of("kind", "table", "serviceId", "source-db", "tableId", "source-table")),
                        "properties", JSONArray.of(JSONObject.of("source", column),
                                JSONObject.of("source", JSONObject.of("kind", "dde-api", "optApiId", "source-api")),
                                JSONObject.of("source", JSONObject.of("kind", "page", "pageId", "source-page"))))),
                "links", JSONArray.of(JSONObject.of("source", JSONObject.of("kind", "relation", "serviceId", "source-db", "relationId", "source-relation"))),
                "lifecycles", JSONArray.of(JSONObject.of("source", JSONObject.of("kind", "workflow", "flowCode", "source-flow", "version", "2"))),
                "examples", JSONObject.of("source", column.clone()));
        JSONObject body = JSONObject.of("docId", "draft", "docType", "ontology", "docContent", content.toJSONString());
        ProjectImportDefinition definition = def("document", "docId", "draft", body);
        SnapshotDefinition snapshot = new SnapshotDefinition("document", definition.sourceKey().key(), "DRAFT", "0", "ontology", "PROJECT", body);
        JSONArray diagnostics = new JSONArray();
        List<SnapshotReference> sourceReferences = ProjectSnapshotReferences.extract(snapshot);
        Assertions.assertEquals(sourceReferences, ProjectSnapshotReferences.extractForImport(snapshot, diagnostics), "Import re-extracts the BODY without relying on archived dependency declarations");
        Assertions.assertEquals(11, sourceReferences.size());
        Assertions.assertTrue(sourceReferences.stream().noneMatch(SnapshotReference::required), "Auxiliary sources do not become completeness gates");
        Assertions.assertTrue(diagnostics.isEmpty());
        Preflight result = convert(List.of(definition), List.of(newBinding("document", "docId", "draft", "target-draft"),
                resource("service", "serviceId", "source-db", "target-db"), existing("table", "tableId", "source-table", "target-table"),
                resource("rule", "ruleId", "source-rule", "target-rule"), resource("catalog", "catalogCode", "source-dictionary", "target-dictionary"),
                existing("relation", "relationId", "source-relation", "target-relation"), newBinding("api", "optApiId", "source-api", "target-api"),
                newBinding("page", "pageId", "source-page", "target-page"), newBinding("flow", "flowCode", "source-flow", "target-flow")));
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        JSONObject output = JSON.parseObject(result.definitions().get(0).body().getString("docContent"));
        JSONObject object = output.getJSONArray("objects").getJSONObject(0);
        Assertions.assertEquals("target-db", object.getJSONObject("key").getJSONObject("source").getString("serviceId"));
        Assertions.assertEquals("target-table", object.getJSONObject("key").getJSONObject("source").getString("tableId"));
        JSONObject mappedColumn = object.getJSONArray("properties").getJSONObject(0).getJSONObject("source");
        Assertions.assertEquals("target-db", mappedColumn.getString("serviceId"));
        Assertions.assertEquals("target-table", mappedColumn.getString("tableId"));
        Assertions.assertEquals("target-rule", mappedColumn.getString("checkRuleId"));
        Assertions.assertEquals("target-dictionary", mappedColumn.getString("dictionaryCode"));
        Assertions.assertEquals("ID", mappedColumn.getString("column"));
        Assertions.assertEquals("source-version", mappedColumn.getString("version"));
        Assertions.assertEquals("target-api", object.getJSONArray("properties").getJSONObject(1).getJSONObject("source").getString("optApiId"));
        Assertions.assertEquals("target-page", object.getJSONArray("properties").getJSONObject(2).getJSONObject("source").getString("pageId"));
        Assertions.assertEquals("target-relation", output.getJSONArray("links").getJSONObject(0).getJSONObject("source").getString("relationId"));
        Assertions.assertEquals("target-flow", output.getJSONArray("lifecycles").getJSONObject(0).getJSONObject("source").getString("flowCode"));
        Assertions.assertEquals("2", output.getJSONArray("lifecycles").getJSONObject(0).getJSONObject("source").getString("version"));
        for (String field : List.of("scope", "description", "examples")) Assertions.assertEquals(content.get(field), output.get(field));
        Assertions.assertEquals(content.toJSONString(), body.getString("docContent"), "Source archive BODY remains unchanged");
    }

    @Test
    void unboundOntologySourcesStayEditableAndReportTheExactUnmappedLeaves() {
        JSONObject source = JSONObject.of("kind", "column", "serviceId", "unbound-db", "tableId", "unbound-table", "column", "ID");
        String original = "\n" + JSONObject.of("objects", JSONArray.of(JSONObject.of("properties", JSONArray.of(JSONObject.of("source", source))))).toJSONString() + "\n";
        JSONObject body = JSONObject.of("docId", "notes", "docType", "ontology", "docContent", original);
        ProjectImportDefinition definition = def("document", "docId", "notes", body);
        Preflight result = convert(List.of(definition), List.of(newBinding("document", "docId", "notes", "target-notes")));
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        Assertions.assertEquals(original, result.definitions().get(0).body().getString("docContent"));
        Assertions.assertEquals(Set.of("$.docContent.objects[0].properties[0].source.serviceId", "$.docContent.objects[0].properties[0].source.tableId"),
                result.diagnostics().stream().filter(item -> "WARN".equals(item.severity()) && item.code().endsWith("dependency_unbound"))
                        .map(Diagnostic::referencePath).collect(java.util.stream.Collectors.toSet()));
        Assertions.assertTrue(ProjectImportReferenceManagerImpl.deferredRuntimeReference(definition, "$.docContent.objects[0].properties[0].source.tableId"));
    }

    @Test
    void incompleteOntologyDocumentKeepsVersionAndRequirementNotesWithoutBindings() {
        JSONObject definition = JSONObject.of("ontologyId", "slug", "scope", false,
                "objects", JSONArray.of(false, JSONObject.of("key", JSONObject.of("source", JSONObject.of("tableId", "missing-table", "version", "a".repeat(32))))),
                "lifecycles", JSONArray.of(JSONObject.of("source", JSONObject.of("kind", "workflow", "flowCode", "missing-flow", "version", "2"))),
                "provenance", JSONObject.of("properties", JSONObject.of("object.field[0]", JSONObject.of("requirementRef", JSONObject.of("docId", "missing-doc")))));
        String original = "\n" + definition.toJSONString() + "\n";
        JSONObject body = JSONObject.of("docId", "notes", "docType", "ontology", "moduleId", "module", "applicationId", "A", "docContent", original);
        Preflight result = convert(List.of(def("document", "docId", "notes", body)), List.of(newBinding("document", "docId", "notes", "target-notes"),
                newBinding("module", "moduleId", "module", "target-module")));
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        JSONObject output = result.definitions().get(0).body();
        Assertions.assertEquals(original, output.getString("docContent"));
        Assertions.assertEquals("target-module", output.getString("moduleId"));
        Assertions.assertEquals("B", output.getString("applicationId"));
        Assertions.assertFalse(convert(List.of(def("document", "docId", "notes", body)), List.of(newBinding("document", "docId", "notes", "target-notes"))).canExecute(), "Native document ownership still requires a real module binding");
    }

    @Test
    void targetProofIsOneBatchForOneHundredOrOneThousandDefinitions() {
        for (int size : List.of(100, 1000)) {
            List<ProjectImportDefinition> definitions = new ArrayList<>(); List<Binding> bindings = new ArrayList<>();
            for (int i = 0; i < size; i++) {
                String source = "source-" + i; definitions.add(def("module", "moduleId", source, JSONObject.of("moduleId", source, "moduleType", "O")));
                bindings.add(newBinding("module", "moduleId", source, "target-" + i));
            }
            AtomicInteger calls = new AtomicInteger();
            Preflight result = manager.convert(targetApplication(), definitions, new ProjectImportBindingIndex(bindings), (app, user, sourceDefinitions, values) -> { calls.incrementAndGet(); return proven(values); }, null);
            Assertions.assertTrue(result.canExecute()); Assertions.assertEquals(size, result.definitions().size()); Assertions.assertEquals(1, calls.get());
        }
    }

    @Test
    void sourceResourceAssociationIsContextWithoutTargetMappingOrPermissionWrite() {
        JSONObject key = JSONObject.of("applicationId", "A", "resourceId", "db");
        JSONObject source = JSONObject.of("applicationId", "A", "topUnit", "source-tenant", "resourceId", "db", "resourceType", "1", "associationType", "W");
        ProjectImportDefinition definition = ProjectImportDefinition.of("resource-binding", key, "CURRENT", null, "PROJECT", null, source);
        Preflight result = convert(List.of(definition), List.of());
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        Assertions.assertTrue(result.definitions().isEmpty(), "Source authorization cannot become a target write instruction");
        Assertions.assertTrue(result.diagnostics().stream().anyMatch(value -> value.code().endsWith("resource_binding_preserved") && "INFO".equals(value.severity())));
        Assertions.assertEquals("W", definition.body().getString("associationType"), "Raw source archive evidence remains unchanged");
    }

    @Test
    void declaredWriteOperatorCannotUseReadOnlyResourceProofEvenWhenBindingRequestsOnlyRead() {
        JSONObject node = JSONObject.of("kind", "sql-run", "config", JSONObject.of("databaseId", "db", "sql", "update demo set v=1"));
        JSONObject api = JSONObject.of("optApiId", "api", "dataOptDescJson", JSONObject.of("type", "api-gateway", "nodes", JSONArray.of(node)));
        List<Binding> bindings = List.of(newBinding("api", "optApiId", "api", "target-api"), resource("service", "serviceId", "db", "target-db"));
        ProjectImportBindingVerifier readOnly = (app, user, definitions, values) -> {
            Map<TypedKey, BindingProof> result = proven(values); Binding resource = values.stream().filter(value -> "service".equals(value.source().kind())).findFirst().orElseThrow();
            result.put(resource.source(), new BindingProof(resource.target(), "tenant", "B", "B".repeat(22), true, true, true, true, false, DIGEST, "R")); return result;
        };
        ProjectImportDefinition sourceAssociation = ProjectImportDefinition.of("resource-binding", JSONObject.of("applicationId", "A", "resourceId", "db"), "CURRENT", null, "PROJECT", null,
                JSONObject.of("applicationId", "A", "resourceId", "db", "resourceType", "1", "associationType", "W"));
        List<ProjectImportDefinition> definitions = List.of(def("api", "optApiId", "api", api), sourceAssociation);
        Preflight rejected = manager.convert(targetApplication(), definitions, new ProjectImportBindingIndex(bindings), readOnly, null);
        Assertions.assertFalse(rejected.canExecute()); Assertions.assertTrue(rejected.diagnostics().stream().anyMatch(value -> value.code().endsWith("binding_unverified")));
        node.put("kind", "sql-query");
        Assertions.assertTrue(manager.convert(targetApplication(), List.of(def("api", "optApiId", "api", api), sourceAssociation), new ProjectImportBindingIndex(bindings), readOnly, null).canExecute(), "An unused source W association cannot enlarge or override the real target R capability");
    }

    @Test
    void wrappedCreateFlowPreservesRequestedVersionAndRemapsOnlyTheModule() {
        JSONArray entries = JSONArray.of(JSONObject.of("key", "flowVersion", "value", 2),
                JSONObject.of("key", "moduleId", "value", "old-module"),
                JSONObject.of("key", "parentFlowInstId", "template", "${parentFlowInstId}"));
        JSONObject api = JSONObject.of("optApiId", "api", "dataOptDescJson", JSONObject.of("type", "api-gateway", "nodes", JSONArray.of(JSONObject.of("kind", "create-flow",
                "config", JSONObject.of("flowCode", "old-flow", "optParams", JSONObject.of("__type__", "list-as-map", "value", entries))))));
        List<Binding> bindings = List.of(newBinding("api", "optApiId", "api", "target-api"), existing("flow", "flowCode", "old-flow", "target-flow"),
                newBinding("module", "moduleId", "old-module", "target-module"));
        Preflight result = convert(List.of(def("api", "optApiId", "api", api)), bindings);
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        JSONArray output = result.definitions().get(0).body().getJSONObject("dataOptDescJson").getJSONArray("nodes").getJSONObject(0).getJSONObject("config").getJSONObject("optParams").getJSONArray("value");
        Assertions.assertEquals(2, output.getJSONObject(0).getIntValue("value"));
        Assertions.assertEquals("target-module", output.getJSONObject(1).getString("value"));
        Assertions.assertEquals("${parentFlowInstId}", output.getJSONObject(2).getString("template"));
        entries.add(JSONObject.of("key", "moduleId", "value", "old-module"));
        Assertions.assertTrue(convert(List.of(def("api", "optApiId", "api", api)), bindings).canExecute());
    }

    @Test
    void commonModuleIsBindingOnlyAndDeletedSourceCannotBeAnAppendInstruction() {
        ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class);
        Mockito.when(modules.requireCommonModuleId("B")).thenReturn("stored-native-common");
        ReflectionTestUtils.setField(manager, "modules", modules);
        JSONObject common = JSONObject.of("moduleId", "A_common", "applicationId", "A", "moduleType", "C", "moduleName", "Source common name");
        ProjectImportDefinition definition = ProjectImportDefinition.of("module", JSONObject.of("moduleId", "A_common"), "CURRENT", null, "PROJECT", null, common);
        Preflight result = convert(List.of(definition), List.of(existing("module", "moduleId", "A_common", "stored-native-common")));
        Assertions.assertTrue(result.canExecute()); Assertions.assertEquals("BIND_ONLY", result.definitions().get(0).disposition());
        Assertions.assertFalse(convert(List.of(definition), List.of(newBinding("module", "moduleId", "A_common", "random-common"))).canExecute());
        JSONObject page = JSONObject.of("pageId", "deleted-page", "deleted", true);
        Preflight deleted = convert(List.of(def("page", "pageId", "deleted-page", page)), List.of(newBinding("page", "pageId", "deleted-page", "target-page")));
        Assertions.assertFalse(deleted.canExecute()); Assertions.assertTrue(deleted.definitions().isEmpty());
        Assertions.assertTrue(deleted.diagnostics().stream().anyMatch(value -> value.code().endsWith("source_deleted")));
    }

    @Test
    void unresolvedRuntimeTargetsRemainRawWarningsButMalformedGraphContainersStillBlock() {
        JSONObject api = JSONObject.of("optApiId", "api", "dataOptDescJson", JSONObject.of("nodes", JSONArray.of(
                JSONObject.of("type", "createFlow", "callParams", JSONObject.of("flowCode", "missing-flow", "optParams", JSONObject.of("flowVersion", 7))))));
        Preflight result = convert(List.of(def("api", "optApiId", "api", api)), List.of(newBinding("api", "optApiId", "api", "target-api")));
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        Assertions.assertEquals(api.getJSONObject("dataOptDescJson"), result.definitions().get(0).body().getJSONObject("dataOptDescJson"));
        Assertions.assertTrue(result.diagnostics().stream().anyMatch(value -> value.code().endsWith("dependency_unbound") && "WARN".equals(value.severity())));
        api.getJSONObject("dataOptDescJson").put("nodes", "not-an-array");
        Preflight malformed = convert(List.of(def("api", "optApiId", "api", api)), List.of(newBinding("api", "optApiId", "api", "target-api")));
        Assertions.assertFalse(malformed.canExecute()); Assertions.assertTrue(malformed.diagnostics().stream().anyMatch(value -> "ERROR".equals(value.severity()) && value.referencePath().endsWith(".nodes")));
    }

    @Test
    void declaredRuntimeReferenceIsPreservedWithoutPretendingItIsAMissingStaticBinding() {
        JSONObject api = JSONObject.of("optApiId", "api", "dataOptDescJson", JSONObject.of("nodes", JSONArray.of(JSONObject.of("type", "sqlQuery", "callParams", JSONObject.of("databaseId", JSONObject.of("__type__", "variable", "value", "databaseId"), "querySql", "select 1")))));
        Preflight result = convert(List.of(def("api", "optApiId", "api", api)), List.of(newBinding("api", "optApiId", "api", "target-api")));
        Assertions.assertTrue(result.canExecute()); Assertions.assertEquals(1, result.definitions().size());
        Assertions.assertTrue(result.diagnostics().isEmpty(), result.diagnostics().toString());
        Assertions.assertEquals(api.getJSONObject("dataOptDescJson"), result.definitions().get(0).body().getJSONObject("dataOptDescJson"));
        Assertions.assertEquals("variable", api.getJSONObject("dataOptDescJson").getJSONArray("nodes").getJSONObject(0).getJSONObject("callParams").getJSONObject("databaseId").getString("__type__"));
    }

    @Test
    void missingStaticTemplatesIdentifyBothNativeNodesWhileDynamicFileExpressionsStayExact() {
        JSONObject staticFile = JSONObject.of("__type__", "fileId", "value", "static-template");
        JSONObject dynamicFile = JSONObject.of("__type__", "fileId", "value", "${document.templateFileId}");
        JSONObject body = JSONObject.of("optApiId", "api", "dataOptDescJson", JSONObject.of("nodes", JSONArray.of(
                JSONObject.of("id", "report", "type", "report", "callParams", JSONObject.of("templateFile", staticFile)),
                JSONObject.of("id", "dynamic", "type", "report", "callParams", JSONObject.of("templateFile", dynamicFile)))),
                "schemaProps", JSONObject.of("gatewayEditorDocument", JSONObject.of("type", "api-gateway", "nodes", JSONArray.of(
                        JSONObject.of("id", "dynamic", "kind", "report", "config", JSONObject.of("templateFile", dynamicFile)),
                        JSONObject.of("id", "report", "kind", "report", "config", JSONObject.of("templateFile", staticFile))))));
        Preflight result = convert(List.of(def("api", "optApiId", "api", body)), List.of(newBinding("api", "optApiId", "api", "target-api")));
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        Assertions.assertEquals(2, result.diagnostics().size(), "Only the two static-template mirrors need a warning");
        for (var diagnostic : result.diagnostics()) {
            Assertions.assertEquals("WARN", diagnostic.severity());
            Assertions.assertEquals("report", diagnostic.referenceContext().getString("nodeId"));
            Assertions.assertEquals("external-file", diagnostic.referenceContext().getString("referenceKind"));
            Assertions.assertEquals("static-template", diagnostic.referenceContext().getString("referenceValue"));
        }
        Assertions.assertEquals(body.getJSONObject("dataOptDescJson"), result.definitions().get(0).body().getJSONObject("dataOptDescJson"));
        Assertions.assertEquals(body.getJSONObject("schemaProps"), result.definitions().get(0).body().getJSONObject("schemaProps"));
    }

    @Test
    void applicationRootDocumentsAndModuleParentsFollowApplicationIdentityWithoutInventingModuleBindings() {
        ModuleInfoDao modules = Mockito.mock(ModuleInfoDao.class);
        Mockito.when(modules.requireCommonModuleId("B")).thenReturn("B_common");
        ReflectionTestUtils.setField(manager, "modules", modules);
        JSONObject document = JSONObject.of("docId", "requirement", "applicationId", "A", "moduleId", "A", "docType", "requirement", "docContent", "A and A_common stay in prose\r\n");
        JSONObject common = JSONObject.of("moduleId", "A_common", "applicationId", "A", "preModuleId", "A", "moduleType", "C");
        List<ProjectImportDefinition> source = List.of(
                ProjectImportDefinition.of("document", JSONObject.of("docId", "requirement"), "CURRENT", null, "PROJECT", "md", document),
                ProjectImportDefinition.of("module", JSONObject.of("moduleId", "A_common"), "CURRENT", null, "PROJECT", null, common));
        Preflight result = convert(source, List.of(newBinding("document", "docId", "requirement", "target-document"), existing("module", "moduleId", "A_common", "B_common")));
        Assertions.assertTrue(result.canExecute(), result.diagnostics().toString());
        JSONObject actualDocument = result.definitions().stream().filter(value -> "document".equals(value.sourceKey().kind())).findFirst().orElseThrow().body();
        JSONObject actualCommon = result.definitions().stream().filter(value -> "module".equals(value.sourceKey().kind())).findFirst().orElseThrow().body();
        Assertions.assertEquals("B", actualDocument.getString("applicationId")); Assertions.assertEquals("B", actualDocument.getString("moduleId"));
        Assertions.assertEquals(document.getString("docContent"), actualDocument.getString("docContent"));
        Assertions.assertEquals("B_common", actualCommon.getString("moduleId")); Assertions.assertEquals("B", actualCommon.getString("preModuleId"));
        Assertions.assertEquals("A", document.getString("moduleId")); Assertions.assertEquals("A", common.getString("preModuleId"));
        document.put("moduleId", "missing-module");
        Assertions.assertFalse(convert(List.of(ProjectImportDefinition.of("document", JSONObject.of("docId", "requirement"), "CURRENT", null, "PROJECT", "md", document)),
                List.of(newBinding("document", "docId", "requirement", "target-document"))).canExecute());
        document.put("moduleId", JSONObject.of("__type__", "variable", "value", "A")); String original = document.toJSONString();
        Preflight dynamic = convert(List.of(ProjectImportDefinition.of("document", JSONObject.of("docId", "requirement"), "CURRENT", null, "PROJECT", "md", document)),
                List.of(newBinding("document", "docId", "requirement", "target-document")));
        Assertions.assertFalse(dynamic.canExecute()); Assertions.assertTrue(dynamic.diagnostics().stream().anyMatch(value -> "import.reference.path_unresolved".equals(value.code())));
        Assertions.assertEquals(original, document.toJSONString());
    }

    private Preflight convert(List<ProjectImportDefinition> definitions, List<Binding> bindings) {
        return manager.convert(targetApplication(), definitions, new ProjectImportBindingIndex(bindings), (app, user, sourceDefinitions, values) -> proven(values), null);
    }
    private static Map<TypedKey, BindingProof> proven(List<Binding> bindings) {
        Map<TypedKey, BindingProof> result = new HashMap<>();
        for (Binding item : bindings) result.put(item.source(), new BindingProof(item.target(), "tenant", "B", "B".repeat(22),
                true, true, true, !"NEW".equals(item.mode()), false, item.expectedTargetDigest(), "W"));
        return result;
    }
    private static ApplicationInfo targetApplication() {
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("B"); app.setTopUnit("tenant"); app.setProjectIdentity("B".repeat(22)); return app;
    }
    private static ProjectImportDefinition def(String kind, String field, String value, JSONObject body) {
        return ProjectImportDefinition.of(kind, JSONObject.of(field, value), "DRAFT", "0", "PROJECT", null, body);
    }
    private static TypedKey key(String kind, String field, String value) { return TypedKey.of(kind, JSONObject.of(field, value)); }
    private static Binding newBinding(String kind, String field, String source, String target) {
        return new Binding(key(kind, field, source), key(kind, field, target), "NEW", "W", null);
    }
    private static Binding binding(String kind, JSONObject source, JSONObject target) {
        return new Binding(TypedKey.of(kind, source), TypedKey.of(kind, target), "NEW", "W", null);
    }
    private static Binding external(String source, String target) {
        return new Binding(key("external-file", "fileId", source), key("external-file", "fileId", target), "EXTERNAL_FILE", "R", DIGEST);
    }
    private static Binding existing(String kind, String field, String source, String target) {
        return new Binding(key(kind, field, source), key(kind, field, target), "EXISTING", "R", DIGEST);
    }
    private static Binding resource(String kind, String field, String source, String target) {
        return new Binding(key(kind, field, source), key(kind, field, target), "RESOURCE", "R", DIGEST);
    }
}
