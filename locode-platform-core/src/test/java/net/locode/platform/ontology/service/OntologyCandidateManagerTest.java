package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.ontology.service.impl.OntologyCandidateManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

class OntologyCandidateManagerTest {
    @Test
    void candidateReviewIsVersionedAndContentChangesPreserveHistoryOutsideOntologyDocuments() {
        OntologyCandidateManagerImpl manager = new OntologyCandidateManagerImpl();
        ApplicationDocumentManager documents = Mockito.mock(ApplicationDocumentManager.class);
        OntologyAccess access = Mockito.mock(OntologyAccess.class);
        ReflectionTestUtils.setField(manager, "documents", documents);
        ReflectionTestUtils.setField(manager, "access", access);
        Mockito.when(access.currentUser()).thenReturn("reviewer");
        ApplicationDocument row = new ApplicationDocument();
        Assertions.assertTrue(OntologyCandidateManagerImpl.DOC_TYPE.length() <= 16);
        Mockito.when(documents.lockDocument("a", "m", "ontoCandidate", "review")).thenReturn(row);
        Mockito.doAnswer(call -> { row.setDocContent(call.getArgument(1)); return null; })
                .when(documents).updateLockedDocument(Mockito.eq(row), Mockito.anyString(), Mockito.eq("reviewer"), Mockito.any());
        JSONObject first = manager.save("a", "m", "review", 0, "actions",
                JSONObject.of("id", "approve"), JSONObject.of("requirement", "test-requirement"));
        Assertions.assertEquals("pending", first.getString("status"));
        Assertions.assertThrows(ObjectException.class, () -> manager.decide("a", "m", "review", 0,
                first.getString("contentHash"), "accepted", "checked"));
        JSONObject accepted = manager.decide("a", "m", "review", 1, first.getString("contentHash"), "accepted", "checked");
        Assertions.assertEquals("reviewer", accepted.getJSONArray("reviews").getJSONObject(0).getString("user"));
        JSONObject changed = manager.save("a", "m", "review", 2, "actions",
                JSONObject.of("id", "approve", "description", "changed"), JSONObject.of("requirement", "test-requirement"));
        Assertions.assertEquals("pending", changed.getString("status"));
        Assertions.assertEquals("accepted", changed.getJSONArray("history").getJSONObject(0).getString("status"));
        Assertions.assertThrows(ObjectException.class, () -> manager.decide("a", "m", "review", 3,
                first.getString("contentHash"), "accepted", "stale"));
        JSONObject deferred = manager.decide("a", "m", "review", 3, changed.getString("contentHash"), "deferred", "needs evidence");
        Assertions.assertEquals(4, deferred.getIntValue("revision"));
        Mockito.verify(documents, Mockito.never()).lockDocument(Mockito.anyString(), Mockito.anyString(), Mockito.eq("ontology"), Mockito.any());
        Mockito.clearInvocations(documents);
        Mockito.when(access.requireModule("a", "m", true)).thenThrow(OntologyAccess.denied());
        Assertions.assertThrows(ObjectException.class, () -> manager.get("a", "m", "review"));
        Assertions.assertThrows(ObjectException.class, () -> manager.save("a", "m", "review", 4, "actions", new JSONObject(), new JSONObject()));
        Assertions.assertThrows(ObjectException.class, () -> manager.decide("a", "m", "review", 4, "hash", "accepted", "checked"));
        Mockito.verifyNoInteractions(documents);
    }
}
