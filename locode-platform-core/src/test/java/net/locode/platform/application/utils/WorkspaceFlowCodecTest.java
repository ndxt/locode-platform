package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;

class WorkspaceFlowCodecTest {
    private JSONObject fixture() throws Exception {
        try (InputStream input = getClass().getResourceAsStream("/workspace/workflow-codec.json")) {
            Assertions.assertNotNull(input);
            return JSON.parseObject(new String(input.readAllBytes(), StandardCharsets.UTF_8));
        }
    }

    private JSONObject entry(WorkspaceArchive.Artifact artifact) {
        return JSONObject.of("remoteId", artifact.remoteId(), "fileType", "flow", "name", artifact.name(), "metadata", artifact.metadata());
    }

    @Test
    void matchesEditorFixtureForEveryNodeKindAndParameterWrapper() throws Exception {
        JSONObject fixture = fixture();
        WorkspaceArchive.Artifact artifact = WorkspaceArtifactCodec.encode("flow", fixture.getJSONObject("source"));
        Assertions.assertEquals(fixture.getJSONObject("document"), JSON.parseObject(artifact.content()));
        JSONObject restored = WorkspaceArtifactCodec.decode(entry(artifact), artifact.content());
        JSONObject graph = restored.getJSONObject("flowJsonDesc");
        Assertions.assertEquals(fixture.getJSONObject("persisted").getJSONArray("nodeList"), graph.getJSONArray("nodeList"));
        Assertions.assertEquals(fixture.getJSONObject("persisted").getJSONArray("transList"), graph.getJSONArray("transList"));
        Assertions.assertEquals("business", restored.getString("moduleId"));
        Assertions.assertEquals("1d", restored.getString("timeLimit"));
        Assertions.assertFalse(restored.containsKey("archiveFlowGraph"));
    }

    @Test
    void compilesGroupEntriesAndExitsLikeEditor() throws Exception {
        JSONObject fixture = fixture();
        WorkspaceArchive.Artifact artifact = WorkspaceArtifactCodec.encode("flow", fixture.getJSONObject("source"));
        JSONObject restored = WorkspaceArtifactCodec.decode(entry(artifact), fixture.getJSONObject("grouped").toJSONString());
        Assertions.assertEquals(fixture.getJSONObject("groupedPersisted").getJSONArray("transList"),
            restored.getJSONObject("flowJsonDesc").getJSONArray("transList"));
    }

    @Test
    void preservesUnknownGraphNodeAndParameterMetadataWhileApplyingEdits() throws Exception {
        JSONObject source = fixture().getJSONObject("source");
        JSONObject graph = source.getJSONObject("flowJsonDesc");
        graph.put("futureGraph", JSONObject.of("a", 1));
        JSONObject script = graph.getJSONArray("nodeList").getJSONObject(2);
        script.put("futureNode", true);
        script.getJSONObject("iconPos").put("futurePosition", 5);
        script.getJSONObject("optParam").put("futureParam", "keep");
        WorkspaceArchive.Artifact artifact = WorkspaceArtifactCodec.encode("flow", source);
        JSONObject doc = JSON.parseObject(artifact.content());
        JSONObject edited = doc.getJSONArray("nodes").getJSONObject(2);
        edited.put("x", 999);
        edited.getJSONObject("properties").put("optParam", "return 2");
        JSONObject restored = WorkspaceArtifactCodec.decode(entry(artifact), doc.toJSONString()).getJSONObject("flowJsonDesc");
        JSONObject node = restored.getJSONArray("nodeList").getJSONObject(2);
        Assertions.assertTrue(node.getBooleanValue("futureNode"));
        Assertions.assertEquals(5, node.getJSONObject("iconPos").getIntValue("futurePosition"));
        Assertions.assertEquals(999, node.getJSONObject("iconPos").getIntValue("x"));
        Assertions.assertEquals("return 2", node.getJSONObject("optParam").getString("script"));
        Assertions.assertEquals("keep", node.getJSONObject("optParam").getString("futureParam"));
        Assertions.assertEquals(graph.get("futureGraph"), restored.get("futureGraph"));
    }

    @Test
    void rejectsDanglingEdgesDuplicateNodesAndInvalidBranchConditions() throws Exception {
        WorkspaceArchive.Artifact artifact = WorkspaceArtifactCodec.encode("flow", fixture().getJSONObject("source"));
        JSONObject doc = JSON.parseObject(artifact.content());
        doc.getJSONArray("edges").getJSONObject(0).put("endNodeId", "missing");
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArtifactCodec.decode(entry(artifact), doc.toJSONString()));
        JSONObject duplicate = JSON.parseObject(artifact.content());
        duplicate.getJSONArray("nodes").add(duplicate.getJSONArray("nodes").getJSONObject(0));
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArtifactCodec.decode(entry(artifact), duplicate.toJSONString()));
        JSONObject branching = JSON.parseObject(artifact.content());
        branching.getJSONArray("edges").add(JSONObject.of("id", "bad", "startNodeId", "n8", "endNodeId", "n1", "properties", new JSONObject()));
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArtifactCodec.decode(entry(artifact), branching.toJSONString()));
    }

    @Test
    void malformedScriptWrapperAndMissingGraphArraysAreRejected() throws Exception {
        JSONObject source = fixture().getJSONObject("source");
        WorkspaceArchive.Artifact artifact = WorkspaceArtifactCodec.encode("flow", source);
        JSONObject document = JSON.parseObject(artifact.content());
        document.remove("nodes");
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArtifactCodec.decode(entry(artifact), document.toJSONString()));
        source.getJSONObject("flowJsonDesc").getJSONArray("nodeList").getJSONObject(2).put("optParam", JSONObject.of("script", 17));
        Assertions.assertThrows(ObjectException.class, () -> WorkspaceArtifactCodec.encode("flow", source));
    }

    @Test
    void singleBranchExitBecomesElseAndEmptyDraftIsNotInvented() throws Exception {
        WorkspaceArchive.Artifact artifact = WorkspaceArtifactCodec.encode("flow", fixture().getJSONObject("source"));
        JSONObject doc = JSON.parseObject(artifact.content());
        doc.getJSONArray("edges").getJSONObject(0).put("properties", new JSONObject());
        JSONObject restored = WorkspaceArtifactCodec.decode(entry(artifact), doc.toJSONString());
        Assertions.assertEquals("else", restored.getJSONObject("flowJsonDesc").getJSONArray("transList").getJSONObject(0).getString("transCondition"));
        WorkspaceArchive.Artifact empty = WorkspaceArtifactCodec.encode("flow", JSONObject.of("flowCode", "empty", "flowName", "空流程", "flowJsonDesc", new JSONObject()));
        Assertions.assertEquals(new JSONArray(), JSON.parseObject(empty.content()).getJSONArray("nodes"));
    }
}
