package net.locode.platform.workflow.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.NodeInfo;
import net.locode.platform.workflow.service.impl.FlowDefineImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.function.Consumer;
import java.util.stream.Stream;

class FlowPublicationDigestTest {
    @ParameterizedTest
    @MethodSource("unfinishedDefinitions")
    void definitionProblemsRemainDigestibleWithoutMutatingOrHidingTheirContent(Consumer<FlowInfo> change) {
        FlowInfo flow = fixture(true);
        String completeDigest = FlowPublicationDigest.digest(flow);
        change.accept(flow);
        String original = JSON.toJSONString(flow.getFlowJsonDesc());
        String digest = Assertions.assertDoesNotThrow(() -> FlowPublicationDigest.digest(flow));
        Assertions.assertEquals(64, digest.length());
        Assertions.assertEquals(digest, FlowPublicationDigest.digest(flow));
        Assertions.assertNotEquals(completeDigest, digest);
        Assertions.assertEquals(original, JSON.toJSONString(flow.getFlowJsonDesc()));
    }

    static Stream<Consumer<FlowInfo>> unfinishedDefinitions() {
        return Stream.of(
                flow -> node(flow, 1).remove("nodeId"),
                flow -> node(flow, 1).put("nodeId", "node-start"),
                flow -> edge(flow, 0).put("endNodeId", "missing-node"),
                flow -> edge(flow, 0).put("endNodeId", "node:0"),
                flow -> flow.getFlowJsonDesc().getJSONArray("nodeList").add("unfinished-node"),
                flow -> flow.getFlowJsonDesc().getJSONArray("transList").add(null),
                flow -> flow.getFlowJsonDesc().put("nodeList", "unfinished-collection"),
                flow -> flow.setFlowJsonDesc(null));
    }

    @Test
    void publicationExistenceDoesNotRequireAnExecutableFirstNodeOrAnEnabledVersion() {
        FlowInfo flow = new FlowInfo();
        flow.setFlowVersion(1);
        flow.setFlowState(FlowInfo.FLOW_STATE_FORBIDDEN);
        flow.setFlowJsonDesc(JSONObject.of("nodeList", new JSONArray(), "transList", new JSONArray()));
        Assertions.assertTrue(FlowPublicationDigest.hasPublishedDefinition(flow));
        flow.setFlowVersion(0);
        Assertions.assertFalse(FlowPublicationDigest.hasPublishedDefinition(flow));
        flow.setFlowVersion(1);
        flow.setDeleted(true);
        Assertions.assertFalse(FlowPublicationDigest.hasPublishedDefinition(flow));
    }

    @Test
    void generatedEditorHandlesAndTheirEndpointPortsSurviveNativeIdRebinding() {
        FlowInfo published = fixture(false);
        FlowInfo reopened = fixture(true);
        String beforePublished = published.getFlowJsonDesc().toJSONString();
        String beforeReopened = reopened.getFlowJsonDesc().toJSONString();
        Assertions.assertEquals(FlowPublicationDigest.digest(published), FlowPublicationDigest.digest(reopened));
        Assertions.assertEquals(beforePublished, published.getFlowJsonDesc().toJSONString());
        Assertions.assertEquals(beforeReopened, reopened.getFlowJsonDesc().toJSONString());
    }

    @Test
    void normalizingReadOnlyReopenedEditorDoesNotCreateAnotherPublishedVersion() {
        FlowInfo draft = fixture(true);
        FlowInfo published = fixture(false);
        published.setFlowVersion(1);
        published.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        published.setFirstNodeId("node-approve");
        NodeInfo first = new NodeInfo();
        first.setNodeId("node-approve");
        published.getNodeList().add(first);
        FlowInfoDao dao = Mockito.mock(FlowInfoDao.class);
        Mockito.when(dao.getFlowDefineWithReferencesById("flow-example", 0)).thenReturn(draft);
        Mockito.when(dao.getLastVersion("flow-example")).thenReturn(1);
        Mockito.when(dao.getFlowDefineWithReferencesById("flow-example", 1)).thenReturn(published);
        FlowDefineImpl service = new FlowDefineImpl();
        ReflectionTestUtils.setField(service, "flowInfoDao", dao);
        Assertions.assertEquals(1, service.publishFlowDef("flow-example", FlowPublicationDigest.digest(draft)));
        Mockito.verify(dao).lockFlowDraft("flow-example");
        Mockito.verify(dao, Mockito.never()).saveNewObject(Mockito.any());
        Mockito.verify(dao, Mockito.never()).updateObject(Mockito.any());
    }

