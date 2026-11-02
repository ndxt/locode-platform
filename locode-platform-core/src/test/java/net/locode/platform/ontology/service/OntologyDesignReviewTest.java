package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.ontology.service.impl.OntologyManagerImpl;
import net.locode.platform.ontology.utils.OntologyDesignReview;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Map;

class OntologyDesignReviewTest {
    @Test
    void stagingRejectsUncheckedContentEvenWhenTheCallerFetchesNewRevisions() {
        OntologyManagerImpl manager = new OntologyManagerImpl();
        OntologyAccess access = Mockito.mock(OntologyAccess.class);
        OntologyDraftStore store = Mockito.mock(OntologyDraftStore.class);
        ReflectionTestUtils.setField(manager, "access", access);
        ReflectionTestUtils.setField(manager, "draftStore", store);
        Mockito.when(access.requireModule("a", "m", true)).thenReturn(new ApplicationInfo());
        Mockito.when(access.currentUser()).thenReturn("author");
        JSONObject current = definition();
        current.put("displayName", "Saved after the local check");
        ApplicationDocument root = new ApplicationDocument();
        root.setDocContent(current.toJSONString());
        Mockito.when(store.lockDraft("a", "m", null)).thenReturn(root);
        Mockito.when(store.getDraftDocuments("a", "m")).thenReturn(Map.of("", current));
        JSONObject newRevisions = JSONObject.of("", 2);
        Mockito.when(store.getRevisions("a", "m")).thenReturn(newRevisions);

        Assertions.assertThrows(ObjectException.class,
                () -> manager.stageDraft("a", "m", newRevisions, definition()));
        Assertions.assertThrows(ObjectException.class,
                () -> manager.stageDraft("a", "m", newRevisions, null));
        Mockito.verify(store, Mockito.never()).saveLockedDraft(Mockito.any(), Mockito.any(), Mockito.anyString());

        JSONObject checked = JSONObject.parseObject(current.toJSONString());
        checked.getJSONObject("version").put("state", "approved");
        checked.put(OntologyDesignReview.FIELD, JSONObject.of("status", "approved"));
        Assertions.assertEquals("staged", manager.stageDraft("a", "m", newRevisions, checked).getString("status"));
        Mockito.verify(store).saveLockedDraft(Mockito.eq(root), Mockito.any(), Mockito.eq("author"));
    }

    @Test
    void revisionComparisonSurvivesJsonStorageWithoutCoercingStringsOrIgnoringGroups() {
        Assertions.assertTrue(OntologyDesignReview.sameRevisions(JSONObject.of("", 1L), JSONObject.of("", 1)));
        Assertions.assertFalse(OntologyDesignReview.sameRevisions(JSONObject.of("", 1L), JSONObject.of("", "1")));
        Assertions.assertFalse(OntologyDesignReview.sameRevisions(JSONObject.of("", 1L), JSONObject.of("", 1, "g", 1)));
        Assertions.assertFalse(OntologyDesignReview.sameRevisions(JSONObject.of("", 1L), JSONObject.of("", 2)));
    }

