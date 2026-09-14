package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

class WorkspaceArchiveTest {
    @TempDir
    Path directory;

    private JSONObject folder(String id, String name, String parent) {
        return JSONObject.of("id", id, "name", name, "type", "directory", "parentId", parent);
    }

    private JSONObject document(String id, String remoteId, String name, String parent) {
        return JSONObject.of("id", id, "remoteId", remoteId, "name", name, "type", "file", "fileType", "md",
            "docType", "requirement", "parentId", parent, "nodeRevision", "42", "contentRevision", "42");
    }

    private JSONObject manifest(JSONObject... nodes) {
        return JSONObject.of("version", 1, "applicationId", "app", "nodes", JSONArray.of((Object[]) nodes),
            "tombstones", new JSONArray(), "workspaceSync", JSONObject.of("clientId", "private", "revision", "42"));
    }

    private WorkspaceArchive.Artifact artifact(String id, String name, String content) {
        return new WorkspaceArchive.Artifact(id, "md", name, "requirement", JSONObject.of("creator", "author"), content);
    }

    @Test
    void roundTripPreservesEmptyMarkdownIdentityAndMetadataWithoutOnlineState() throws Exception {
        JSONObject node = document("node", "doc", "说明", "folder");
        node.put("moduleId", "irrelevant-category");
        node.put("path", "ignored/old/location.md");
        WorkspaceArchive.Prepared prepared = WorkspaceArchive.prepare("app", manifest(node, folder("folder", "设计", null)),
            List.of(artifact("doc", "说明", "")), Map.of(), false);
        WorkspaceArchive.write(directory, prepared);
        WorkspaceArchive.Prepared imported = WorkspaceArchive.read(directory);
        Assertions.assertEquals("", imported.contents().get("设计/说明.md"));
        Assertions.assertEquals("author", imported.index().getJSONArray("artifacts").getJSONObject(0)
            .getJSONObject("metadata").getString("creator"));
        Assertions.assertFalse(imported.workspace().toJSONString().contains("Revision"));
        Assertions.assertFalse(imported.workspace().containsKey("workspaceSync"));
        Assertions.assertFalse(imported.workspace().toJSONString().contains("moduleId"));
        Assertions.assertEquals("doc", imported.workspace().getJSONArray("nodes").getJSONObject(0).getString("remoteId"));
    }

