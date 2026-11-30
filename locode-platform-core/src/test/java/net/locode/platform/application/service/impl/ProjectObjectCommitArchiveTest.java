package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveLayout;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;

class ProjectObjectCommitArchiveTest {
    private ProjectArchivePackage source;

    @BeforeEach
    void setup() throws Exception {
        source = ProjectArchiveIO.readDirectory(Path.of(getClass().getClassLoader().getResource("project-version-v2/full-package").toURI()));
    }

    @ParameterizedTest
    @CsvSource({"page,page-main", "api,api-query", "flow,flow-main", "document,doc-plan"})
    void firstCommitContainsOnlyTheSelectedNativeBodyAndItsPathContext(String kind, String sourceId) {
        ProjectArchivePackage result = ProjectObjectCommitArchive.merge(null, source, kind, sourceId);
        ProjectArchiveIO.decodeDefinitions(result);
        Assertions.assertEquals("PARTIAL", result.manifest().getString("packageScope"));
        Assertions.assertFalse(result.files().containsKey(ProjectArchiveIO.WORKSPACE_PATH));
        Assertions.assertEquals(1, result.manifest().getJSONArray("objects").stream().map(value -> (JSONObject) value)
                .filter(value -> !java.util.Set.of("directory", "file-node").contains(value.getJSONObject("objectKey").getString("kind"))).count());
        Assertions.assertEquals(3, result.files().size());
        JSONObject object = object(result, kind, sourceId);
        Assertions.assertEquals(1, object.getJSONArray("definitions").size());
        String path = bodyPath(object);
        Assertions.assertFalse(path.startsWith("workspace/"));
        Assertions.assertArrayEquals(source.files().get(path), result.files().get(path));
        JSONArray nodes = JSON.parseArray(new String(result.files().get(".locode/workspace-nodes.json"), StandardCharsets.UTF_8));
        Assertions.assertEquals(1, nodes.stream().map(value -> (JSONObject) value).filter(value -> "file".equals(value.getString("type"))).count());
        Assertions.assertEquals(sourceId, nodes.stream().map(value -> (JSONObject) value).filter(value -> "file".equals(value.getString("type"))).findFirst().orElseThrow().getString("remoteId"));
    }

    @Test
    void aSecondFileCommitPreservesPreviouslyCommittedBodyAndIgnoresCurrentChangesToIt() {
        ProjectArchivePackage first = ProjectObjectCommitArchive.merge(null, source, "page", "page-main");
        String pagePath = bodyPath(object(first, "page", "page-main"));
        source = changeBody(source, pagePath, "remark", "another unsaved-to-Git page change");
        ProjectArchivePackage result = ProjectObjectCommitArchive.merge(first, source, "api", "api-query");
        Assertions.assertArrayEquals(first.files().get(pagePath), result.files().get(pagePath));
        Assertions.assertNotEquals(ProjectArchiveSupport.sha256(source.files().get(pagePath)), ProjectArchiveSupport.sha256(result.files().get(pagePath)));
        Assertions.assertNotNull(object(result, "api", "api-query"));
        Assertions.assertEquals("PARTIAL", result.manifest().getString("packageScope"));
        ProjectArchiveIO.decodeDefinitions(result);
    }

    @Test
    void changedDocumentLeavesAllOtherCommittedNativeBodiesByteIdentical() {
        String path = bodyPath(object(source, "document", "doc-plan"));
        ProjectArchivePackage current = changeBody(source, path, "docContent", "changed document text");
        String pagePath = bodyPath(object(source, "page", "page-main"));
        current = changeBody(current, pagePath, "remark", "a page change that must stay out of this commit");
        ProjectArchivePackage result = ProjectObjectCommitArchive.merge(source, current, "document", "doc-plan");
        for (Map.Entry<String, byte[]> entry : source.files().entrySet()) {
            if (java.util.Set.of(path, ProjectArchiveIO.WORKSPACE_PATH, ".locode/workspace-nodes.json").contains(entry.getKey())) continue;
            Assertions.assertArrayEquals(entry.getValue(), result.files().get(entry.getKey()), entry.getKey());
        }
        Assertions.assertArrayEquals(current.files().get(path), result.files().get(path));
        ProjectArchiveIO.decodeDefinitions(result);
    }

