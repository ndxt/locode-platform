package net.locode.platform.pm.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.centit.search.service.Impl.ESIndexer;
import com.centit.support.common.ObjectException;
import net.locode.platform.pm.dao.HelpDocDao;
import net.locode.platform.pm.po.HelpDoc;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;

class HelpDocManagerImplTest {
    private final HelpDocDao docs = Mockito.mock(HelpDocDao.class);
    private final ESIndexer indexer = Mockito.mock(ESIndexer.class);
    private HelpDocManagerImpl manager;

    @BeforeEach
    void setUp() {
        manager = Mockito.spy(new HelpDocManagerImpl());
        ReflectionTestUtils.setField(manager, "helpDocDao", docs);
        Mockito.doReturn(indexer).when(manager).fetchIndexer();
    }

    @Test
    void createNormalizesRootGeneratesIdAndAssignsSiblingOrder() {
        HelpDoc doc = doc(null, "");
        Mockito.when(docs.countChildrenDocs("app-a", null)).thenReturn(2);
        manager.createHelpDoc(doc);
        Assertions.assertNull(doc.getParentDocId());
        Assertions.assertNotNull(doc.getDocId());
        Assertions.assertEquals(3, doc.getDocOrder());
        Assertions.assertNotNull(doc.getLastUpdateTime());
        Mockito.verify(docs).saveHelpDoc(doc);
    }

    @Test
    void createChildUsesPersistedParentAndRejectsCrossProjectParent() {
        HelpDoc parent = doc("parent", null);
        Mockito.when(docs.getHelpDoc("parent")).thenReturn(parent);
        Mockito.when(docs.countChildrenDocs("app-a", "parent")).thenReturn(1);
        HelpDoc child = doc(null, "parent");
        manager.createHelpDoc(child);
        Assertions.assertEquals(2, child.getDocOrder());
        parent.setApplicationId("other-app");
        Assertions.assertThrows(ObjectException.class, () -> manager.createHelpDoc(doc(null, "parent")));
        Mockito.verify(docs, Mockito.times(1)).saveHelpDoc(Mockito.any());
    }

    @Test
    void moveRejectsOwnDescendantAndMissingParentWithoutChangingTheTree() {
        HelpDoc parent = doc("parent", null);
        HelpDoc child = doc("child", "parent");
        Mockito.when(docs.getHelpDoc("child")).thenReturn(child);
        Assertions.assertThrows(ObjectException.class, () -> manager.moveHelpDoc(parent, "child", 1));
        Assertions.assertThrows(ObjectException.class, () -> manager.moveHelpDoc(parent, "parent", 1));
        Assertions.assertThrows(ObjectException.class, () -> manager.moveHelpDoc(parent, "missing", 1));
        Mockito.verify(docs, Mockito.never()).updateDocParent(Mockito.anyString(), Mockito.any(), Mockito.anyInt());
        Mockito.verify(docs, Mockito.never()).moveDocsOrder(Mockito.anyString(), Mockito.any(), Mockito.anyInt(), Mockito.anyInt());
    }

    @Test
    void movingToRootWithoutOrderAppendsAfterExistingSiblings() {
        HelpDoc child = doc("child", "parent");
        Mockito.when(docs.countChildrenDocs("app-a", null)).thenReturn(2);
        Mockito.when(docs.getHelpDoc("child")).thenReturn(child);
        manager.moveHelpDoc(child, "", null);
        Mockito.verify(docs).updateDocParent("child", null, 3);
        Assertions.assertThrows(ObjectException.class, () -> manager.moveHelpDoc(child, "", 0));
    }

    @Test
    void documentTreePreservesHierarchyAndSortsEveryLevel() {
        HelpDoc root1 = doc("root1", null);
        HelpDoc root2 = doc("root2", null);
        root2.setDocOrder(2);
        HelpDoc child1 = doc("child1", "root1");
        HelpDoc child2 = doc("child2", "root1");
        child2.setDocOrder(2);
        Mockito.when(docs.listHelpDocsByApplication("app-a")).thenReturn(List.of(root2, child2, root1, child1));
        JSONArray tree = manager.getDocTree("app-a");
        Assertions.assertEquals("root1", tree.getJSONObject(0).getString("docId"));
        JSONArray children = tree.getJSONObject(0).getJSONArray("children");
        Assertions.assertEquals("child1", children.getJSONObject(0).getString("docId"));
        Assertions.assertEquals("child2", children.getJSONObject(1).getString("docId"));
        Assertions.assertEquals("root2", tree.getJSONObject(1).getString("docId"));
    }

    private HelpDoc doc(String id, String parent) {
        HelpDoc doc = new HelpDoc();
        doc.setDocId(id);
        doc.setParentDocId(parent);
        doc.setApplicationId("app-a");
        doc.setTopUnit("tenant-a");
        doc.setDocTitle("Document");
        doc.setDocOrder(1);
        return doc;
    }
}
