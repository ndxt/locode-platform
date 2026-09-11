package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.ontology.binding.OntologyDriftDetector;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.service.impl.OntologyManagerImpl;
import net.locode.platform.ontology.utils.OntologyPublication;
import net.locode.platform.ontology.validation.OntologyDiagnostic;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.List;

class OntologyPublicationPreviewTest {
    private JSONObject definition() {
        return JSONObject.parseObject("""
                {"ontologyId":"request","scope":{"topUnit":"t","applicationId":"a","moduleId":"m"},
                 "objects":[{"id":"request"}],"x-draft-revisions":{"":1,"detail":2}}
                """);
    }

    @Test
    void precheckTokenIsAcceptedOnlyForTheSameContentRevisionsAndUser() {
        JSONObject definition = definition();
        String before = definition.toJSONString();
        List<OntologyDiagnostic> warnings = List.of(new OntologyDiagnostic("warning", "W", "objects", "review", "test"));
        JSONObject preview = OntologyPublication.preview(definition, warnings, "u");
        Assertions.assertEquals("confirmation-required", preview.getString("status"));
        Assertions.assertTrue(preview.getBooleanValue("requiresWarningConfirmation"));
        Assertions.assertEquals(64, preview.getString("contentHash").length());
        Assertions.assertEquals(before, definition.toJSONString());
        String token = preview.getString("confirmationToken");
        Assertions.assertThrows(ObjectException.class, () -> OntologyPublication.enforce(
                definition, new ArrayList<>(warnings), token, "other"));
        JSONObject changed = JSONObject.parseObject(before);
        changed.getJSONObject("x-draft-revisions").put("detail", 3);
        Assertions.assertNotEquals(preview.getString("contentHash"),
                OntologyPublication.preview(changed, warnings, "u").getString("contentHash"));
        Assertions.assertThrows(ObjectException.class, () -> OntologyPublication.enforce(
                changed, new ArrayList<>(warnings), token, "u"));
        OntologyPublication.enforce(definition, new ArrayList<>(warnings), token, "u");
        Assertions.assertEquals("u", definition.getJSONObject("x-publish-review").getString("user"));
    }

    @Test
    void inferredElementsBlockPreviewWithoutMutatingCallerDiagnostics() {
        JSONObject definition = definition().fluentPut("provenance", JSONObject.parseObject(
                "{\"objects\":{\"request\":{\"status\":\"inferred\"}}}"));
        List<OntologyDiagnostic> diagnostics = new ArrayList<>();
        JSONObject result = OntologyPublication.preview(definition, diagnostics, "u");
        Assertions.assertEquals("blocked", result.getString("status"));
        Assertions.assertFalse(result.containsKey("confirmationToken"));
        Assertions.assertFalse(result.getBooleanValue("requiresWarningConfirmation"));
        Assertions.assertEquals(1, result.getJSONArray("diagnostics").size());
        Assertions.assertTrue(diagnostics.isEmpty());
        Assertions.assertFalse(definition.containsKey("x-publish-review"));
    }

    @Test
    void readyPrecheckDoesNotCreateApprovalAndHashIgnoresJsonKeyOrder() {
        JSONObject first = definition();
        JSONObject second = new JSONObject();
        List<String> keys = new ArrayList<>(first.keySet());
        java.util.Collections.reverse(keys);
        keys.forEach(key -> second.put(key, first.get(key)));
        JSONObject result = OntologyPublication.preview(first, List.of(), "u");
        Assertions.assertEquals("ready", result.getString("status"));
        Assertions.assertEquals(result.get("contentHash"), OntologyPublication.preview(second, List.of(), "u").get("contentHash"));
        Assertions.assertFalse(result.containsKey("confirmationToken"));
        Assertions.assertFalse(first.containsKey("x-publish-review"));
    }

    @Test
    void serviceRequiresDeveloperAccessAndReadsWithoutSavingOrLockingDraft() {
        OntologyManagerImpl manager = new OntologyManagerImpl();
        OntologyAccess access = Mockito.mock(OntologyAccess.class);
        OntologyDraftStore store = Mockito.mock(OntologyDraftStore.class);
        OntologyValidationService validation = Mockito.mock(OntologyValidationService.class);
        OntologyDriftDetector drift = Mockito.mock(OntologyDriftDetector.class);
        OntologyDefineDao dao = Mockito.mock(OntologyDefineDao.class);
        ReflectionTestUtils.setField(manager, "access", access);
        ReflectionTestUtils.setField(manager, "draftStore", store);
        ReflectionTestUtils.setField(manager, "ontologyValidationService", validation);
        ReflectionTestUtils.setField(manager, "driftDetector", drift);
        ReflectionTestUtils.setField(manager, "ontologyDefineDao", dao);
        ApplicationInfo app = new ApplicationInfo(); app.setTopUnit("t"); app.setApplicationId("a");
        Mockito.when(access.requireModule("a", "m", true)).thenReturn(app);
        Mockito.when(access.currentUser()).thenReturn("u");
        JSONObject draft = definition(); draft.remove("x-draft-revisions");
        JSONObject revisions = JSONObject.parseObject("{\"\":1,\"detail\":2}");
        Mockito.when(store.getRevisions("a", "m")).thenReturn(revisions);
        Mockito.when(store.getMergedDraft("a", "m")).thenReturn(draft);
        Mockito.when(validation.validate(Mockito.any())).thenReturn(List.of());
        Mockito.when(drift.detectSnapshot(Mockito.eq("a"), Mockito.eq("m"), Mockito.any())).thenReturn(List.of());
        JSONObject result = manager.previewPublication("a", "m");
        Assertions.assertEquals("ready", result.getString("status"));
        Assertions.assertEquals(revisions, result.getJSONObject("draftRevisions"));
        Assertions.assertFalse(draft.containsKey("x-draft-revisions"));
        Mockito.verify(store, Mockito.times(2)).getRevisions("a", "m");
        Mockito.verify(store).getMergedDraft("a", "m");
        Mockito.verifyNoMoreInteractions(store);

        Mockito.when(store.getRevisions("a", "m")).thenReturn(revisions, JSONObject.parseObject("{\"\":2}"));
        Assertions.assertThrows(ObjectException.class, () -> manager.previewPublication("a", "m"));
        Mockito.clearInvocations(store);
        Mockito.when(access.requireModule("a", "m", true)).thenThrow(OntologyAccess.denied());
        Assertions.assertThrows(ObjectException.class, () -> manager.previewPublication("a", "m"));
        Mockito.verifyNoInteractions(store);
    }
}