    @Test
    void changedReviewedApprovalStillFailsAfterTheNativeDraftLock() {
        FlowInfo draft = fixture(true);
        String reviewed = FlowPublicationDigest.digest(draft);
        node(draft, 1).getJSONObject("optParam").getJSONObject("approve").put("reject", "toStart");
        FlowInfoDao dao = Mockito.mock(FlowInfoDao.class);
        Mockito.when(dao.getFlowDefineWithReferencesById("flow-example", 0)).thenReturn(draft);
        FlowDefineImpl service = new FlowDefineImpl();
        ReflectionTestUtils.setField(service, "flowInfoDao", dao);
        ObjectException failure = Assertions.assertThrows(ObjectException.class,
                () -> service.publishFlowDef("flow-example", reviewed));
        Assertions.assertEquals(409, failure.getExceptionCode());
        Mockito.verify(dao).lockFlowDraft("flow-example");
        Mockito.verify(dao, Mockito.never()).saveNewObject(Mockito.any());
        Mockito.verify(dao, Mockito.never()).updateObject(Mockito.any());
    }

    @ParameterizedTest
    @MethodSource("semanticChanges")
    void actualWorkflowOrPresentationChangesRemainModified(Consumer<FlowInfo> change) {
        FlowInfo before = fixture(true);
        FlowInfo changed = fixture(true);
        change.accept(changed);
        Assertions.assertNotEquals(FlowPublicationDigest.digest(before), FlowPublicationDigest.digest(changed));
    }

    static Stream<Consumer<FlowInfo>> semanticChanges() {
        return Stream.of(
                flow -> node(flow, 1).put("nodeCode", "OTHER_ACTION"),
                flow -> node(flow, 1).put("nodeType", "D"),
                flow -> node(flow, 1).put("optCode", "different-page"),
                flow -> node(flow, 1).put("roleCode", "different-role"),
                flow -> node(flow, 1).put("roleType", "RO"),
                flow -> node(flow, 1).put("unitExp", "different-unit"),
                flow -> node(flow, 1).getJSONObject("optParam").getJSONObject("approve").put("reject", "toStart"),
                flow -> node(flow, 1).getJSONObject("optParam").getJSONObject("approve").put("param", "otherActors"),
                flow -> node(flow, 1).getJSONObject("optParam").getJSONObject("approve").put("mode", "S"),
                flow -> edge(flow, 0).put("endNodeId", "node-end"),
                flow -> edge(flow, 1).put("transCondition", "different-condition"),
                flow -> flow.setFlowDesc("changed instructions"),
                flow -> flow.setModuleId("other-module"),
                flow -> flow.getFlowJsonDesc().getJSONObject("attrs").put("reviewRequired", false),
                flow -> edge(flow, 0).getJSONObject("editorLayout").put("mode", "manual"),
                flow -> node(flow, 0).getJSONArray("ports").getJSONObject(0).put("offset", 0.75),
                flow -> node(flow, 0).getJSONArray("ports").getJSONObject(0).put("side", "left"),
                flow -> node(flow, 0).getJSONArray("ports").getJSONObject(0).put("custom", "changed"));
    }

    @ParameterizedTest
    @MethodSource("unrecognizedHandleChanges")
    void arbitraryOrUnboundHandlesAreNotExempted(Consumer<FlowInfo> change) {
        FlowInfo before = fixture(true);
        FlowInfo changed = fixture(true);
        change.accept(changed);
        Assertions.assertNotEquals(FlowPublicationDigest.digest(before), FlowPublicationDigest.digest(changed));
    }

    static Stream<Consumer<FlowInfo>> unrecognizedHandleChanges() {
        return Stream.of(
                flow -> edge(flow, 0).put("sourceHandle", "source:custom-port"),
                flow -> edge(flow, 0).put("targetHandle", "target:another-edge"),
                flow -> node(flow, 0).getJSONArray("ports").getJSONObject(0).put("id", "source:custom-port"),
                flow -> node(flow, 0).getJSONArray("ports").getJSONObject(0).put("kind", "target"),
                flow -> node(flow, 0).getJSONArray("ports").add(
                        JSON.parseObject(node(flow, 0).getJSONArray("ports").getJSONObject(0).toJSONString())),
                flow -> edge(flow, 1).put("editorTransId", "runtime-one"));
    }

    @ParameterizedTest
    @MethodSource("canonicalMarkerChanges")
    void authoredHandlesCannotImpersonateDigestGeneratedReferences(Consumer<FlowInfo> change) {
        FlowInfo before = fixture(true);
        FlowInfo changed = fixture(true);
        change.accept(changed);
        Assertions.assertNotEquals(FlowPublicationDigest.digest(before), FlowPublicationDigest.digest(changed));
    }

    static Stream<Consumer<FlowInfo>> canonicalMarkerChanges() {
        return Stream.of(
                flow -> replaceHandleAndPort(flow, "sourceHandle", 0, 0, "source:edge:0"),
                flow -> replaceHandleAndPort(flow, "targetHandle", 1, 0, "target:edge:0"),
                flow -> replaceHandleAndPort(flow, "sourceHandle", 0, 0,
                        JSONObject.of("kind", "generated", "edge", "edge:0", "side", "source")),
                flow -> replaceHandleAndPort(flow, "targetHandle", 1, 0,
                        JSONObject.of("kind", "generated", "edge", "edge:0", "side", "target")),
                flow -> replaceHandleAndPort(flow, "sourceHandle", 0, 0, null),
                flow -> edge(flow, 0).remove("editorLayout"));
    }

