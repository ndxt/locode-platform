package net.locode.platform.ontology.validation;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Map;

/** Executes projected expressions using the real DDE evaluator; does not claim a live workflow test. */
class OilOutboundSubmitProjectionTest {
    private JSONObject document() throws Exception {
        try (var stream = getClass().getResourceAsStream("/ontology/oil-outbound-submit-backend.json")) {
            return JSONObject.parseObject(new String(java.util.Objects.requireNonNull(stream).readAllBytes(), StandardCharsets.UTF_8));
        }
    }

    private OptNode node(String id) throws Exception {
        return new OptNode(document().getJSONArray("nodes").toJavaList(JSONObject.class).stream()
                .filter(item -> id.equals(item.getString("id"))).findFirst().orElseThrow());
    }

    private boolean gate(BizModel model, String id) throws Exception {
        String expression = document().getJSONArray("edges").toJavaList(JSONObject.class).stream()
                .filter(item -> id.equals(item.getString("sourceNodeId")))
                .map(item -> item.getString("expression")).filter(value -> !"else".equals(value))
                .findFirst().orElseThrow();
        return Boolean.TRUE.equals(new BizModelJSONTransform(model).attainExpressionValue(expression));
    }

    private BizModel model(String user, String applicant, String state) {
        BizModel model = new BizModel();
        model.putStackData("__session_user", JSONObject.of("userCode", user));
        model.putStackData("__request_body", JSONObject.of("requestId", "request-1", "applicantId", user,
                "reviewState", "draft", "userCode", "forged-user", "workTeam", JSONObject.of("oilReviewer", "forged-reviewer")));
        model.putDataSet("loadRequest", JSONObject.of("requestId", "request-1", "requestNo", "request-no-1",
                "applicantId", applicant, "reviewState", state));
        return model;
    }

    @Test
    void onlyPersistedDraftOwnerCanSubmitAndClientOverridesDoNotChangeEligibility() throws Exception {
        Assertions.assertTrue(gate(model("Urlk7ejo", "Urlk7ejo", "draft"), "ownerGate"));
        Assertions.assertFalse(gate(model("someone-else", "Urlk7ejo", "draft"), "ownerGate"));
        Assertions.assertFalse(gate(model("Uscubjwi", "Uscubjwi", "draft"), "ownerGate"));
        for (String state : new String[]{"pending", "approved", "rejected", "unknown"}) {
            Assertions.assertFalse(gate(model("Urlk7ejo", "Urlk7ejo", state), "ownerGate"), state);
        }
        Assertions.assertFalse(gate(model("", "", "draft"), "ownerGate"));
    }

    @Test
    void missingInputRecordOrCreatedInstanceCannotReachFollowingStep() throws Exception {
        BizModel model = model("Urlk7ejo", "Urlk7ejo", "draft");
        Assertions.assertTrue(gate(model, "inputGate"));
        model.putStackData("__request_body", new JSONObject());
        Assertions.assertFalse(gate(model, "inputGate"));
        model.putDataSet("loadRequest", new JSONObject());
        Assertions.assertFalse(gate(model, "existsGate"));
        model.putDataSet("createReview", new JSONObject());
        Assertions.assertFalse(gate(model, "createdGate"));
        model.putDataSet("createReview", JSONObject.of("flowInstId", "real-instance"));
        Assertions.assertTrue(gate(model, "createdGate"));
    }

    @Test
    void flowIdentityAndWorkTeamComeFromSessionAndReviewedBinding() throws Exception {
        BizModel model = model("Urlk7ejo", "Urlk7ejo", "draft");
        BizModelJSONTransform trans = new BizModelJSONTransform(model);
        OptNode create = node("createReview");
        Assertions.assertEquals("Urlk7ejo", OptNodeParamUtil.getStringParam(create, trans, "userCode", null));
        Assertions.assertEquals("request-1", OptNodeParamUtil.getStringParam(create, trans, "flowOptId", null));
        Assertions.assertEquals("Uscubjwi", OptNodeParamUtil.getMapParam(create, trans, "workTeam").get("oilReviewer"));
        Assertions.assertEquals(Map.of("requestId", "request-1", "applicantId", "Urlk7ejo"),
                OptNodeParamUtil.getMapParam(create, trans, "variables"));
        Assertions.assertEquals(Map.of("requestId", "request-1"),
                OptNodeParamUtil.getMapParam(node("loadRequest"), trans, "queryParams"));
        Assertions.assertFalse(create.getCallParams().containsKey("optParams"));
    }

    @Test
    void conditionalClaimUsesTrustedKeyAndIdentityAndRequiresExactlyOneRow() throws Exception {
        BizModel model = model("Urlk7ejo", "Urlk7ejo", "draft");
        Assertions.assertEquals(Map.of("requestId", "request-1", "applicantId", "Urlk7ejo", "reviewer", "Uscubjwi"),
                OptNodeParamUtil.getMapParam(node("claimRequest"), new BizModelJSONTransform(model), "runParams"));
        for (int count : new int[]{0, 1, 2}) {
            model.putDataSet("claimRequest", JSONObject.of("affectedRows", count));
            Assertions.assertEquals(count == 1, gate(model, "claimGate"));
        }
    }
}
