package net.locode.platform.ontology.service;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.ontology.dao.OntologyDefineDao;
import net.locode.platform.ontology.dao.OntologyDependencyDao;
import net.locode.platform.ontology.po.OntologyDependency;
import net.locode.platform.ontology.service.impl.OntologyManagerImpl;
import net.locode.platform.ontology.utils.OntologyDesignReview;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;

class OntologyDocumentStorageBoundaryTest {
    @Test
    @SuppressWarnings({"rawtypes", "unchecked"})
    void storagePreservesUnfinishedRowsAndUnknownAssociationsWithoutClaimingVerification() {
        JSONObject model = JSONObject.parseObject("""
                {"ontologyId":"design","scope":{"topUnit":"t","applicationId":"a","moduleId":"m"},
                 "version":{"number":1,"baseVersion":0,"state":"draft"},
                 "objects":[null,42,{"id":"o","key":"unfinished","properties":[false,{"id":"p","source":[]}]}],
                 "links":"unfinished","provenance":{"objects":{"o":false}},
                 "actions":[false,{"id":"tracked","target":"o","security":[],
                   "implementation":{"kind":"gateway-node","gatewayFileId":"original-file","nodeId":"node","note":"keep"}},
                  {"id":"typed","target":"o","implementation":{"kind":"dde-api","optApiId":"api","nodeId":42,"extra":"keep"}},
                  {"id":"numeric","target":"o","implementation":{"kind":"dde-api","optApiId":123}}],
                 "lifecycles":[null,{"id":"lc","object":"o","transitions":[false,{"action":42}]}],
                 "projections":[null,{"kind":"page","object":"o","pageId":123}]}
                """);
        JSONObject revisions = JSONObject.of("", 1);
        JSONObject merged = OntologyDraftStore.mergeDocuments(Map.of("", model));
        JSONObject stage = OntologyDesignReview.stage(merged, revisions, "author");
        merged.put(OntologyDesignReview.FIELD, stage);
        model.put(OntologyDesignReview.FIELD, OntologyDesignReview.approve(merged, revisions,
                stage.getString("reviewId"), stage.getString("contentHash"), "author", "Reviewed document"));
        String original = model.toJSONString();

        OntologyAccess access = Mockito.mock(OntologyAccess.class);
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("a"); app.setTopUnit("t");
        Mockito.when(access.requireModule("a", "m", true)).thenReturn(app);
        Mockito.when(access.currentUser()).thenReturn("author");
        OntologyDraftStore drafts = Mockito.mock(OntologyDraftStore.class);
        Mockito.when(drafts.getDraftDocuments("a", "m")).thenReturn(Map.of("", model));
        Mockito.when(drafts.getRevisions("a", "m")).thenReturn(revisions);
        ApplicationDocument root = new ApplicationDocument(); root.setDocContent(original);
        Mockito.when(drafts.lockDraft("a", "m", null)).thenReturn(root);
        OntologyDefineDao definitions = Mockito.mock(OntologyDefineDao.class);
        Mockito.when(definitions.nextVersion(Mockito.anyString())).thenReturn(1);
        OntologyDependencyDao dependencies = Mockito.mock(OntologyDependencyDao.class);
        OntologyManagerImpl manager = new OntologyManagerImpl();
        ReflectionTestUtils.setField(manager, "access", access);
        ReflectionTestUtils.setField(manager, "draftStore", drafts);
        ReflectionTestUtils.setField(manager, "ontologyDefineDao", definitions);
        ReflectionTestUtils.setField(manager, "dependencyDao", dependencies);

        JSONObject published = JSONObject.parseObject(manager.publishOntology("a", "m", "author").getDefinitionJson());
        Assertions.assertEquals(model.getJSONArray("actions"), published.getJSONArray("actions"));
        Assertions.assertEquals(model.getJSONArray("objects"), published.getJSONArray("objects"));
        Assertions.assertEquals(original, model.toJSONString(), "Storage extraction must never rewrite its input");
        ArgumentCaptor<List> index = ArgumentCaptor.forClass(List.class);
        Mockito.verify(dependencies).saveIndexBatch(index.capture());
        List<OntologyDependency> rows = index.getValue();
        Assertions.assertTrue(rows.stream().allMatch(row -> "declared".equals(row.getVerificationState())));
        Assertions.assertTrue(rows.stream().anyMatch(row -> "dde-api".equals(row.getToType()) && "api".equals(row.getToId())));
        Assertions.assertFalse(rows.stream().anyMatch(row -> List.of("original-file", "123", "null.p").contains(row.getToId())));
        Assertions.assertEquals("original-file", published.getJSONArray("actions").getJSONObject(1)
                .getJSONObject("implementation").getString("gatewayFileId"));
    }
}
