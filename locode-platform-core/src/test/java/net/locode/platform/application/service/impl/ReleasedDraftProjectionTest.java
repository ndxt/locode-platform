package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.application.utils.ProjectMetadataDraftProjection;
import net.locode.platform.resource.dao.TableStructDao;
import net.locode.platform.resource.po.TableStruct;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.*;

class ReleasedDraftProjectionTest {
    @Test
    void releasedOntologyRestoresIntoOnlyOneRootDraftWithoutPublishing() throws Exception {
        ApplicationInfo app = application();
        ProjectArchivePackage released = fixture(app, true, true, true, true);
        ProjectArchivePackage protection = fixture(app, false, true);
        ProjectArchivePackage projected = projection(protection).project(app, released, protection);
        JSONObject original = row(released, "ontology", "formal-ontology", "PUBLISHED").body().getJSONObject("definitionJson");
        JSONObject expected = JSON.parseObject(original.toJSONString()); expected.put("x-ontology-group", "");
        for (ProjectArchivePackage archive : List.of(projected, ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(projected)),
                ProjectArchiveIO.readTree(ProjectArchiveIO.treeFiles(projected)))) {
            var root = row(archive, "document", "released-root", "CURRENT");
            Assertions.assertEquals("0", root.version());
            Assertions.assertEquals(expected, JSON.parseObject(root.body().getString("docContent")));
            Assertions.assertEquals("module-main模型", root.body().getString("docName"));
            Assertions.assertTrue(archive.files().containsKey(".locode/ontology/released-root/info_0.json"));
            Assertions.assertTrue(ProjectArchiveIO.decodeDefinitions(archive).stream().noneMatch(value -> "ontology".equals(value.objectKey().getString("kind"))));
            Assertions.assertTrue(archive.files().keySet().stream().noneMatch(path -> path.contains("/dependency_")));
            Assertions.assertTrue(ProjectRestoreApplyManagerImpl.writable(ProjectImportDraftSource.verificationDefinitions(archive,
                    List.of(net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey.of("document", JSONObject.of("docId", "released-root")))))
                    .keySet().stream().anyMatch(key -> "document".equals(key.kind())));
        }
    }

    @Test
    void frozenSelectionsKeepEveryFormalVersionWhileRestorationUsesTheLatest() throws Exception {
        ApplicationInfo app = application();
        ProjectArchivePackage latest = fixture(app, true, true, true, true);
        JSONObject manifest = latest.manifest(); Map<String, byte[]> files = new LinkedHashMap<>(latest.files());
        JSONObject ontology = manifest.getJSONArray("objects").stream().map(value -> (JSONObject) value)
                .filter(value -> "ontology".equals(value.getJSONObject("objectKey").getString("kind"))).findFirst().orElseThrow();
        JSONObject earlier = JSON.parseObject(ontology.getJSONArray("definitions").getJSONObject(0).toJSONString());
        earlier.put("version", "2");
        for (Object value : earlier.getJSONArray("locations")) {
            JSONObject location = (JSONObject) value; String originalPath = location.getString("path");
            String path = originalPath.replace("_3.json", "_2.json"); location.put("path", path);
            if ("BODY".equals(location.getString("role"))) {
                JSONObject info = JSON.parseObject(files.get(originalPath)); info.put("version", 2);
                info.getJSONObject("definitionJson").put("description", "Earlier frozen definition");
                files.put(path, ProjectArchiveSupport.canonicalBytes(info));
            } else {
                JSONArray dependencies = JSON.parseArray(new String(files.get(originalPath), java.nio.charset.StandardCharsets.UTF_8));
                dependencies.getJSONObject(0).put("version", 2); dependencies.getJSONObject(0).put("requiredVersion", "earlier-source");
                files.put(path, ProjectArchiveSupport.canonicalBytes(dependencies));
            }
            manifest.getJSONArray("files").add(JSONObject.of("path", path, "mediaType", "JSON", "bytes", 0, "sha256", "0".repeat(64)));
        }
        ontology.getJSONArray("definitions").add(earlier);
        ProjectArchivePackage source = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
        ProjectArchivePackage selected = new ProjectSnapshotManagerImpl().selectArchive(source,
                new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.RELEASE, ProjectSnapshotRequest.SelectionMode.SELECTED,
                        List.of(), List.of(ProjectArchiveSupport.objectKey("ontology", JSONObject.of("ontologyId", "formal-ontology")))), "importer");
        ProjectArchivePackage protection = fixture(app, false, true);
        ProjectArchivePackage projected = projection(protection).project(app, source, protection);
        var expected = ProjectArchiveIO.decodeDefinitions(source).stream().filter(value -> "ontology".equals(value.objectKey().getString("kind"))).toList();
        for (ProjectArchivePackage archive : List.of(selected, ProjectArchiveIO.readZip(ProjectArchiveIO.writeZip(selected)))) {
            var actual = ProjectArchiveIO.decodeDefinitions(archive).stream().filter(value -> "ontology".equals(value.objectKey().getString("kind"))).toList();
            Assertions.assertEquals(2, actual.size());
            for (var version : expected) {
                Assertions.assertEquals(version.body(), actual.stream().filter(value -> version.version().equals(value.version())).findFirst().orElseThrow().body());
                Assertions.assertTrue(archive.files().containsKey(".locode/ontology/formal-ontology/info_" + version.version() + ".json"));
                Assertions.assertTrue(archive.files().containsKey(".locode/ontology/formal-ontology/dependency_" + version.version() + ".json"));
            }
        }
        JSONObject restored = JSON.parseObject(row(projected, "document", "released-root", "CURRENT").body().getString("docContent"));
        Assertions.assertFalse(restored.containsKey("description"));
        Assertions.assertEquals("semantic-model", restored.getString("ontologyId"));
        Assertions.assertTrue(ProjectArchiveIO.decodeDefinitions(projected).stream().noneMatch(value -> "ontology".equals(value.objectKey().getString("kind"))));
    }

    @Test
    void restorationReusesTheCurrentRootAndReplacesItsSeparateGroups() {
        ApplicationInfo app = application();
        ProjectArchivePackage released = fixture(app, true, true, true, true);
        ProjectArchivePackage protection = fixture(app, false, true, true, true);
        ProjectArchivePackage projected = projection(protection).project(app, released, protection);
        var root = row(projected, "document", "existing-root", "CURRENT");
        Assertions.assertEquals("Current model", root.body().getString("docName"));
        Assertions.assertEquals("Original summary", root.body().getString("docSummary"));
        JSONObject content = JSON.parseObject(root.body().getString("docContent"));
        Assertions.assertEquals("semantic-model", content.getString("ontologyId"));
        Assertions.assertEquals("", content.getString("x-ontology-group"));
        Assertions.assertFalse(content.containsKey("draftOnly"));
        Assertions.assertTrue(ProjectArchiveIO.decodeDefinitions(projected).stream().noneMatch(value -> value.sourceKey().containsValue("existing-group")));
        JSONArray nodes = ProjectArchiveIO.workspaceNodes(projected);
        Assertions.assertTrue(nodes.stream().map(value -> (JSONObject) value).anyMatch(value -> "node-root".equals(value.getString("id")) && "existing-root".equals(value.getString("remoteId"))));
        Assertions.assertFalse(nodes.stream().map(value -> (JSONObject) value).anyMatch(value -> "existing-group".equals(value.getString("remoteId"))));
    }

    @Test
    void reusedRootNodeIsRemovedFromReleaseExclusions() {
        ApplicationInfo app = application();
        ProjectArchivePackage released = fixture(app, true, true, true, true);
        JSONObject manifest = released.manifest();
        manifest.getJSONObject("coverage").getJSONArray("excluded").add(JSONObject.of("objectKey",
                ProjectArchiveSupport.objectKey("file-node", JSONObject.of("id", "node-root")), "reason", "NO_ACTIVE_DEFINITION"));
        released = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, released.files()));
        ProjectArchivePackage protection = fixture(app, false, true, true, true);
        ProjectArchivePackage projected = projection(protection).project(app, released, protection);
        Assertions.assertDoesNotThrow(() -> ProjectArchiveIO.validate(projected));
        Assertions.assertTrue(projected.manifest().getJSONObject("coverage").getJSONArray("excluded").stream()
                .noneMatch(value -> "node-root".equals(((JSONObject) value).getJSONObject("objectKey").getString("portableKey"))));
    }

    @Test
    void twoFormalOntologyIdentitiesInOneModuleCannotBeSilentlyMergedIntoOneDraft() {
        ApplicationInfo app = application();
        ProjectArchivePackage released = fixture(app, true, true, true, true);
        JSONObject manifest = released.manifest(); Map<String, byte[]> files = new LinkedHashMap<>(released.files());
        JSONObject original = manifest.getJSONArray("objects").stream().map(value -> (JSONObject) value)
                .filter(value -> "ontology".equals(value.getJSONObject("objectKey").getString("kind"))).findFirst().orElseThrow();
        JSONObject additional = JSON.parseObject(original.toJSONString());
        additional.put("sourceKey", JSONObject.of("ontologyId", "other-formal"));
        additional.put("objectKey", ProjectArchiveSupport.objectKey("ontology", JSONObject.of("ontologyId", "other-formal")));
        for (Object value : additional.getJSONArray("definitions").getJSONObject(0).getJSONArray("locations")) {
            JSONObject location = (JSONObject) value; String oldPath = location.getString("path"), path = oldPath.replace("formal-ontology", "other-formal");
            location.put("path", path);
            if ("BODY".equals(location.getString("role"))) {
                JSONObject body = JSON.parseObject(files.get(oldPath)); body.put("ontologyId", "other-formal");
                files.put(path, ProjectArchiveSupport.canonicalBytes(body));
            } else files.put(path, ProjectArchiveSupport.canonicalBytes(new JSONArray()));
            manifest.getJSONArray("files").add(JSONObject.of("path", path, "mediaType", "JSON", "bytes", 0, "sha256", "0".repeat(64)));
        }
        manifest.getJSONArray("objects").add(additional); manifest.getJSONObject("coverage").getJSONArray("included").add(additional.get("objectKey"));
        ProjectArchivePackage conflicting = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
        ProjectArchivePackage protection = fixture(app, false, true);
        Assertions.assertThrows(com.centit.support.common.ObjectException.class, () -> projection(protection).project(app, conflicting, protection));
    }

    @Test
    void generatedBaselineDesignCanEnterWorkspaceAndSubsequentSyncValidation() {
        ApplicationInfo app = application();
        ProjectArchivePackage release = fixture(app, true, true);
        JSONObject manifest = release.manifest();
        Map<String, byte[]> files = new LinkedHashMap<>(release.files());
        for (Object value : manifest.getJSONArray("objects")) {
            JSONObject object = (JSONObject) value;
            if (!"document".equals(object.getJSONObject("objectKey").getString("kind"))) continue;
            for (Object entry : object.getJSONArray("definitions")) {
                JSONObject definition = (JSONObject) entry;
                for (Object item : definition.getJSONArray("locations")) {
                    JSONObject location = (JSONObject) item;
                    if (!"BODY".equals(location.getString("role")) || location.get("pointer") != null) continue;
                    String path = location.getString("path");
                    JSONObject body = JSON.parseObject(files.get(path));
                    if (!"tableDesign".equals(body.getString("docType"))) continue;
                    body.getJSONObject("docContent").put("tables", new JSONArray());
                    files.put(path, ProjectArchiveSupport.canonicalBytes(body));
                }
            }
        }
        ProjectArchivePackage protection = fixture(app, false, true);
        ProjectArchivePackage projected = projection(protection).project(app,
            ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files)), protection);
        JSONObject generated = ProjectArchiveIO.decodeDefinitions(projected).stream()
            .filter(value -> "file-node".equals(value.objectKey().getString("kind")))
            .map(ProjectArchiveIO.DecodedDefinition::body)
            .filter(node -> node.getString("name").startsWith("Released baseline-")).findFirst().orElseThrow();
        Assertions.assertEquals("tableDesign", generated.getString("docType"));
        Assertions.assertFalse(generated.containsKey("fileType"));
        generated.put("createdAt", 1L); generated.put("updatedAt", 1L);
        generated.put("nodeRevision", "1"); generated.put("contentRevision", "1");
        JSONObject tree = JSONObject.of("nodes", JSONArray.of(generated), "tombstones", new JSONArray());
        Assertions.assertDoesNotThrow(() -> ReflectionTestUtils.invokeMethod(
            new WorkspaceSyncManagerImpl(), "validateManifest", tree));
    }

    @Test
    void releasedVersionContainingOnlyFlowZeroRetainsItsRealIdentity() {
        ApplicationInfo app = application(); ProjectArchivePackage released = fixture(app, true, true);
        JSONObject manifest = released.manifest(); Map<String, byte[]> files = new LinkedHashMap<>(released.files());
        for (Object value : manifest.getJSONArray("objects")) {
            JSONObject object = (JSONObject) value; if (!"flow".equals(object.getJSONObject("objectKey").getString("kind"))) continue;
            JSONObject definition = object.getJSONArray("definitions").getJSONObject(0); definition.put("state", "DRAFT"); definition.put("version", "0");
            String path = definition.getJSONArray("locations").getJSONObject(0).getString("path"); JSONObject body = JSON.parseObject(files.get(path));
            body.put("flowVersion", 0); body.put("flowState", "A");
            for (JSONObject holder : List.of(body, body.getJSONObject("flowJsonDesc"))) for (String field : List.of("nodeList", "transList"))
                for (Object child : holder.getJSONArray(field)) ((JSONObject) child).put("flowVersion", 0);
            files.put(path, ProjectArchiveSupport.canonicalBytes(body));
        }
        ProjectArchivePackage zeroRelease = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
        ProjectArchivePackage protection = fixture(app, false, true);
        ProjectArchivePackage projected = projection(protection).project(app, zeroRelease, protection);
        Assertions.assertEquals("0", row(projected, "flow", "flow-main", "DRAFT").version());
        Assertions.assertEquals("0", row(zeroRelease, "flow", "flow-main", "DRAFT").version());
    }

    @Test
    void releasedDefinitionsBecomeOriginalKeyDraftsAndNativeGraphKeysAreIsolated() {
        ApplicationInfo app = application(); ProjectArchivePackage released = fixture(app, true, true);
        Map<String, byte[]> original = ProjectArchiveIO.treeFiles(released);
        ProjectArchivePackage protection = fixture(app, false, true);
        ProjectArchivePackage projected = projection(protection).project(app, released, protection);
        Assertions.assertEquals("DRAFT", projected.manifest().getString("snapshotType"));
        var page = row(projected, "page", "page-main", "DRAFT");
        Assertions.assertEquals("page-main", page.body().getString("pageId")); Assertions.assertNull(page.body().get("publishTime"));
        Assertions.assertEquals("Formal page", page.body().getJSONObject("pageDefinition").getString("text"));
        var api = row(projected, "api", "api-main", "DRAFT");
        Assertions.assertEquals("N", api.body().getString("optStatus")); Assertions.assertFalse(api.body().containsKey("lastRunTime"));
        Assertions.assertEquals(7, api.body().getJSONObject("dataOptDescJson").getIntValue("flowVersion"));
        var flow = row(projected, "flow", "flow-main", "DRAFT"); JSONObject body = flow.body();
        Assertions.assertEquals("0", flow.version()); Assertions.assertEquals(0, body.getIntValue("flowVersion"));
        Assertions.assertEquals("A", body.getString("flowState")); Assertions.assertNull(body.get("firstNodeId"));
        JSONObject node = body.getJSONArray("nodeList").getJSONObject(0), trans = body.getJSONArray("transList").getJSONObject(0);
        Assertions.assertNotEquals("formal-node", node.getString("nodeId")); Assertions.assertNotEquals("formal-edge", trans.getString("transId"));
        Assertions.assertEquals(node.getString("nodeId"), trans.getString("startNodeId")); Assertions.assertEquals(node.getString("nodeId"), trans.getString("endNodeId"));
        Assertions.assertEquals("formal-node is ordinary text", node.getJSONObject("optParam").getString("expression"));
        Assertions.assertEquals(node, body.getJSONObject("flowJsonDesc").getJSONArray("nodeList").getJSONObject(0));
        Assertions.assertEquals(trans, body.getJSONObject("flowJsonDesc").getJSONArray("transList").getJSONObject(0));
        original.forEach((path, bytes) -> Assertions.assertArrayEquals(bytes, ProjectArchiveIO.treeFiles(released).get(path), path));
    }

    @Test
    void formalMetadataUsesActualExistingDraftIdentityAndDesignHasNoPhysicalClaims() {
        ApplicationInfo app = application(); ProjectArchivePackage protection = fixture(app, false, true);
        ProjectArchivePackage projected = projection(protection).project(app, fixture(app, true, true), protection);
        JSONObject body = row(projected, "table", "actual-draft", "DRAFT").body();
        Assertions.assertEquals("N", body.getString("publishStatus")); Assertions.assertEquals("DATABASE_TABLE", body.getString("tableName"));
        Assertions.assertEquals("actual-draft", body.getString("sourceId"));
        Assertions.assertFalse(body.getJSONObject("metadataJson").getJSONObject("orm").containsKey("tableId"));
        Assertions.assertFalse(body.getJSONObject("metadataJson").getJSONArray("columns").getJSONObject(0).containsKey("tableId"));
        JSONObject design = JSON.parseObject(row(projected, "document", "design-doc", "CURRENT").body().getString("docContent"));
        JSONObject member = design.getJSONArray("tables").getJSONObject(0);
        Assertions.assertEquals("local-canvas", member.getString("id"));
        Assertions.assertEquals(Set.of("draft"), member.getJSONObject("sources").keySet());
        Assertions.assertEquals(ProjectMetadataDraftProjection.designTable(body.toJavaObject(TableStruct.class)).getJSONObject("sources"), member.getJSONObject("sources"));
        Assertions.assertEquals("formal-table", row(projected, "table", "formal-table", "FORMAL_BASELINE").body().getString("tableId"));
    }

    @Test
    void noExistingDraftGeneratesSeparateDesignIdentityAndRevokedDatabaseCannotBeRestored() {
        ApplicationInfo app = application(); ProjectArchivePackage released = fixture(app, true, true);
        ProjectArchivePackage noDraft = fixture(app, false, false);
        ProjectArchivePackage projected = projection(noDraft).project(app, released, noDraft);
        var draft = ProjectArchiveIO.decodeDefinitions(projected).stream().filter(value -> "table".equals(value.objectKey().getString("kind")) && "DRAFT".equals(value.state())).findFirst().orElseThrow();
        Assertions.assertNotEquals("formal-table", draft.sourceKey().getString("tableId"));
        Assertions.assertThrows(com.centit.support.common.ObjectException.class,
                () -> projection(noDraft).project(app, released, fixture(app, false, false, false)));
        ApplicationInfo other = application(); other.setApplicationId("other");
        Assertions.assertThrows(com.centit.support.common.ObjectException.class, () -> projection(noDraft).project(other, released, noDraft));
    }

    @Test
    void actualSameNameDraftOutsideProtectionCannotBeSilentlyOverwrittenOrDuplicated() {
        ApplicationInfo app = application(); ProjectArchivePackage protection = fixture(app, false, false);
        ReleasedDraftProjection projection = projection(protection); TableStructDao dao = (TableStructDao) ReflectionTestUtils.getField(projection, "tableDrafts");
        TableStruct orphan = new TableStruct(); orphan.setTableId("unprotected-draft"); orphan.setServiceId("database"); orphan.setTableName("DATABASE_TABLE");
        Mockito.when(dao.getTableByName(Mockito.eq("database"), Mockito.anyString())).thenReturn(orphan);
        var failure = Assertions.assertThrows(com.centit.support.common.ObjectException.class,
                () -> projection.project(app, fixture(app, true, false), protection));
        Assertions.assertEquals("TABLE_EXCLUSIVE_SCOPE_UNPROVEN", ((JSONObject) failure.getObjectData()).getJSONArray("diagnostics").getJSONObject(0).getString("code"));
    }

    static ReleasedDraftProjection projection(ProjectArchivePackage protection) {
        TableStructDao dao = Mockito.mock(TableStructDao.class);
        Mockito.when(dao.getTableByName(Mockito.anyString(), Mockito.anyString())).thenAnswer(call ->
                ProjectArchiveIO.decodeDefinitions(protection).stream().filter(value -> "table".equals(value.objectKey().getString("kind")) && "DRAFT".equals(value.state()))
                        .map(ProjectArchiveIO.DecodedDefinition::body).filter(body -> Objects.equals(body.getString("serviceId"), call.getArgument(0))
                                && body.getString("tableName").equalsIgnoreCase(call.getArgument(1))).findFirst().map(body -> body.toJavaObject(TableStruct.class)).orElse(null));
        ReleasedDraftProjection projection = new ReleasedDraftProjection(); ReflectionTestUtils.setField(projection, "tableDrafts", dao); return projection;
    }

    static ApplicationInfo application() {
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("restore-app"); app.setTopUnit("tenant");
        app.setProjectIdentity("I".repeat(22)); app.setProjectRevision(7L); return app;
    }

    static ProjectArchivePackage fixture(ApplicationInfo app, boolean released, boolean withDraft) { return fixture(app, released, withDraft, true); }
    private static ProjectArchivePackage fixture(ApplicationInfo app, boolean released, boolean withDraft, boolean bound) {
        return fixture(app, released, withDraft, bound, false);
    }
    private static ProjectArchivePackage fixture(ApplicationInfo app, boolean released, boolean withDraft, boolean bound, boolean withOntology) {
        List<SnapshotDefinition> rows = new ArrayList<>(); JSONArray nodes = new JSONArray();
        rows.add(def("application", "applicationId", app.getApplicationId(), "CURRENT", null,
                JSONObject.of("applicationId", app.getApplicationId(), "topUnit", app.getTopUnit(), "appName", "Source")));
        rows.add(def("module", "moduleId", "module-main", "CURRENT", null,
                JSONObject.of("moduleId", "module-main", "applicationId", app.getApplicationId())));
        if (withOntology && !released) {
            for (String[] item : List.of(new String[]{"existing-root", "", "node-root"}, new String[]{"existing-group", "group-a", "node-group"})) {
                rows.add(def("document", "docId", item[0], "CURRENT", "0", owned(app, JSONObject.of("docId", item[0], "docType", "ontology",
                        "docName", "Current model", "docSummary", "Original summary", "docContent", JSONObject.of("x-ontology-group", item[1], "draftOnly", true).toJSONString()))));
                nodes.add(JSONObject.of("id", item[2], "type", "file", "name", item[0], "docType", "ontology", "remoteId", item[0], "parentId", null));
            }
        }
        if (withOntology && released) {
            JSONArray dependencies = JSONArray.of(JSONObject.of("ontologyId", "formal-ontology", "version", 3,
                    "fromType", "object", "fromId", "order", "toType", "table", "toId", "formal-table",
                    "dependencyKind", "source", "requiredVersion", null, "verificationState", "declared"));
            JSONObject definition = JSONObject.of("ontologyId", "formal-ontology", "version", 3, "sourceDraftId", "released-root",
                    "definitionJson", JSONObject.of("ontologyId", "semantic-model", "objects", new JSONArray()),
                    "dependencyEvidence", dependencies);
            rows.add(def("ontology", "ontologyId", "formal-ontology", "PUBLISHED", "3", owned(app, definition)));
        }
        String state = released ? "PUBLISHED" : "DRAFT", version = released ? "7" : "0";
        rows.add(def("page", "pageId", "page-main", state, version, owned(app, JSONObject.of("pageId", "page-main", "pageDefinition", JSONObject.of("text", "Formal page"), "publishTime", 1000L))));
        rows.add(def("api", "optApiId", "api-main", state, version, owned(app, JSONObject.of("optApiId", "api-main", "optStatus", "T", "publishTime", 1000L,
                "lastRunTime", 1000L, "nextRunTime", 2000L, "dataOptDescJson", JSONObject.of("flowCode", "flow-main", "flowVersion", 7)))));
        JSONObject node = JSONObject.of("nodeId", "formal-node", "flowCode", "flow-main", "flowVersion", released ? 7 : 0,
                "nodeCode", "business-node", "optParam", JSONObject.of("expression", "formal-node is ordinary text"));
        JSONObject trans = JSONObject.of("transId", "formal-edge", "flowCode", "flow-main", "flowVersion", released ? 7 : 0, "startNodeId", "formal-node", "endNodeId", "formal-node");
        rows.add(def("flow", "flowCode", "flow-main", state, version, owned(app, JSONObject.of("flowCode", "flow-main", "flowVersion", released ? 7 : 0,
                "flowState", "B", "flowPublishTime", 1000L, "firstNodeId", "formal-node", "nodeList", JSONArray.of(node), "transList", JSONArray.of(trans),
                "flowJsonDesc", JSONObject.of("nodeList", JSON.parseArray(JSONArray.of(node).toJSONString()), "transList", JSON.parseArray(JSONArray.of(trans).toJSONString()))))));
        JSONObject metadata = JSONObject.of("tableId", "formal-table", "serviceId", "database", "tableName", "database_table", "tableType", "T",
                "columns", JSONArray.of(JSONObject.of("tableId", "formal-table", "columnName", "id", "fieldType", "Integer", "columnLength", 10, "scale", 0,
                        "mandatory", true, "primaryKey", true, "propertyName", "recordId", "fieldLabelName", "Record", "referenceType", "1", "referenceData", "dictionary-code")));
        rows.add(def("table", "tableId", "formal-table", "FORMAL_BASELINE", null, metadata));
        if (bound) {
            rows.add(new SnapshotDefinition("resource-binding", JSONObject.of("applicationId", app.getApplicationId(), "resourceId", "database"), "CURRENT", null, null, "PROJECT",
                    JSONObject.of("applicationId", app.getApplicationId(), "topUnit", app.getTopUnit(), "resourceId", "database", "resourceType", "1", "associationType", "W")));
            rows.add(new SnapshotDefinition("service", JSONObject.of("serviceId", "database"), "CURRENT", null, null, "TENANT", JSONObject.of("serviceId", "database", "serviceType", "D")));
        }
        if (!released && withDraft) {
            TableStruct draft = ProjectMetadataDraftProjection.draft(metadata, "database", "actual-draft", "actual-draft");
            rows.add(def("table", "tableId", "actual-draft", "DRAFT", "0", ProjectImportNativeKeys.entity(draft)));
        }
        JSONObject design = JSONObject.of("type", "database-er-module-table-design", "format", "unified", "version", 2,
                "resources", JSONArray.of(JSONObject.of("resourceId", "database")), "tables", JSONArray.of(JSONObject.of("id", "local-canvas", "resourceId", "database", "tableName", "database_table",
                        "sources", JSONObject.of("metadata", JSONObject.of("id", "formal-table", "columns", new JSONArray())))),
                "graph", JSONObject.of("tables", JSONArray.of(JSONObject.of("id", "local-canvas", "x", 25, "y", 40))));
        rows.add(def("document", "docId", "design-doc", "CURRENT", null, JSONObject.of("docId", "design-doc", "applicationId", app.getApplicationId(), "docType", "tableDesign", "docContent", design.toJSONString())));
        for (String[] item : List.of(new String[]{"page", "page-main"}, new String[]{"api", "api-main"}, new String[]{"flow", "flow-main"}, new String[]{"tableDesign", "design-doc"}))
            nodes.add(JSONObject.of("id", "node-" + item[0], "type", "file", "name", "File-" + item[0], "docType", item[0], "remoteId", item[1], "parentId", null));
        String workspaceId = ApplicationDocument.buildSingletonDocId(app.getApplicationId(), "workspace");
        rows.add(def("document", "docId", workspaceId, "CURRENT", null, JSONObject.of("docId", workspaceId, "applicationId", app.getApplicationId(), "docType", "workspace",
                "docContent", JSONObject.of("fileTree", JSONObject.of("nodes", nodes, "tombstones", new JSONArray())).toJSONString())));
        return new ProjectSnapshotManagerImpl().assemble(new LoadedProject(app, JSONObject.of("nodes", nodes), rows, new JSONArray()),
                new ProjectSnapshotRequest(released ? ProjectSnapshotRequest.SnapshotType.RELEASE : ProjectSnapshotRequest.SnapshotType.DRAFT,
                        ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "developer");
    }
    private static SnapshotDefinition def(String kind, String field, String id, String state, String version, JSONObject body) {
        return new SnapshotDefinition(kind, JSONObject.of(field, id), state, version, null, "PROJECT", body);
    }
    private static JSONObject owned(ApplicationInfo app, JSONObject body) { body.put("applicationId", app.getApplicationId()); body.put("topUnit", app.getTopUnit()); body.put("moduleId", "module-main"); return body; }
    static ProjectArchiveIO.DecodedDefinition row(ProjectArchivePackage archive, String kind, String id, String state) {
        return ProjectArchiveIO.decodeDefinitions(archive).stream().filter(value -> kind.equals(value.objectKey().getString("kind")) && value.sourceKey().containsValue(id) && state.equals(value.state())).findFirst().orElseThrow();
    }
}
