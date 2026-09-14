package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;

class WorkspaceArtifactCodecTest {
    @TempDir
    Path directory;

    private JSONObject entry(WorkspaceArchive.Artifact artifact) {
        return JSONObject.of("remoteId", artifact.remoteId(), "fileType", artifact.fileType(), "name", artifact.name(),
            "docType", artifact.docType(), "metadata", artifact.metadata());
    }

    @ParameterizedTest
    @ValueSource(strings = {"page", "mobile"})
    void pageRoundTripPreservesUnknownMetadataAndSeparatesDataDefinition(String fileType) {
        JSONObject draft = JSONObject.of("pageId", "page", "pageName", "页面", "applicationId", "source",
            "pageDefinition", JSONObject.of("body", JSONObject.of("component", "Container"), "extension", "view"),
            "dataStructure", JSONObject.of("state", JSONObject.of("count", 1), "extension", "data", "futureField", 42),
            "futureMetadata", JSONObject.of("key", "value"));
        WorkspaceArchive.Artifact artifact = WorkspaceArtifactCodec.encode(fileType, draft);
        JSONObject schema = JSONObject.parseObject(artifact.content());
        Assertions.assertEquals(fileType, schema.getString("surface"));
        Assertions.assertEquals(1, schema.getJSONObject("state").getIntValue("count"));
        schema.put("name", "改名");
        schema.getJSONObject("state").put("count", 2);
        JSONObject restored = WorkspaceArtifactCodec.decode(entry(artifact), schema.toJSONString());
        Assertions.assertEquals("改名", restored.getString("pageName"));
        Assertions.assertEquals(2, restored.getJSONObject("dataStructure").getJSONObject("state").getIntValue("count"));
        Assertions.assertEquals("view", restored.getJSONObject("pageDefinition").getString("extension"));
        Assertions.assertEquals("data", restored.getJSONObject("dataStructure").getString("extension"));
        Assertions.assertEquals(42, restored.getJSONObject("dataStructure").getIntValue("futureField"));
        Assertions.assertEquals(draft.getJSONObject("futureMetadata"), restored.getJSONObject("futureMetadata"));
        Assertions.assertFalse(restored.containsKey("archiveStructureFields"));
        Assertions.assertEquals(1, draft.getJSONObject("dataStructure").getJSONObject("state").getIntValue("count"));
    }

    @Test
    void reactRoundTripPreservesModuleSourceEntryAndUnknownConfig() {
        JSONObject config = JSONObject.of("type", "react-page", "version", 2, "source", "export default () => null",
            "entry", "main.page.tsx", "modules", JSONObject.of("./parts/Button.tsx", "export const Button = 1"), "future", true);
        JSONObject draft = JSONObject.of("pageId", "react", "pageName", "React", "pageDefinition", JSONObject.of("config", config),
            "dataStructure", JSONObject.of("future", "data"));
        WorkspaceArchive.Artifact artifact = WorkspaceArtifactCodec.encode("react-page", draft);
        Assertions.assertFalse(artifact.metadata().getJSONObject("pageDefinition").getJSONObject("config").containsKey("source"));
        JSONObject restored = WorkspaceArtifactCodec.decode(entry(artifact), "export default () => <div />");
        JSONObject output = restored.getJSONObject("pageDefinition").getJSONObject("config");
        Assertions.assertEquals("export default () => <div />", output.getString("source"));
        Assertions.assertEquals(config.getJSONObject("modules"), output.getJSONObject("modules"));
        Assertions.assertEquals("main.page.tsx", output.getString("entry"));
        Assertions.assertTrue(output.getBooleanValue("future"));
        Assertions.assertEquals("data", restored.getJSONObject("dataStructure").getString("future"));
    }

    @Test
    void genericDocumentAndEmptyMarkdownSurviveArchiveRoundTrip() throws Exception {
        JSONObject document = JSONObject.of("docId", "doc", "docName", "本体", "docType", "ontology", "docContent", "{\"future\":[]}",
            "creator", "author", "applicationId", "source");
        JSONObject markdown = JSONObject.of("docId", "md", "docName", "需求", "docType", "requirement", "docContent", "");
        List<WorkspaceArchive.Artifact> artifacts = List.of(WorkspaceArtifactCodec.encode("document", document), WorkspaceArtifactCodec.encode("md", markdown));
        WorkspaceArchive.Prepared prepared = WorkspaceArchive.prepare("source", JSONObject.of("version", 1, "applicationId", "source", "nodes", JSONArray.of(
            JSONObject.of("id", "doc", "remoteId", "doc", "type", "file", "fileType", "document", "name", "本体", "docType", "ontology", "parentId", null),
            JSONObject.of("id", "md", "remoteId", "md", "type", "file", "fileType", "md", "name", "需求", "docType", "requirement", "parentId", null))), artifacts, Map.of(), false);
        WorkspaceArchive.write(directory, prepared);
        WorkspaceArchive.Prepared read = WorkspaceArchive.read(directory);
        for (Object value : read.index().getJSONArray("artifacts")) {
            JSONObject index = (JSONObject) value;
            JSONObject restored = WorkspaceArtifactCodec.decode(index, read.contents().get(index.getString("path")));
            Assertions.assertEquals("doc".equals(restored.getString("docId")) ? document : markdown, restored);
        }
    }

    @Test
    void reactModulesAreStoredAsOwnedSourceFilesAndReadBack() throws Exception {
        JSONObject draft = JSONObject.of("pageId", "page", "pageName", "React", "pageDefinition", JSONObject.of("config",
            JSONObject.of("type", "react-page", "source", "export default () => null", "modules", JSONObject.of("lib/helper.ts", "export const value = 1"))));
        WorkspaceArchive.Prepared prepared = WorkspaceArchive.prepare("app", JSONObject.of("version", 1, "applicationId", "app",
            "nodes", JSONArray.of(JSONObject.of("id", "page", "remoteId", "page", "type", "file", "fileType", "react-page", "name", "React", "parentId", null))),
            List.of(WorkspaceArtifactCodec.encode("react-page", draft)), Map.of(), false);
        WorkspaceArchive.write(directory, prepared);
        Assertions.assertEquals("export const value = 1", java.nio.file.Files.readString(directory.resolve("React.modules/lib/helper.ts")));
        WorkspaceArchive.Prepared read = WorkspaceArchive.read(directory);
        JSONObject entry = read.index().getJSONArray("artifacts").getJSONObject(0);
        JSONObject restored = WorkspaceArtifactCodec.decode(entry, read.contents().get(entry.getString("path")));
        Assertions.assertEquals(draft, restored);
    }

    @Test
    void mismatchedIdentityAndInvalidReactModulePathsAreRejected() {
        WorkspaceArchive.Artifact artifact = WorkspaceArtifactCodec.encode("page", JSONObject.of("pageId", "p", "pageName", "Page",
            "pageDefinition", JSONObject.of("body", new JSONObject())));
        JSONObject schema = JSONObject.parseObject(artifact.content()); schema.put("id", "another");
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArtifactCodec.decode(entry(artifact), schema.toJSONString()));
        JSONObject draft = JSONObject.of("pageId", "p", "pageName", "React", "pageDefinition", JSONObject.of("config",
            JSONObject.of("type", "react-page", "source", "", "modules", JSONObject.of("../outside.ts", "code"))));
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArtifactCodec.encode("react-page", draft));
    }
}
