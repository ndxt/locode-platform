package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;

class WorkspaceGatewayCodecTest {
    private JSONObject fixture() throws Exception {
        try (InputStream input = getClass().getResourceAsStream("/workspace/gateway-codec.json")) {
            Assertions.assertNotNull(input);
            return JSON.parseObject(new String(input.readAllBytes(), StandardCharsets.UTF_8));
        }
    }
    private JSONObject entry(WorkspaceArchive.Artifact artifact) {
        return JSONObject.of("remoteId", artifact.remoteId(), "fileType", "api", "name", artifact.name(), "metadata", artifact.metadata());
    }
    private JSONObject json(JSONObject object) { return JSON.parseObject(object.toJSONString()); }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void matchesFrontendRuntimeAndStoredDocumentFixtures(boolean stored) throws Exception {
        JSONObject fixture = fixture();
        WorkspaceArchive.Artifact artifact = WorkspaceArtifactCodec.encode("api", fixture.getJSONObject(stored ? "storedSource" : "source"));
        Assertions.assertEquals(fixture.getJSONObject(stored ? "storedDocument" : "document"), JSON.parseObject(artifact.content()));
        JSONObject restored = WorkspaceArtifactCodec.decode(entry(artifact), artifact.content());
        Assertions.assertEquals(fixture.getJSONObject(stored ? "storedPersisted" : "persisted"), json(restored.getJSONObject("dataOptDescJson")));
        Assertions.assertEquals(fixture.getJSONObject("extProps"), json(restored.getJSONObject("extProps")));
        Assertions.assertEquals("business", restored.getString("moduleId"));
        Assertions.assertEquals("P", restored.getString("taskType"));
        Assertions.assertTrue(restored.getBooleanValue("futureMetadata"));
        Assertions.assertEquals(1, restored.getJSONObject("schemaProps").getIntValue("futureSchema"));
        Assertions.assertFalse(restored.containsKey("archiveApiGraph"));
    }

    @Test
    void editedCanonicalGraphUpdatesRuntimeAndKeepsUnknownMetadata() throws Exception {
        JSONObject source = fixture().getJSONObject("storedSource");
        JSONObject graph = source.getJSONObject("dataOptDescJson");
        graph.put("futureGraph", "keep");
        graph.getJSONArray("nodes").getJSONObject(2).put("futureNode", 42);
        graph.getJSONArray("edges").getJSONObject(0).put("edgeType", "P");
        graph.getJSONArray("edges").getJSONObject(0).put("futureEdge", true);
        WorkspaceArchive.Artifact artifact = WorkspaceArtifactCodec.encode("api", source);
        JSONObject document = JSON.parseObject(artifact.content());
        document.getJSONArray("nodes").getJSONObject(2).getJSONObject("config").put("scriptText", "return 2");
        document.getJSONObject("meta").put("moduleId", "another-module");
        JSONObject restored = WorkspaceArtifactCodec.decode(entry(artifact), document.toJSONString());
        JSONObject result = restored.getJSONObject("dataOptDescJson");
        Assertions.assertEquals("return 2", result.getJSONArray("nodes").getJSONObject(2).getJSONObject("callParams").getString("scriptText"));
        Assertions.assertEquals(42, result.getJSONArray("nodes").getJSONObject(2).getIntValue("futureNode"));
        Assertions.assertEquals("P", result.getJSONArray("edges").getJSONObject(0).getString("edgeType"));
        Assertions.assertTrue(result.getJSONArray("edges").getJSONObject(0).getBooleanValue("futureEdge"));
        Assertions.assertEquals("keep", result.getString("futureGraph"));
        Assertions.assertEquals("another-module", restored.getString("moduleId"));
        Assertions.assertEquals("keep", restored.getJSONObject("schemaProps").getJSONObject("gatewayEditorDocument").getString("futureDocument"));
    }

    @Test
    void preservesAndEditsContractsWithoutReplacingThemWithDebugDefaults() throws Exception {
        JSONObject source = fixture().getJSONObject("source");
        JSONObject contract = JSON.parseObject("""
            {"params":[{"paramName":"lines","type":"array","items":{"type":"object"}}],
             "responses":[{"statusCode":"200","schema":{"type":"object"}}],
             "x-agent":{"execution":{"effect":"write"}},"futureExtension":true}
            """);
        source.put("extProps", contract);
        WorkspaceArchive.Artifact artifact = WorkspaceArtifactCodec.encode("api", source);
        JSONObject document = JSON.parseObject(artifact.content());
        Assertions.assertEquals(contract, document.getJSONObject("extProps"));
        document.put("params", JSONObject.of("lines", "debug-only"));
        document.getJSONObject("extProps").getJSONObject("x-agent").getJSONObject("execution").put("effect", "read");
        JSONObject restored = WorkspaceArtifactCodec.decode(entry(artifact), document.toJSONString());
        Assertions.assertEquals(contract.getJSONArray("params"), restored.getJSONObject("extProps").getJSONArray("params"));
        Assertions.assertEquals("read", restored.getJSONObject("extProps").getJSONObject("x-agent").getJSONObject("execution").getString("effect"));
        Assertions.assertTrue(restored.getJSONObject("extProps").getBooleanValue("futureExtension"));
        Assertions.assertEquals(document.getJSONObject("extProps"),
            JSON.parseObject(WorkspaceArtifactCodec.encode("api", restored).content()).getJSONObject("extProps"));
    }

    @Test
    void disabledElseAndDuplicateBranchConditionIdsAreRejected() throws Exception {
        WorkspaceArchive.Artifact artifact = WorkspaceArtifactCodec.encode("api", fixture().getJSONObject("source"));
        JSONObject document = JSON.parseObject(artifact.content());
        document.getJSONArray("nodes").getJSONObject(3).getJSONObject("config").put("elseBranch", false);
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArtifactCodec.decode(entry(artifact), document.toJSONString()));
        JSONObject duplicate = JSON.parseObject(artifact.content());
        var conditions = duplicate.getJSONArray("nodes").getJSONObject(3).getJSONObject("config").getJSONArray("conditions");
        conditions.add(conditions.getJSONObject(0));
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArtifactCodec.decode(entry(artifact), duplicate.toJSONString()));
    }

    @Test
    void invalidGraphReferencesAndIdentityAreRejected() throws Exception {
        WorkspaceArchive.Artifact artifact = WorkspaceArtifactCodec.encode("api", fixture().getJSONObject("source"));
        JSONObject document = JSON.parseObject(artifact.content()); document.put("id", "wrong");
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArtifactCodec.decode(entry(artifact), document.toJSONString()));
        JSONObject dangling = JSON.parseObject(artifact.content()); dangling.getJSONArray("edges").getJSONObject(0).put("target", "missing");
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArtifactCodec.decode(entry(artifact), dangling.toJSONString()));
        JSONObject badBranch = JSON.parseObject(artifact.content()); badBranch.getJSONArray("edges").getJSONObject(18).put("sourceHandle", "missing");
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArtifactCodec.decode(entry(artifact), badBranch.toJSONString()));
    }
}