    @Test
    void singleDocumentCommitKeepsThePreviouslyCommittedStaticBlob() {
        String asset = ProjectArchiveLayout.STATIC_PREFIX + "logo.png";
        byte[] binary = {(byte) 0x89, 0x50, 0x4e, 0x47};
        Map<String, byte[]> previousFiles = new LinkedHashMap<>(source.files());
        previousFiles.put(asset, binary);
        JSONObject manifest = source.manifest();
        manifest.put("files", ProjectArchiveSupport.fileInventory(previousFiles));
        ProjectArchivePackage previous = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, previousFiles));
        String document = bodyPath(object(source, "document", "doc-plan"));
        ProjectArchivePackage current = changeBody(source, document, "docContent", "changed text");

        ProjectArchivePackage result = ProjectObjectCommitArchive.merge(previous, current, "document", "doc-plan");

        Assertions.assertArrayEquals(binary, result.files().get(asset));
        Assertions.assertArrayEquals(current.files().get(document), result.files().get(document));
        Assertions.assertDoesNotThrow(() -> ProjectArchiveIO.decodeDefinitions(result));
    }

    @Test
    void unchangedSelectedDocumentKeepsTheExistingFullArchiveAndCanReuseItsCommit() {
        Assertions.assertSame(source, ProjectObjectCommitArchive.merge(source, source, "document", "doc-plan"));
    }

    @Test
    void aFileCommitPreservesTheFullParentsRawApplicationConfiguration() {
        Map<String, byte[]> previousFiles = new LinkedHashMap<>(source.files());
        String applicationPath = ".locode/application.json";
        JSONObject application = JSON.parseObject(previousFiles.get(applicationPath));
        application.put("appSetUp", JSONObject.of("loginPage", "legacy-page", "i18n", true,
                "optAgent", JSONObject.of("custom", null, "enabled", true)));
        previousFiles.put(applicationPath, ProjectArchiveSupport.canonicalBytes(application));
        ProjectArchivePackage previous = ProjectArchiveIO.prepare(
                new ProjectArchivePackage(source.manifest(), previousFiles));
        String path = bodyPath(object(previous, "document", "doc-plan"));
        Map<String, byte[]> currentFiles = new LinkedHashMap<>(previous.files());
        JSONObject document = JSON.parseObject(currentFiles.get(path));
        document.put("docContent", "a single changed document");
        currentFiles.put(path, ProjectArchiveSupport.canonicalBytes(document));
        ProjectArchivePackage current = ProjectArchiveIO.prepare(
                new ProjectArchivePackage(previous.manifest(), currentFiles));

        ProjectArchivePackage result = ProjectObjectCommitArchive.merge(previous, current, "document", "doc-plan");

        Assertions.assertEquals("PARTIAL", result.manifest().getString("packageScope"));
        Assertions.assertArrayEquals(previous.files().get(applicationPath), result.files().get(applicationPath));
        Assertions.assertArrayEquals(previous.files().get("公共/查询.api.json"), result.files().get("公共/查询.api.json"));
        Assertions.assertArrayEquals(current.files().get(path), result.files().get(path));
        Assertions.assertDoesNotThrow(() -> ProjectArchiveIO.decodeDefinitions(result));
        Assertions.assertEquals(application.getJSONObject("appSetUp"), JSON.parseObject(result.files().get(applicationPath)).getJSONObject("appSetUp"));
    }

    @Test
    void movedDocumentChangesOnlyItsNativePathAndPreservesOtherFileBodies() {
        JSONObject manifest = source.manifest();
        JSONObject document = object(manifest, "document", "doc-plan");
        String oldPath = bodyPath(document), newPath = "公共/新计划.md.json";
        Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        files.put(newPath, files.remove(oldPath));
        document.getJSONArray("definitions").getJSONObject(0).getJSONArray("locations").getJSONObject(0).put("path", newPath);
        for (Object value : manifest.getJSONArray("files")) {
            JSONObject file = (JSONObject) value;
            if (oldPath.equals(file.getString("path"))) file.put("path", newPath);
        }
        JSONArray nodes = JSON.parseArray(new String(files.get(".locode/workspace-nodes.json"), StandardCharsets.UTF_8));
        for (Object value : nodes) {
            JSONObject node = (JSONObject) value;
            if ("doc-plan".equals(node.getString("remoteId"))) { node.put("parentId", "dir-public"); node.put("name", "新计划"); }
        }
        files.put(".locode/workspace-nodes.json", ProjectArchiveSupport.canonicalBytes(nodes));
        ProjectArchivePackage current = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
        ProjectArchivePackage result = ProjectObjectCommitArchive.merge(source, current, "document", "doc-plan");
        Assertions.assertFalse(result.files().containsKey(oldPath));
        Assertions.assertArrayEquals(source.files().get(oldPath), result.files().get(newPath));
        Assertions.assertArrayEquals(source.files().get("公共/查询.api.json"), result.files().get("公共/查询.api.json"));
        JSONArray recordedNodes = JSON.parseArray(new String(result.files().get(".locode/workspace-nodes.json"), StandardCharsets.UTF_8));
        Assertions.assertEquals("公共/新计划.md", net.locode.platform.application.utils.WorkspaceFilePaths.paths(recordedNodes).get("node-plan"));
        ProjectArchiveIO.decodeDefinitions(result);
    }

    @Test
    void directoryRevisionMetadataDoesNotPreventAChangedDocumentCommit() {
        String path = bodyPath(object(source, "document", "doc-plan"));
        ProjectArchivePackage changed = changeBody(source, path, "docContent", "changed text");
        Map<String, byte[]> files = new LinkedHashMap<>(changed.files());
        JSONArray nodes = JSON.parseArray(new String(files.get(".locode/workspace-nodes.json"), StandardCharsets.UTF_8));
        for (Object value : nodes) {
            JSONObject node = (JSONObject) value;
            if ("dir-doc".equals(node.getString("id"))) node.put("nodeRevision", "99");
        }
        files.put(".locode/workspace-nodes.json", ProjectArchiveSupport.canonicalBytes(nodes));
        ProjectArchivePackage current = ProjectArchiveIO.prepare(new ProjectArchivePackage(changed.manifest(), files));
        ProjectArchivePackage result = ProjectObjectCommitArchive.merge(source, current, "document", "doc-plan");
        Assertions.assertArrayEquals(current.files().get(path), result.files().get(path));
        ProjectArchiveIO.decodeDefinitions(result);
    }

    @ParameterizedTest
    @CsvSource({"sha256:document-native-id", "nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn"})
    void portableSourceIdentityHandlesReservedPrefixesAndLongNativeIds(String sourceId) {
        JSONObject manifest = source.manifest();
        JSONObject document = object(manifest, "document", "doc-plan");
        JSONObject oldKey = document.getJSONObject("objectKey");
        JSONObject sourceKey = JSONObject.of("docId", sourceId), key = ProjectArchiveSupport.objectKey("document", sourceKey);
        document.put("objectKey", key); document.put("sourceKey", sourceKey);
        for (Object value : manifest.getJSONObject("coverage").getJSONArray("included")) if (oldKey.equals(value)) ((JSONObject) value).putAll(key);
        for (Object value : manifest.getJSONArray("dependencies")) {
            JSONObject dependency = (JSONObject) value;
            for (String field : java.util.List.of("fromObjectKey", "toObjectKey")) if (oldKey.equals(dependency.get(field))) dependency.put(field, key);
        }
        Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        String path = bodyPath(document);
        JSONObject body = JSON.parseObject(files.get(path)); body.put("docId", sourceId);
        files.put(path, ProjectArchiveSupport.canonicalBytes(body));
        JSONArray nodes = JSON.parseArray(new String(files.get(".locode/workspace-nodes.json"), StandardCharsets.UTF_8));
        for (Object value : nodes) {
            JSONObject node = (JSONObject) value;
            if ("doc-plan".equals(node.getString("remoteId"))) node.put("remoteId", sourceId);
        }
        files.put(".locode/workspace-nodes.json", ProjectArchiveSupport.canonicalBytes(nodes));
        ProjectArchivePackage current = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
        ProjectArchivePackage result = ProjectObjectCommitArchive.merge(null, current, "document", sourceId);
        Assertions.assertEquals(key, object(result, "document", sourceId).getJSONObject("objectKey"));
        ProjectArchiveIO.decodeDefinitions(result);
    }

    @Test
    void draftAfterFormalOnlyCommitKeepsFormalBytesInASeparateNativeFile() {
        JSONObject manifest = source.manifest();
        JSONObject page = object(manifest, "page", "page-main");
        JSONObject draft = page.getJSONArray("definitions").stream().map(value -> (JSONObject) value)
                .filter(value -> "DRAFT".equals(value.getString("state"))).findFirst().orElseThrow();
        JSONObject published = page.getJSONArray("definitions").stream().map(value -> (JSONObject) value)
                .filter(value -> "PUBLISHED".equals(value.getString("state"))).findFirst().orElseThrow();
        String primaryPath = bodyPath(page), formalPath = published.getJSONArray("locations").getJSONObject(0).getString("path");
        Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        byte[] formalBytes = files.remove(formalPath); files.put(primaryPath, formalBytes);
        published.getJSONArray("locations").getJSONObject(0).put("path", primaryPath);
        page.put("definitions", JSONArray.of(published));
        manifest.getJSONArray("files").removeIf(value -> formalPath.equals(((JSONObject) value).getString("path")));
        ProjectArchivePackage formal = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
        ProjectArchivePackage result = ProjectObjectCommitArchive.merge(formal, source, "page", "page-main");
        JSONObject recorded = object(result, "page", "page-main");
        String recordedFormalPath = recorded.getJSONArray("definitions").stream().map(value -> (JSONObject) value)
                .filter(value -> "PUBLISHED".equals(value.getString("state"))).findFirst().orElseThrow()
                .getJSONArray("locations").getJSONObject(0).getString("path");
        Assertions.assertNotEquals(primaryPath, recordedFormalPath);
        Assertions.assertArrayEquals(formalBytes, result.files().get(recordedFormalPath));
        Assertions.assertArrayEquals(source.files().get(primaryPath), result.files().get(primaryPath));
        Assertions.assertEquals(draft.getString("state"), "DRAFT");
        ProjectArchiveIO.decodeDefinitions(result);
    }

    @Test
    void formalOnlyCurrentDefinitionRemovesTheFormerCommittedDraft() {
        JSONObject manifest = source.manifest();
        JSONObject page = object(manifest, "page", "page-main");
        String primaryPath = bodyPath(page);
        JSONObject published = page.getJSONArray("definitions").stream().map(value -> (JSONObject) value)
                .filter(value -> "PUBLISHED".equals(value.getString("state"))).findFirst().orElseThrow();
        String sidePath = published.getJSONArray("locations").getJSONObject(0).getString("path");
        Map<String, byte[]> files = new LinkedHashMap<>(source.files());
        byte[] formalBytes = files.remove(sidePath); files.put(primaryPath, formalBytes);
        published.getJSONArray("locations").getJSONObject(0).put("path", primaryPath);
        page.put("definitions", JSONArray.of(published));
        manifest.getJSONArray("files").removeIf(value -> sidePath.equals(((JSONObject) value).getString("path")));
        ProjectArchivePackage formal = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
        ProjectArchivePackage result = ProjectObjectCommitArchive.merge(source, formal, "page", "page-main");
        JSONObject recorded = object(result, "page", "page-main");
        Assertions.assertEquals(1, recorded.getJSONArray("definitions").size());
        Assertions.assertEquals("PUBLISHED", recorded.getJSONArray("definitions").getJSONObject(0).getString("state"));
        Assertions.assertArrayEquals(formalBytes, result.files().get(primaryPath));
        ProjectArchiveIO.decodeDefinitions(result);
    }

    @Test
    void workspaceSingletonAndUnknownObjectCannotBeCommittedAsAFile() {
        Assertions.assertThrows(ObjectException.class, () -> ProjectObjectCommitArchive.merge(null, source, "document", "missing-document"));
        JSONObject workspace = source.manifest().getJSONArray("objects").stream().map(value -> (JSONObject) value)
                .filter(value -> value.getJSONArray("definitions").stream().map(item -> (JSONObject) item)
                        .anyMatch(definition -> ProjectArchiveIO.WORKSPACE_PATH.equals(definition.getJSONArray("locations").getJSONObject(0).getString("path"))))
                .findFirst().orElseThrow();
        Assertions.assertThrows(ObjectException.class, () -> ProjectObjectCommitArchive.merge(null, source, "document", workspace.getJSONObject("sourceKey").getString("docId")));
    }

    private static ProjectArchivePackage changeBody(ProjectArchivePackage archive, String path, String field, String text) {
        Map<String, byte[]> files = new LinkedHashMap<>(archive.files());
        JSONObject body = JSON.parseObject(files.get(path)); body.put(field, text);
        files.put(path, ProjectArchiveSupport.canonicalBytes(body));
        return ProjectArchiveIO.prepare(new ProjectArchivePackage(archive.manifest(), files));
    }
    private static JSONObject object(ProjectArchivePackage archive, String kind, String sourceId) { return object(archive.manifest(), kind, sourceId); }
    private static JSONObject object(JSONObject manifest, String kind, String sourceId) {
        return manifest.getJSONArray("objects").stream().map(value -> (JSONObject) value)
                .filter(value -> kind.equals(value.getJSONObject("objectKey").getString("kind")) && value.getJSONObject("sourceKey").containsValue(sourceId)).findFirst().orElseThrow();
    }
    private static String bodyPath(JSONObject object) {
        JSONObject definition = object.getJSONArray("definitions").stream().map(value -> (JSONObject) value)
                .filter(value -> java.util.Set.of("DRAFT", "CURRENT").contains(value.getString("state"))).findFirst()
                .orElse(object.getJSONArray("definitions").getJSONObject(0));
        return definition.getJSONArray("locations").getJSONObject(0).getString("path");
    }
}