    private static void replaceHandleAndPort(FlowInfo flow, String key, int nodeIndex, int portIndex,
                                             Object value) {
        edge(flow, 0).put(key, value);
        node(flow, nodeIndex).getJSONArray("ports").getJSONObject(portIndex).put("id", value);
    }

    @Test
    void crossEdgeAliasCannotImpersonateCanonicalEditorIdentity() {
        FlowInfo before = fixture(true);
        edge(before, 0).remove("editorLayout");
        edge(before, 1).remove("editorLayout");
        edge(before, 1).put("transId", "edge:0");
        edge(before, 1).put("editorTransId", "edge:1");
        FlowInfo changed = fixture(true);
        changed.setFlowJsonDesc(JSON.parseObject(before.getFlowJsonDesc().toJSONString()));
        edge(changed, 0).put("editorTransId", "edge:0");
        Assertions.assertNotEquals(FlowPublicationDigest.digest(before), FlowPublicationDigest.digest(changed));
    }

    @Test
    void authoredEditorIdentityCannotImpersonateGeneratedIdentityMarker() {
        FlowInfo before = fixture(true);
        FlowInfo changed = fixture(true);
        edge(before, 0).remove("editorLayout");
        edge(changed, 0).remove("editorLayout");
        edge(changed, 0).put("editorTransId",
                JSONObject.of("kind", "generated", "edge", "edge:0", "side", "editor"));
        Assertions.assertNotEquals(FlowPublicationDigest.digest(before), FlowPublicationDigest.digest(changed));
    }

    @Test
    void editorIdentityCanonicalizationDoesNotDiscardAdditionalNativeFields() {
        FlowInfo published = fixture(false);
        FlowInfo reopened = fixture(true);
        edge(published, 0).put("unknownNativeSetting", "reviewed");
        edge(reopened, 0).put("unknownNativeSetting", "changed");
        Assertions.assertNotEquals(FlowPublicationDigest.digest(published), FlowPublicationDigest.digest(reopened));
    }

    private static JSONObject node(FlowInfo flow, int index) {
        return flow.getFlowJsonDesc().getJSONArray("nodeList").getJSONObject(index);
    }

    private static JSONObject edge(FlowInfo flow, int index) {
        return flow.getFlowJsonDesc().getJSONArray("transList").getJSONObject(index);
    }

    private static FlowInfo fixture(boolean rebound) {
        String firstAlias = rebound ? "runtime-one" : "editor-first";
        String secondAlias = rebound ? "runtime-two" : "editor-second";
        FlowInfo flow = new FlowInfo();
        flow.setFlowCode("flow-example");
        flow.setFlowVersion(0);
        flow.setFlowName("Approval");
        flow.setFlowDesc("Reviewed workflow");
        flow.setFlowClass("R");
        flow.setModuleId("module-example");
        flow.setApplicationId("application-example");
        flow.setTopUnit("tenant-example");
        flow.setExpireOpt("O");
        JSONObject start = JSONObject.of("nodeId", "node-start", "nodeType", "A", "nodeName", "Start",
                "ports", JSONArray.of(port("source:" + firstAlias, "source", "bottom")));
        JSONObject approve = JSONObject.of("nodeId", "node-approve", "nodeCode", "APPROVE", "nodeType", "C",
                "nodeName", "Review", "optCode", "review-page", "roleType", "NO",
                "optParam", JSONObject.of("mode", "form", "approve", JSONObject.of(
                        "mode", "L", "param", "frozenActors", "reject", "end")),
                "ports", JSONArray.of(port("target:" + firstAlias, "target", "top"),
                        port("source:" + secondAlias, "source", "bottom")));
        JSONObject end = JSONObject.of("nodeId", "node-end", "nodeType", "F", "nodeName", "End",
                "ports", JSONArray.of(port("target:" + secondAlias, "target", "top")));
        flow.setFlowJsonDesc(JSONObject.of("nodeList", JSONArray.of(start, approve, end),
                "transList", JSONArray.of(transition("runtime-one", firstAlias, "node-start", "node-approve"),
                        transition("runtime-two", secondAlias, "node-approve", "node-end")),
                "attrs", JSONObject.of("reviewRequired", true)));
        return flow;
    }

    private static JSONObject port(String id, String kind, String side) {
        return JSONObject.of("id", id, "kind", kind, "side", side, "offset", 0.5);
    }

    private static JSONObject transition(String nativeId, String editorId, String start, String end) {
        return JSONObject.of("transId", nativeId, "editorTransId", editorId, "startNodeId", start,
                "endNodeId", end, "sourceHandle", "source:" + editorId, "targetHandle", "target:" + editorId,
                "editorLayout", JSONObject.of("version", 1, "mode", "auto"));
    }
}