    @Test
    void publicationDoesNotRequireReviewAndUsesNativeTenantIdentity() {
        OntologyManagerImpl manager = new OntologyManagerImpl();
        OntologyAccess access = Mockito.mock(OntologyAccess.class);
        OntologyDraftStore store = Mockito.mock(OntologyDraftStore.class);
        net.locode.platform.ontology.dao.OntologyDefineDao definitions =
                Mockito.mock(net.locode.platform.ontology.dao.OntologyDefineDao.class);
        ReflectionTestUtils.setField(manager, "access", access);
        ReflectionTestUtils.setField(manager, "draftStore", store);
        ReflectionTestUtils.setField(manager, "ontologyDefineDao", definitions);
        ReflectionTestUtils.setField(manager, "dependencyDao",
                Mockito.mock(net.locode.platform.ontology.dao.OntologyDependencyDao.class));
        ApplicationInfo app = new ApplicationInfo(); app.setTopUnit("tenant");
        Mockito.when(access.requireModule("a", "m", true)).thenReturn(app);
        Mockito.when(access.currentUser()).thenReturn("u");
        JSONObject model = definition();
        model.put("scope", JSONObject.of("topUnit", "untrusted", "applicationId", "other"));
        model.put(OntologyDesignReview.FIELD, JSONObject.of("status", "staged", "contentHash", "old"));
        JSONObject revisions = JSONObject.of("", 1);
        Mockito.when(store.getMergedDraft("a", "m")).thenReturn(model);
        Mockito.when(store.getDraftDocuments("a", "m")).thenAnswer(call -> Map.of("", model));
        Mockito.when(store.getRevisions("a", "m")).thenReturn(revisions);
        ApplicationDocument root = new ApplicationDocument();
        root.setDocContent(model.toJSONString());
        Mockito.when(store.lockDraft("a", "m", null)).thenReturn(root);
        Mockito.when(definitions.nextVersion(Mockito.anyString())).thenReturn(1);
        var published = manager.publishOntology("a", "m", "u");
        Assertions.assertEquals("tenant", published.getTopUnit());
        Assertions.assertEquals("a", published.getApplicationId());
        Assertions.assertEquals("m", published.getModuleId());
        JSONObject saved = JSONObject.parseObject(published.getDefinitionJson());
        Assertions.assertEquals(model.getJSONObject("scope"), saved.getJSONObject("scope"));
        Assertions.assertEquals("staged", saved.getJSONObject(OntologyDesignReview.FIELD).getString("status"));
        Mockito.verify(definitions).saveDefine(published);
        Mockito.clearInvocations(definitions, store);
        Assertions.assertThrows(ObjectException.class, () -> manager.publishOntology("a", "m", "forged"));
        Mockito.when(access.requireModule("a", "m", true)).thenThrow(OntologyAccess.denied());
        Assertions.assertThrows(ObjectException.class, () -> manager.publishOntology("a", "m", "u"));
        Mockito.verifyNoInteractions(definitions);
        Mockito.verifyNoInteractions(store);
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
        ReflectionTestUtils.setField(manager, "access", access);
        ReflectionTestUtils.setField(manager, "draftStore", store);
        Mockito.when(access.requireModule("a", "m", true)).thenReturn(new ApplicationInfo());
        Mockito.when(access.currentUser()).thenReturn("session-user");
        ApplicationDocument root = new ApplicationDocument();
        root.setDocContent(definition().toJSONString());
        Mockito.when(store.lockDraft("a", "m", null)).thenReturn(root);
        Mockito.when(store.getMergedDraft("a", "m")).thenAnswer(call -> JSONObject.parseObject(root.getDocContent()));
        Mockito.when(store.getDraftDocuments("a", "m"))
                .thenAnswer(call -> Map.of("", JSONObject.parseObject(root.getDocContent())));
        Mockito.when(store.getRevisions("a", "m")).thenReturn(JSONObject.of("", 1));
        Mockito.doAnswer(call -> { root.setDocContent(((JSONObject) call.getArgument(1)).toJSONString()); return null; })
                .when(store).saveLockedDraft(Mockito.eq(root), Mockito.any(), Mockito.eq("session-user"));
        JSONObject stage = manager.stageDraft("a", "m", JSONObject.of("", 1), store.getMergedDraft("a", "m"));
        JSONObject approval = manager.approveDraft("a", "m", stage.getString("reviewId"), stage.getString("contentHash"), "checked");
        Assertions.assertEquals("session-user", approval.getString("approvedBy"));
        Assertions.assertEquals("approved", JSONObject.parseObject(root.getDocContent()).getJSONObject("version").getString("state"));
        JSONObject context = manager.getGenerationContext("a", "m");
        Assertions.assertFalse(context.getBooleanValue("runnable"));
        Assertions.assertEquals(stage.getString("contentHash"), context.getString("contentHash"));
        context.getJSONObject("definition").put("ontologyId", "mutated-copy");
        Assertions.assertEquals("test", JSONObject.parseObject(root.getDocContent()).getString("ontologyId"));
        Assertions.assertEquals("inferred", context.getJSONObject("definition")
                .getJSONObject("provenance").getJSONObject("objects").getJSONObject("request").getString("status"));
        JSONObject changed = JSONObject.parseObject(root.getDocContent());
        changed.put("displayName", "edited after review");
        root.setDocContent(changed.toJSONString());
        Assertions.assertEquals("edited after review", manager.getGenerationContext("a", "m")
                .getJSONObject("definition").getString("displayName"));
        manager.saveDraft("a", "m", null, changed, 1, "session-user");
        JSONObject saved = JSONObject.parseObject(root.getDocContent());
        Assertions.assertEquals(JSONObject.parseObject(approval.toJSONString()), saved.getJSONObject(OntologyDesignReview.FIELD));
        Assertions.assertEquals("draft", saved.getJSONObject("version").getString("state"));
        Assertions.assertEquals("ontology-design-generation-context", manager.getGenerationContext("a", "m").getString("kind"));
        Mockito.clearInvocations(store);
        Mockito.when(access.requireModule("a", "m", true)).thenThrow(OntologyAccess.denied());
        Assertions.assertThrows(ObjectException.class, () -> manager.stageDraft("a", "m", JSONObject.of("", 1), definition()));
        Assertions.assertThrows(ObjectException.class, () -> manager.approveDraft("a", "m", "id", "hash", "checked"));
        Assertions.assertThrows(ObjectException.class, () -> manager.getGenerationContext("a", "m"));
        Mockito.verifyNoInteractions(store);
    }

