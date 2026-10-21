package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.ontology.service.impl.OntologyManagerImpl;
import net.locode.platform.ontology.utils.OntologyDesignReview;
import net.locode.platform.ontology.validation.OntologyDiagnostic;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;

class OntologyDesignReviewTest {
    @Test
    void revisionComparisonSurvivesJsonStorageWithoutCoercingStringsOrIgnoringGroups() {
        Assertions.assertTrue(OntologyDesignReview.sameRevisions(JSONObject.of("", 1L), JSONObject.of("", 1)));
        Assertions.assertFalse(OntologyDesignReview.sameRevisions(JSONObject.of("", 1L), JSONObject.of("", "1")));
        Assertions.assertFalse(OntologyDesignReview.sameRevisions(JSONObject.of("", 1L), JSONObject.of("", 1, "g", 1)));
        Assertions.assertFalse(OntologyDesignReview.sameRevisions(JSONObject.of("", 1L), JSONObject.of("", 2)));
    }

    @Test
    void publishRejectsMissingStagedOrStaleApprovalBeforeWritingPublishedData() {
        OntologyManagerImpl manager = new OntologyManagerImpl();
        OntologyAccess access = Mockito.mock(OntologyAccess.class);
        OntologyDraftStore store = Mockito.mock(OntologyDraftStore.class);
        net.locode.platform.ontology.dao.OntologyDefineDao definitions =
                Mockito.mock(net.locode.platform.ontology.dao.OntologyDefineDao.class);
        ReflectionTestUtils.setField(manager, "access", access);
        ReflectionTestUtils.setField(manager, "draftStore", store);
        ReflectionTestUtils.setField(manager, "ontologyDefineDao", definitions);
        ApplicationInfo app = new ApplicationInfo(); app.setTopUnit("tenant");
        Mockito.when(access.requireModule("a", "m", true)).thenReturn(app);
        Mockito.when(access.currentUser()).thenReturn("u");
        JSONObject model = definition();
        JSONObject revisions = JSONObject.of("", 1);
        Mockito.when(store.getMergedDraft("a", "m")).thenReturn(model);
        Mockito.when(store.getDraftDocuments("a", "m")).thenAnswer(call -> Map.of("", model));
        Mockito.when(store.getRevisions("a", "m")).thenReturn(revisions);
        Assertions.assertThrows(ObjectException.class, () -> manager.publishOntology("a", "m", "u"));
        JSONObject stage = OntologyDesignReview.stage(model, revisions, "u");
        model.put(OntologyDesignReview.FIELD, stage);
        Assertions.assertThrows(ObjectException.class, () -> manager.publishOntology("a", "m", "u"));
        model.put(OntologyDesignReview.FIELD, OntologyDesignReview.approve(model, revisions,
                stage.getString("reviewId"), stage.getString("contentHash"), "u", "checked"));
        model.put("displayName", "changed after review");
        Assertions.assertThrows(ObjectException.class, () -> manager.publishOntology("a", "m", "u"));
        model.remove("displayName");
        Mockito.when(store.getRevisions("a", "m")).thenReturn(JSONObject.of("", 1, "group", 1));
        Assertions.assertThrows(ObjectException.class, () -> manager.publishOntology("a", "m", "u"));
        Mockito.verifyNoInteractions(definitions);
    }

    private JSONObject definition() {
        return JSONObject.of("ontologyId", "test", "version", JSONObject.of("number", 1, "state", "draft"),
                "provenance", JSONObject.of("objects", JSONObject.of("request", JSONObject.of("status", "inferred"))));
    }

    @Test
    void approvalBindsContentAndRevisionsWithoutConfirmingInferredFacts() {
        JSONObject model = definition();
        JSONObject revisions = JSONObject.of("", 1, "group", 2);
        JSONObject staged = OntologyDesignReview.stage(model, revisions, "author");
        model.put(OntologyDesignReview.FIELD, staged);
        model.getJSONObject("version").put("state", "staged");
        JSONObject approved = OntologyDesignReview.approve(model, revisions, staged.getString("reviewId"),
                staged.getString("contentHash"), "reviewer", "模型结构和绑定已核对，候选仍待业务确认");
        Assertions.assertEquals("approved", approved.getString("status"));
        Assertions.assertEquals("reviewer", approved.getString("approvedBy"));
        Assertions.assertEquals("inferred", model.getJSONObject("provenance").getJSONObject("objects")
                .getJSONObject("request").getString("status"));
        model.put("displayName", "changed");
        Assertions.assertThrows(ObjectException.class, () -> OntologyDesignReview.approve(model, revisions,
                staged.getString("reviewId"), staged.getString("contentHash"), "reviewer", "checked"));
    }

    @Test
    void staleGroupRevisionAndPreviousReviewCannotBeApproved() {
        JSONObject model = definition();
        JSONObject revisions = JSONObject.of("", 1);
        JSONObject staged = OntologyDesignReview.stage(model, revisions, "author");
        model.put(OntologyDesignReview.FIELD, staged);
        Assertions.assertThrows(ObjectException.class, () -> OntologyDesignReview.approve(model,
                JSONObject.of("", 1, "newGroup", 1), staged.getString("reviewId"), staged.getString("contentHash"), "u", "checked"));
        model.put(OntologyDesignReview.FIELD, OntologyDesignReview.stage(model, revisions, "author"));
        Assertions.assertThrows(ObjectException.class, () -> OntologyDesignReview.approve(model, revisions,
                staged.getString("reviewId"), staged.getString("contentHash"), "u", "checked"));
    }