    @Test
    void objectsWithoutWorkspaceNodesAreRejected() {
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArchive.prepare("app", manifest(),
            List.of(artifact("doc", "说明", "正文")), Map.of(), false));
    }

    @Test
    void publishedExclusionsAreExplicitAndRemoveDanglingReferences() {
        JSONObject manifest = manifest(document("node", "unpublished", "草稿", null));
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArchive.prepare("app", manifest, List.of(), Map.of(), true));
        WorkspaceArchive.Prepared prepared = WorkspaceArchive.prepare("app", manifest, List.of(), Map.of("unpublished", "尚未发布"), true);
        Assertions.assertTrue(prepared.workspace().getJSONArray("nodes").isEmpty());
        Assertions.assertEquals("尚未发布", prepared.index().getJSONArray("excluded").getJSONObject(0).getString("reason"));
    }

    @Test
    void invalidNamesReservedRootsAndCaseCollisionsFailBeforeWriting() {
        for (String name : List.of("..", "a/b", "a\\b", "CON", "nul.txt", "x.", "x ", "bad:name", "a\nb")) {
            Assertions.assertThrows(ObjectException.class, () -> WorkspaceFilePaths.paths(JSONArray.of(folder("dir", name, null))), name);
        }
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceFilePaths.paths(JSONArray.of(folder("dir", "Workspace.json", null))));
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceFilePaths.paths(JSONArray.of(
            document("a", "one", "File", null), document("b", "two", "file", null))));
    }

    @Test
    void parentCyclesAndFileParentsAreRejected() {
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceFilePaths.paths(JSONArray.of(folder("a", "A", "b"), folder("b", "B", "a"))));
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceFilePaths.paths(JSONArray.of(document("a", "doc", "A", null), folder("b", "B", "a"))));
    }

    @Test
    void checksumAndReferenceMismatchAreRejectedDuringPreflight() throws Exception {
        WorkspaceArchive.Prepared prepared = WorkspaceArchive.prepare("app", manifest(document("node", "doc", "说明", null)),
            List.of(artifact("doc", "说明", "正文")), Map.of(), false);
        WorkspaceArchive.write(directory, prepared);
        Files.writeString(directory.resolve("说明.md"), "tampered");
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArchive.read(directory));
        Files.writeString(directory.resolve("说明.md"), "正文");
        JSONObject index = JSON.parseObject(Files.readString(directory.resolve("artifact-index.json")));
        index.getJSONArray("artifacts").getJSONObject(0).put("remoteId", "another-document");
        Files.writeString(directory.resolve("artifact-index.json"), index.toJSONString());
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArchive.read(directory));
    }

    @Test
    void preflightRejectsEscapingPathsAndUnsupportedFormat() throws Exception {
        WorkspaceArchive.Prepared prepared = WorkspaceArchive.prepare("app", manifest(document("node", "doc", "说明", null)), List.of(artifact("doc", "说明", "x")), Map.of(), false);
        WorkspaceArchive.write(directory, prepared);
        JSONObject index = prepared.index();
        index.getJSONArray("artifacts").getJSONObject(0).put("path", "../outside.md");
        Files.writeString(directory.resolve("artifact-index.json"), index.toJSONString());
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArchive.read(directory));
        index.put("formatVersion", 999);
        Files.writeString(directory.resolve("artifact-index.json"), index.toJSONString());
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArchive.read(directory));
    }

    @Test
    void existingConfigurationIsNeverOverwritten() throws Exception {
        Files.writeString(directory.resolve("workspace.json"), "existing");
        WorkspaceArchive.Prepared prepared = WorkspaceArchive.prepare("app", manifest(document("node", "doc", "说明", null)), List.of(artifact("doc", "说明", "x")), Map.of(), false);
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArchive.write(directory, prepared));
        Assertions.assertEquals("existing", Files.readString(directory.resolve("workspace.json")));
        Assertions.assertFalse(Files.exists(directory.resolve("说明.md")));
    }

    @Test
    void recycledDocumentsAndRootSingletonsCannotBePackagedAsOrdinaryFiles() {
        WorkspaceArchive.Artifact deleted = new WorkspaceArchive.Artifact("doc", "md", "说明", "requirement", JSONObject.of("deleted", true), "text");
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArchive.prepare("app", manifest(), List.of(deleted), Map.of(), false));
        WorkspaceArchive.Artifact singleton = new WorkspaceArchive.Artifact("workspace", "document", "配置", "workspace", new JSONObject(), "{}");
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArchive.prepare("app", manifest(), List.of(singleton), Map.of(), false));
    }

    @Test
    void recycledMetadataIsRejectedOnReadEvenWithValidContentChecksum() throws Exception {
        WorkspaceArchive.Prepared prepared = WorkspaceArchive.prepare("app", manifest(document("node", "doc", "说明", null)), List.of(artifact("doc", "说明", "x")), Map.of(), false);
        WorkspaceArchive.write(directory, prepared);
        JSONObject index = prepared.index();
        for (Object flag : List.of(true, "T")) {
            index.getJSONArray("artifacts").getJSONObject(0).getJSONObject("metadata").put("deleted", flag);
            Files.writeString(directory.resolve("artifact-index.json"), index.toJSONString());
            Assertions.assertThrows(ObjectException.class, () -> WorkspaceArchive.read(directory));
        }
    }

    @Test
    void markdownPlanDocumentsRoundTripAndCannotMasqueradeAsRootDocuments() throws Exception {
        JSONObject node = JSONObject.of("id", "node", "remoteId", "plan-doc", "name", "计划", "type", "file",
            "fileType", "md", "docType", "plan", "nodeRevision", "42", "contentRevision", "42");
        WorkspaceArchive.Prepared prepared = WorkspaceArchive.prepare("app", manifest(node),
            List.of(new WorkspaceArchive.Artifact("plan-doc", "md", "计划", "plan", new JSONObject(), "# 计划")),
            Map.of(), false);
        WorkspaceArchive.write(directory, prepared);
        WorkspaceArchive.Prepared imported = WorkspaceArchive.read(directory);
        Assertions.assertEquals("# 计划", imported.contents().get("计划.md"));
        Assertions.assertEquals("plan", imported.workspace().getJSONArray("nodes").getJSONObject(0).getString("docType"));
        JSONObject rootLikeNode = JSONObject.of("id", "node2", "remoteId", "cfg", "name", "配置", "type", "file",
            "fileType", "document", "docType", "plan", "nodeRevision", "42", "contentRevision", "42");
        WorkspaceArchive.Artifact rootLike = new WorkspaceArchive.Artifact("cfg", "document", "配置", "plan", new JSONObject(), "{}");
        Assertions.assertThrows(ObjectException.class,
            () -> WorkspaceArchive.prepare("app", manifest(rootLikeNode), List.of(rootLike), Map.of(), false));
    }

    @Test
    void malformedJsonAndMissingFileTypesAreRejected() {
        WorkspaceArchive.Artifact invalid = new WorkspaceArchive.Artifact("api", "api", "接口", null, new JSONObject(), "{bad");
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArchive.prepare("app", manifest(), List.of(invalid), Map.of(), false));
        WorkspaceArchive.Artifact noType = new WorkspaceArchive.Artifact("api", null, "接口", null, new JSONObject(), "{}");
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArchive.prepare("app", manifest(), List.of(noType), Map.of(), false));
    }
}