    @Test
    void generationAcceptsIncompleteAuxiliaryJsonButRejectsAChangedRevision() {
        OntologyManagerImpl manager = new OntologyManagerImpl();
        OntologyAccess access = Mockito.mock(OntologyAccess.class);
        OntologyDraftStore store = Mockito.mock(OntologyDraftStore.class);
        ReflectionTestUtils.setField(manager, "access", access);
        ReflectionTestUtils.setField(manager, "draftStore", store);
        ApplicationInfo app = new ApplicationInfo();
        app.setTopUnit("tenant");
        Mockito.when(access.requireModule("a", "m", true)).thenReturn(app);
        JSONObject root = JSONObject.parseObject("{\"actions\":\"unfinished\",\"unknown\":null}");
        JSONObject group = JSONObject.parseObject("{\"history\":[{\"note\":\"keep\"}],\"custom\":null}");
        Mockito.when(store.getDraftDocuments("a", "m")).thenReturn(Map.of("", root, "group", group));
        JSONObject revisions = JSONObject.of("", 1, "group", 2);
        Mockito.when(store.getRevisions("a", "m")).thenReturn(revisions);
        JSONObject context = manager.getGenerationContext("a", "m");
        Assertions.assertEquals("ontology-design-generation-context", context.getString("kind"));
        Assertions.assertFalse(context.getBooleanValue("runnable"));
        Assertions.assertEquals(JSONObject.of("applicationId", "a", "moduleId", "m", "topUnit", "tenant"),
                context.getJSONObject("scope"));
        Assertions.assertEquals(root, context.getJSONObject("sourceDocuments").getJSONObject(""));
        Assertions.assertEquals(group, context.getJSONObject("sourceDocuments").getJSONObject("group"));
        Assertions.assertTrue(context.getJSONObject("sourceDocuments").getJSONObject("group").containsKey("custom"));
        context.getJSONObject("sourceDocuments").getJSONObject("group").put("custom", "changed-copy");
        Assertions.assertNull(group.get("custom"));
        Mockito.when(store.getRevisions("a", "m")).thenReturn(revisions, JSONObject.of("", 2, "group", 2));
        Assertions.assertThrows(ObjectException.class, () -> manager.getGenerationContext("a", "m"));
    }
}