    @Test
    void managerPersistsStageAndApprovalAndChecksAuthorizationBeforeStorage() {
        OntologyManagerImpl manager = new OntologyManagerImpl();
        OntologyAccess access = Mockito.mock(OntologyAccess.class);
        OntologyDraftStore store = Mockito.mock(OntologyDraftStore.class);
        OntologyValidationService validator = Mockito.mock(OntologyValidationService.class);
        ReflectionTestUtils.setField(manager, "access", access);
        ReflectionTestUtils.setField(manager, "draftStore", store);
        ReflectionTestUtils.setField(manager, "ontologyValidationService", validator);
        Mockito.when(access.requireModule("a", "m", true)).thenReturn(new ApplicationInfo());
        Mockito.when(access.currentUser()).thenReturn("session-user");
        ApplicationDocument root = new ApplicationDocument();
        root.setDocContent(definition().toJSONString());
        Mockito.when(store.lockDraft("a", "m", null)).thenReturn(root);
        Mockito.when(store.getMergedDraft("a", "m")).thenAnswer(call -> JSONObject.parseObject(root.getDocContent()));
        Mockito.when(store.getDraftDocuments("a", "m"))
                .thenAnswer(call -> Map.of("", JSONObject.parseObject(root.getDocContent())));
        Mockito.when(store.getRevisions("a", "m")).thenReturn(JSONObject.of("", 1));
        Mockito.when(validator.validateDocuments(Mockito.anyMap())).thenReturn(List.of());
        Mockito.doAnswer(call -> { root.setDocContent(((JSONObject) call.getArgument(1)).toJSONString()); return null; })
                .when(store).saveLockedDraft(Mockito.eq(root), Mockito.any(), Mockito.eq("session-user"));
        JSONObject stage = manager.stageDraft("a", "m", JSONObject.of("", 1));
        JSONObject approval = manager.approveDraft("a", "m", stage.getString("reviewId"), stage.getString("contentHash"), "checked");
        Assertions.assertEquals("session-user", approval.getString("approvedBy"));
        Assertions.assertEquals("approved", JSONObject.parseObject(root.getDocContent()).getJSONObject("version").getString("state"));
        JSONObject context = manager.getGenerationContext("a", "m");
        Assertions.assertFalse(context.getBooleanValue("runnable"));
        Assertions.assertEquals(stage.getString("contentHash"), context.getString("contentHash"));
        context.getJSONObject("definition").put("ontologyId", "mutated-copy");
        Assertions.assertEquals("test", JSONObject.parseObject(root.getDocContent()).getString("ontologyId"));
        List<OntologyDiagnostic> unrelatedImplementation = List.of(new OntologyDiagnostic(
                "warning", "ONT-IMPL-401", "actions.unrelated.implementation",
                "Implementation parameters changed", "test"));
        Mockito.when(validator.validateDocuments(Mockito.anyMap())).thenReturn(unrelatedImplementation);
        JSONObject warningContext = manager.getGenerationContext("a", "m");
        Assertions.assertFalse(warningContext.getBooleanValue("runnable"));
        Assertions.assertEquals(stage.getString("contentHash"), warningContext.getString("contentHash"));
        Assertions.assertEquals("inferred", warningContext.getJSONObject("definition")
                .getJSONObject("provenance").getJSONObject("objects").getJSONObject("request").getString("status"));
        // A source can disappear without changing the approved model or its revisions.
        List<OntologyDiagnostic> brokenSources = List.of(new OntologyDiagnostic(
                "error", "ONT-SEC-502", "$.objects[0].key.source.tableId",
                "来源不在授权范围内", "OntologySourceScope"));
        Mockito.when(validator.validateDocuments(Mockito.anyMap())).thenReturn(brokenSources);
        Mockito.when(validator.hasBlockingError(brokenSources)).thenReturn(true);
        Assertions.assertThrows(ObjectException.class, () -> manager.getGenerationContext("a", "m"));
        Assertions.assertEquals("approved", JSONObject.parseObject(root.getDocContent())
                .getJSONObject("version").getString("state"));
        Mockito.when(validator.validateDocuments(Mockito.anyMap())).thenReturn(List.of());
        Assertions.assertFalse(manager.getGenerationContext("a", "m").getBooleanValue("runnable"));
        JSONObject changed = JSONObject.parseObject(root.getDocContent());
        changed.put("displayName", "edited after review");
        root.setDocContent(changed.toJSONString());
        Assertions.assertThrows(ObjectException.class, () -> manager.getGenerationContext("a", "m"));
        manager.saveDraft("a", "m", null, changed, 1, "session-user");
        JSONObject saved = JSONObject.parseObject(root.getDocContent());
        Assertions.assertFalse(saved.containsKey(OntologyDesignReview.FIELD));
        Assertions.assertEquals("draft", saved.getJSONObject("version").getString("state"));
        Assertions.assertThrows(ObjectException.class, () -> manager.getGenerationContext("a", "m"));
        Mockito.clearInvocations(store);
        Mockito.when(access.requireModule("a", "m", true)).thenThrow(OntologyAccess.denied());
        Assertions.assertThrows(ObjectException.class, () -> manager.stageDraft("a", "m", JSONObject.of("", 1)));
        Assertions.assertThrows(ObjectException.class, () -> manager.approveDraft("a", "m", "id", "hash", "checked"));
        Assertions.assertThrows(ObjectException.class, () -> manager.getGenerationContext("a", "m"));
        Mockito.verifyNoInteractions(store);
    }
}
