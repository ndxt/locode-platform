package net.locode.platform.application.service.impl;

import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.po.ApplicationDocument;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Assertions;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.HashMap;
import java.util.Map;

class ApplicationDocumentManagerImplTest {
    private ApplicationDocumentManagerImpl manager;
    private Map<String, ApplicationDocument> documents;

    @BeforeEach
    void setUp() {
        documents = new HashMap<>();
        ApplicationDocumentDao dao = Mockito.mock(ApplicationDocumentDao.class);
        Mockito.when(dao.getDocumentById(Mockito.anyString())).thenAnswer(call -> documents.get(call.getArgument(0)));
        Mockito.doAnswer(call -> {
            ApplicationDocument doc = call.getArgument(0);
            documents.put(doc.getDocId(), doc);
            return null;
        }).when(dao).saveDocument(Mockito.any());
        Mockito.doAnswer(call -> { documents.remove(call.getArgument(0)); return null; })
            .when(dao).deleteDocument(Mockito.anyString());
        manager = new ApplicationDocumentManagerImpl();
        ReflectionTestUtils.setField(manager, "applicationDocumentDao", dao);
    }

    @Test
    void ordinaryDocumentsHaveIndependentStableIdsAndCreatorMetadata() {
        ApplicationDocument first = manager.createDocument("app", null, "requirement", "same", "before", "creator");
        ApplicationDocument second = manager.createDocument("app", null, "requirement", "same", "other", "creator");
        Assertions.assertNotEquals(first.getDocId(), second.getDocId());
        Assertions.assertEquals(32, first.getDocId().length());
        Assertions.assertNull(first.getModuleId());
        ApplicationDocument patch = new ApplicationDocument();
        patch.setDocId(first.getDocId());
        patch.setApplicationId("app");
        patch.setDocType("requirement");
        patch.setDocName("renamed");
        patch.setDocContent("after");
        ApplicationDocument updated = manager.updateDocumentInfo(patch, "editor");
        Assertions.assertEquals(first.getDocId(), updated.getDocId());
        Assertions.assertEquals("renamed", updated.getDocName());
        Assertions.assertEquals("creator", updated.getCreator());
        Assertions.assertNotNull(updated.getCreateTime());
        Assertions.assertEquals("editor", updated.getLastUpdator());
    }

    @Test
    void recycleRestoreAndPermanentDeleteAreSeparateOperations() {
        ApplicationDocument doc = manager.createDocument("app", null, "requirement", "doc", "body", "creator");
        Assertions.assertThrows(RuntimeException.class, () -> manager.deleteDocumentPermanently(doc.getDocId()));
        manager.deleteDocument(doc.getDocId());
        Assertions.assertNull(manager.getDocumentContent(doc.getDocId()));
        Assertions.assertTrue(doc.isDeleted());
        manager.restoreDocument(doc.getDocId());
        Assertions.assertEquals("body", manager.getDocumentContent(doc.getDocId()));
        manager.deleteDocument(doc.getDocId());
        manager.deleteDocumentPermanently(doc.getDocId());
        Assertions.assertNull(manager.getDocumentById(doc.getDocId()));
    }

    @Test
    void singletonIdentityIgnoresModuleAndCannotBeRecycled() {
        ApplicationDocument doc = manager.createDocument("app", null, "workspace", null, "{}", "creator");
        Assertions.assertEquals(ApplicationDocument.buildSingletonDocId("app", "workspace"), doc.getDocId());
        Assertions.assertThrows(RuntimeException.class, () -> manager.createDocument("app", "module", "workspace", "name", "{}", "creator"));
        Assertions.assertThrows(RuntimeException.class, () -> manager.deleteDocument(doc.getDocId()));
    }
}
