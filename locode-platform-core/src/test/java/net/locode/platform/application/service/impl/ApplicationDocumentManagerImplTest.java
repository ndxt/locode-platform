package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.po.ApplicationDocument;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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
        Mockito.when(dao.getDocumentForUpdate(Mockito.anyString())).thenAnswer(call -> documents.get(call.getArgument(0)));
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

    private ApplicationDocument create(String name, String content) {
        ApplicationDocument document = new ApplicationDocument();
        document.setDocId(java.util.UUID.randomUUID().toString().replace("-", ""));
        document.setApplicationId("app");
        document.setDocType("requirement");
        document.setDocName(name);
        document.setDocContent(content);
        return manager.saveWorkspaceDocument(document, "creator");
    }

    @Test
    void ordinaryDocumentsHaveIndependentStableIdsAndCreatorMetadata() {
        ApplicationDocument first = create("same", "before");
        ApplicationDocument second = create("same", "other");
        Assertions.assertNotEquals(first.getDocId(), second.getDocId());
        Assertions.assertEquals(32, first.getDocId().length());
        Assertions.assertNull(first.getModuleId());
        ApplicationDocument patch = new ApplicationDocument();
        patch.setDocId(first.getDocId());
        patch.setApplicationId("app");
        patch.setDocType("requirement");
        patch.setDocName("renamed");
        patch.setDocContent("after");
        ApplicationDocument updated = manager.saveWorkspaceDocument(patch, "editor");
        Assertions.assertEquals(first.getDocId(), updated.getDocId());
        Assertions.assertEquals("renamed", updated.getDocName());
        Assertions.assertEquals("creator", updated.getCreator());
        Assertions.assertNotNull(updated.getCreateTime());
        Assertions.assertEquals("editor", updated.getLastUpdator());
    }

    @Test
    void recycleRestoreAndPermanentDeleteAreSeparateOperations() {
        ApplicationDocument doc = create("doc", "body");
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
        ApplicationDocument doc = manager.saveSingletonDocument("app", "workspace", "{}", "creator");
        Assertions.assertEquals(ApplicationDocument.buildSingletonDocId("app", "workspace"), doc.getDocId());
        Assertions.assertThrows(RuntimeException.class, () -> manager.saveSingletonDocument("app", "requirement", "{}", "creator"));
        Assertions.assertThrows(RuntimeException.class, () -> manager.deleteDocument(doc.getDocId()));
    }
    @Test
    void workspaceWritesKeepProvidedIdentityAndRejectCrossApplicationOrRecycledOverwrite() {
        ApplicationDocument input = new ApplicationDocument();
        input.setDocId("0123456789abcdef0123456789abcdef");
        input.setApplicationId("app");
        input.setDocType("requirement");
        input.setDocName("design.md");
        input.setDocContent("original");
        ApplicationDocument saved = manager.saveWorkspaceDocument(input, "author");
        Assertions.assertEquals(input.getDocId(), saved.getDocId());
        input.setApplicationId("another-app");
        Assertions.assertThrows(RuntimeException.class, () -> manager.saveWorkspaceDocument(input, "editor"));
        Assertions.assertEquals("original", manager.getDocumentContent(saved.getDocId()));
        input.setApplicationId("app");
        manager.deleteDocument(saved.getDocId());
        Assertions.assertThrows(RuntimeException.class, () -> manager.saveWorkspaceDocument(input, "editor"));
        Assertions.assertTrue(saved.isDeleted());
        input.setDocType("workspace");
        Assertions.assertThrows(RuntimeException.class, () -> manager.saveWorkspaceDocument(input, "editor"));
    }

    @Test
    void updatingOneTestTargetPreservesOtherTargetsInTheApplicationSingleton() {
        manager.updateTestStatistics("app", "api-one", JSONObject.of("total", 3), "author");
        manager.updateTestStatistics("app", "page-two", JSONObject.of("total", 7), "author");
        manager.updateTestStatistics("app", "api-one", JSONObject.of("total", 5), "editor");
        JSONObject targets = manager.getDocumentJson(ApplicationDocument.buildSingletonDocId("app", "testStats"))
            .getJSONObject("statsByTargetId");
        Assertions.assertEquals(5, targets.getJSONObject("api-one").getIntValue("total"));
        Assertions.assertEquals(7, targets.getJSONObject("page-two").getIntValue("total"));
    }

}
