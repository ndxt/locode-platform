package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;


class WorkspaceArtifactCodecTest {
    private JSONObject entry(WorkspaceArtifact artifact) {
        return JSONObject.of("remoteId", artifact.remoteId(), "fileType", artifact.fileType(), "name", artifact.name(),
            "docType", artifact.docType(), "metadata", artifact.metadata());
    }

    @ParameterizedTest
    @ValueSource(strings = {"page", "mobile"})
    void pageRoundTripPreservesUnknownMetadataAndSeparatesDataDefinition(String fileType) {
        String definitionField = "mobile".equals(fileType) ? "appPageDefinition" : "pageDefinition";
        JSONObject draft = JSONObject.of("pageId", "page", "pageName", "页面", "applicationId", "source",
            definitionField, JSONObject.of("body", JSONObject.of("component", "Container"), "extension", "view"),
            "dataStructure", JSONObject.of("state", JSONObject.of("count", 1), "extension", "data", "futureField", 42),
            "futureMetadata", JSONObject.of("key", "value"));
        WorkspaceArtifact artifact = WorkspaceArtifactCodec.encode(fileType, draft);
        JSONObject schema = JSONObject.parseObject(artifact.content());
        Assertions.assertEquals(fileType, schema.getString("surface"));
        Assertions.assertEquals(1, schema.getJSONObject("state").getIntValue("count"));
        schema.put("name", "改名");
        schema.getJSONObject("state").put("count", 2);
        JSONObject restored = WorkspaceArtifactCodec.decode(entry(artifact), schema.toJSONString());
        Assertions.assertEquals("改名", restored.getString("pageName"));
        Assertions.assertEquals(2, restored.getJSONObject("dataStructure").getJSONObject("state").getIntValue("count"));
        Assertions.assertEquals("view", restored.getJSONObject(definitionField).getString("extension"));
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
        WorkspaceArtifact artifact = WorkspaceArtifactCodec.encode("react-page", draft);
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
    void pageTransportIdentityDoesNotMutateTheNativeViewDefinition() {
        JSONObject nativeView = JSONObject.of("id", "local-view-id", "name", "local-view-name", "surface", "native-extension", "body", new JSONObject());
        JSONObject entity = JSONObject.of("pageId", "page", "pageName", "Page", "pageDefinition", nativeView, "dataStructure", new JSONObject());
        WorkspaceArtifact artifact = WorkspaceArtifactCodec.encode("page", entity);
        Assertions.assertEquals(entity, WorkspaceArtifactCodec.decode(entry(artifact), artifact.content()));
    }

    @Test
    void mobileDefinitionPreservesTheDesktopDefinitionAndExplicitNullExtensions() {
        JSONObject mobile = JSONObject.of("body", new JSONObject(), "future", null);
        JSONObject desktop = JSONObject.of("body", JSONObject.of("component", "Desktop"));
        JSONObject entity = JSONObject.of("pageId", "p", "pageName", "Both", "pageDefinition", desktop,
                "appPageDefinition", mobile, "dataStructure", new JSONObject(), "futureMetadata", null);
        WorkspaceArtifact artifact = WorkspaceArtifactCodec.encode("mobile", entity);
        Assertions.assertEquals(entity, WorkspaceArtifactCodec.decode(entry(artifact), artifact.content()));
        Assertions.assertEquals(desktop, artifact.metadata().getJSONObject("pageDefinition"));
        Assertions.assertEquals("appPageDefinition", artifact.metadata().getString("archiveDefinitionField"));
    }

    @Test
    void mobileDefinitionStoredInTheCurrentDesktopFieldRetainsItsRealField() {
        JSONObject entity = JSONObject.of("pageId", "p", "pageName", "Mobile", "pageDefinition",
                JSONObject.of("surface", "mobile", "body", new JSONObject()), "dataStructure", new JSONObject());
        WorkspaceArtifact artifact = WorkspaceArtifactCodec.encode("mobile", entity);
        Assertions.assertEquals(entity, WorkspaceArtifactCodec.decode(entry(artifact), artifact.content()));
        Assertions.assertFalse(WorkspaceArtifactCodec.decode(entry(artifact), artifact.content()).containsKey("appPageDefinition"));
    }

    @Test
    void absentAndNullDataStructuresRemainDistinct() {
        JSONObject absent = JSONObject.of("pageId", "p", "pageName", "Page", "pageDefinition", JSONObject.of("body", new JSONObject(), "future", null));
        JSONObject explicitNull = JSONObject.parseObject(absent.toJSONString(com.alibaba.fastjson2.JSONWriter.Feature.WriteMapNullValue));
        explicitNull.put("dataStructure", null);
        for (JSONObject value : java.util.List.of(absent, explicitNull)) {
            WorkspaceArtifact artifact = WorkspaceArtifactCodec.encode("page", value);
            Assertions.assertEquals(value, WorkspaceArtifactCodec.decode(entry(artifact), artifact.content()));
        }
    }

    @Test
    void modelAndEmptyMarkdownSurviveArchiveRoundTrip() throws Exception {
        JSONObject document = JSONObject.of("docId", "doc", "docName", "本体", "docType", "ontology", "docContent", "{\"future\":[]}",
            "creator", "author", "applicationId", "source");
        JSONObject markdown = JSONObject.of("docId", "md", "docName", "需求", "docType", "requirement", "docContent", "");
        for (JSONObject value : java.util.List.of(document, markdown)) {
            WorkspaceArtifact artifact = WorkspaceArtifactCodec.encode(value == document ? "ontology" : "md", value);
            Assertions.assertEquals(value, WorkspaceArtifactCodec.decode(entry(artifact), artifact.content()));
        }
    }

    @Test
    void reactConversionRetainsModulesForTransportToSplit() {
        JSONObject draft = JSONObject.of("pageId", "page", "pageName", "React", "pageDefinition", JSONObject.of("config",
            JSONObject.of("type", "react-page", "source", "export default () => null", "modules", JSONObject.of("lib/helper.ts", "export const value = 1"))));
        WorkspaceArtifact artifact = WorkspaceArtifactCodec.encode("react-page", draft);
        Assertions.assertEquals(draft, WorkspaceArtifactCodec.decode(entry(artifact), artifact.content()));
    }

    @Test
    void mismatchedIdentityAndInvalidReactModulePathsAreRejected() {
        WorkspaceArtifact artifact = WorkspaceArtifactCodec.encode("page", JSONObject.of("pageId", "p", "pageName", "Page",
            "pageDefinition", JSONObject.of("body", new JSONObject())));
        JSONObject schema = JSONObject.parseObject(artifact.content()); schema.put("id", "another");
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArtifactCodec.decode(entry(artifact), schema.toJSONString()));
        JSONObject draft = JSONObject.of("pageId", "p", "pageName", "React", "pageDefinition", JSONObject.of("config",
            JSONObject.of("type", "react-page", "source", "", "modules", JSONObject.of("../outside.ts", "code"))));
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArtifactCodec.encode("react-page", draft));
    }
}
