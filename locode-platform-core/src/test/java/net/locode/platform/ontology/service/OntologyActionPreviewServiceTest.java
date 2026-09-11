package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.ontology.po.OntologyDefine;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Set;

class OntologyActionPreviewServiceTest {
    private JSONObject definition(String operation) {
        return JSONObject.of("objects", JSONArray.of(JSONObject.of("id", "request")),
                "actions", JSONArray.of(JSONObject.of("id", "approve", "target", "request",
                        "security", JSONObject.of("policy", "reviewer", "risk", "approval", "confirmation", "human-approval"))),
                "policies", JSONArray.of(JSONObject.of("id", "reviewer", "object", "request",
                        "roles", JSONArray.of("reviewer-role"), "operations", JSONArray.of(operation))));
    }

    @Test
    void discoverAndExecuteNeverImplyPreviewPermission() {
        for (String operation : List.of("discover", "read", "execute")) {
            Assertions.assertThrows(ObjectException.class, () -> OntologyActionPreviewService.requirePreviewAction(
                    definition(operation), "approve", Set.of("reviewer-role")));
        }
        Assertions.assertEquals("approve", OntologyActionPreviewService.requirePreviewAction(
                definition("preview"), "approve", Set.of("reviewer-role")).getString("id"));
        Assertions.assertThrows(ObjectException.class, () -> OntologyActionPreviewService.requirePreviewAction(
                definition("preview"), "approve", Set.of("applicant-role")));
    }

    @Test
    void unsupportedRowPoliciesMissingActionsAndInferredElementsFailClosed() {
        JSONObject definition = definition("preview");
        definition.getJSONArray("policies").getJSONObject(0).put("rowFilter", JSONObject.of("expression", "true"));
        Assertions.assertThrows(ObjectException.class, () -> OntologyActionPreviewService.requirePreviewAction(
                definition, "approve", Set.of("reviewer-role")));
        definition.getJSONArray("policies").getJSONObject(0).remove("rowFilter");
        Assertions.assertThrows(ObjectException.class, () -> OntologyActionPreviewService.requirePreviewAction(
                definition, "missing", Set.of("reviewer-role")));
        definition.put("provenance", JSONObject.of("actions", JSONObject.of("approve", JSONObject.of("status", "inferred"))));
        Assertions.assertThrows(ObjectException.class, () -> OntologyActionPreviewService.requirePreviewAction(
                definition, "approve", Set.of("reviewer-role")));
    }

    @Test
    void previewChecksPublishedVersionAndExplicitlyReportsUnimplementedRuntimeChecks() {
        OntologyActionPreviewService service = new OntologyActionPreviewService();
        OntologyManager manager = Mockito.mock(OntologyManager.class);
        OntologyAccess access = Mockito.mock(OntologyAccess.class);
        ReflectionTestUtils.setField(service, "manager", manager);
        ReflectionTestUtils.setField(service, "access", access);
        OntologyDefine published = new OntologyDefine();
        published.setVersion(2);
        published.setTopUnit("tenant");
        published.setDefinitionJson(definition("preview").toJSONString());
        Mockito.when(manager.getLatestPublished("ontology")).thenReturn(published);
        Mockito.when(access.currentUser()).thenReturn("user");
        Assertions.assertThrows(ObjectException.class, () -> service.preview("ontology", 1, "approve"));
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.getUserRolesByTopUnit("tenant", "user")).thenReturn(List.of("reviewer-role"));
            JSONObject result = service.preview("ontology", 2, "approve");
            Assertions.assertFalse(result.getBooleanValue("executable"));
            Assertions.assertFalse(result.getBooleanValue("sideEffects"));
            Assertions.assertEquals("not-evaluated", result.getJSONObject("checks").getString("preconditions"));
            Assertions.assertFalse(result.containsKey("effects"));
        }
        Mockito.verify(manager, Mockito.times(2)).getLatestPublished("ontology");
        Mockito.verifyNoMoreInteractions(manager);
        Mockito.when(access.requireModule(Mockito.anyString(), Mockito.anyString())).thenThrow(OntologyAccess.denied());
        Mockito.doThrow(OntologyAccess.denied()).when(access).requireDefinition(published);
        Assertions.assertThrows(ObjectException.class, () -> service.preview("ontology", 2, "approve"));
    }
}
