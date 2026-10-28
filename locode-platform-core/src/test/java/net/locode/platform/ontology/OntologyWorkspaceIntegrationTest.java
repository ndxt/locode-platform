package net.locode.platform.ontology;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationDocumentWriteGuard;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.application.service.impl.ApplicationDocumentManagerImpl;
import net.locode.platform.ontology.service.OntologyAccess;
import net.locode.platform.ontology.service.OntologyDocumentStore;
import net.locode.platform.ontology.service.OntologyDocumentWriteGuard;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class OntologyWorkspaceIntegrationTest {
    @Test
    void candidateQueryFiltersScopeBeforePagingAndUsesStableOrdering() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:ontology_page_" + UUID.randomUUID() + ";MODE=MySQL", "sa", "");
        // Keep the database alive for all DAO calls in this test.
        source.setUrl(source.getUrl() + ";DB_CLOSE_DELAY=-1");
        var jdbc = new JdbcTemplate(source);
        jdbc.execute("create table F_APPLICATION_DOCUMENT (DOC_ID varchar(32) primary key, APPLICATION_ID varchar(32), MODULE_ID varchar(32), DOC_TYPE varchar(32), DOC_NAME varchar(100), DOC_CONTENT longtext, IS_DELETED char(1) default 'F')");
        for (String id : java.util.List.of("c", "a", "b", "d")) {
            jdbc.update("insert into F_APPLICATION_DOCUMENT values (?, 'app', 'm', 'ontoCandidate', 'same', ?, 'F')",
                    id, JSONObject.of("candidateId", id).toJSONString());
        }
        jdbc.execute("insert into F_APPLICATION_DOCUMENT values ('other-app', 'other', 'm', 'ontoCandidate', 'first', 'invalid JSON', 'F'),"
                + "('other-module', 'app', 'other', 'ontoCandidate', 'first', 'invalid JSON', 'F'),"
                + "('other-type', 'app', 'm', 'ontology', 'first', 'invalid JSON', 'F'),"
                + "('deleted', 'app', 'm', 'ontoCandidate', 'first', 'invalid JSON', 'T')");
        var store = new OntologyDocumentStore();
        ReflectionTestUtils.setField(store, "documents", OntologyPersistenceIntegrationTest.dao(new ApplicationDocumentDao(), source));
        assertEquals(4, store.countDocuments("app", "m", "ontoCandidate"));
        var page = store.listDocumentPage("app", "m", "ontoCandidate", 1, 2);
        assertEquals(java.util.List.of("b", "c"), page.stream().map(ApplicationDocument::getDocId).toList());
        assertEquals("b", JSONObject.parseObject(page.get(0).getDocContent()).getString("candidateId"));
        assertEquals(4, store.listDocumentJsons("app", "m", "ontoCandidate").size());
        assertEquals("d", store.find("app", "m", "ontoCandidate", "d").getDocId());
        jdbc.execute("drop all objects");
    }

    @Test
    void fileAndDomainWritesShareIdentityFolderRevisionsAndRecycleTransaction() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:ontology_workspace_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        var jdbc = new JdbcTemplate(source);
        jdbc.execute("create table F_MODULE_INFO (MODULE_ID varchar(32) primary key, APPLICATION_ID varchar(32))");
        jdbc.execute("insert into F_MODULE_INFO values ('m', 'app'), ('other', 'app')");
        jdbc.execute("create table F_APPLICATION_DOCUMENT (DOC_ID varchar(32) primary key, APPLICATION_ID varchar(32), MODULE_ID varchar(32), DOC_TYPE varchar(32), DOC_NAME varchar(100), DOC_SUMMARY varchar(200), DOC_CONTENT longtext, IS_DELETED char(1) default 'F', CREATOR varchar(32), CREATE_TIME timestamp, LAST_UPDATOR varchar(32), LAST_UPDATE_TIME timestamp)");
        var documents = new ApplicationDocumentManagerImpl();
        ReflectionTestUtils.setField(documents, "applicationDocumentDao", OntologyPersistenceIntegrationTest.dao(new ApplicationDocumentDao(), source));
        var store = OntologyWorkspaceFixture.store(documents);
        var workspace = ((ObjectProvider<WorkspaceSyncManager>) ReflectionTestUtils.getField(store, "workspace")).getObject();
        var app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant");
        var appDao = mock(ApplicationInfoDao.class);
        when(appDao.getObjectExcludeLazyById("app")).thenReturn(app);
        ReflectionTestUtils.setField(workspace, "applicationInfoDao", appDao);
        var access = mock(OntologyAccess.class);
        when(access.currentUser()).thenReturn("author");
        when(access.requireModule("app", "m", true)).thenReturn(app);
        var guard = new OntologyDocumentWriteGuard();
        ReflectionTestUtils.setField(guard, "access", access);
        ReflectionTestUtils.setField(guard, "documents", store);
        var factory = new DefaultListableBeanFactory(); factory.registerSingleton("guard", guard);
        ReflectionTestUtils.setField(documents, "writeGuards", factory.getBeanProvider(ApplicationDocumentWriteGuard.class));
        var tx = new TransactionTemplate(new DataSourceTransactionManager(source));
        var user = new UserInfo(); user.setUserCode("author");
        tx.execute(status -> {
            var row = documents.lockDocument("app", null, "workspace", null);
            documents.updateLockedDocument(row, "{\"workspaceSync\":{\"mode\":\"v2\",\"revision\":\"0\"},\"fileTree\":{\"nodes\":[{\"id\":\"folder\",\"type\":\"directory\",\"name\":\"设计\",\"createdAt\":1,\"updatedAt\":1}]}}", "author", null);
            return null;
        });
        var input = new ApplicationDocument(); input.setApplicationId("app"); input.setModuleId("m");
        input.setDocType("ontology"); input.setDocName("订单模型"); input.setDocContent("{\"scope\":{},\"version\":{},\"objects\":[]}");
        ApplicationDocument created = tx.execute(status -> (ApplicationDocument) workspace.commitArtifact("app", WorkspaceSyncOperation.document("create", input, "folder"), user));
        assertTrue(created.getDocId().matches("[A-Za-z0-9_-]{22}"));
        assertEquals(created.getDocId(), store.find("app", "m", "ontology", "").getDocId());
        String before = workspace.getSnapshot("app").getString("revision");
        tx.execute(status -> {
            var locked = store.lockDocument("app", "m", "ontology", "");
            JSONObject value = JSONObject.parseObject(locked.getDocContent()); value.put("description", "domain update");
            store.updateLockedDocument(locked, value.toJSONString(), "author", null); return null;
        });
        var snapshot = workspace.getSnapshot("app");
        assertNotEquals(before, snapshot.getString("revision"));
        var changes = workspace.getChanges("app", before).getJSONArray("changes");
        assertEquals(1, changes.size());
        assertFalse(changes.getJSONObject(0).getBooleanValue("requiresSnapshot"));
        assertEquals(1, changes.getJSONObject(0).getJSONArray("touchedNodeIds").size());
        var node = snapshot.getJSONObject("fileTree").getJSONArray("nodes").getJSONObject(1);
        assertEquals("folder", node.getString("parentId")); assertEquals("ontology", node.getString("fileType"));
        assertEquals("订单模型", node.getString("name"));
        assertNull(store.find("app", "other", "ontology", ""));
        String stable = snapshot.toJSONString();
        assertThrows(IllegalStateException.class, () -> tx.execute(status -> {
            workspace.commitArtifact("app", WorkspaceSyncOperation.document("delete", created, null), user);
            throw new IllegalStateException("rollback");
        }));
        assertEquals(stable, workspace.getSnapshot("app").toJSONString());
        assertFalse(documents.getDocumentById(created.getDocId()).isDeleted());
        tx.execute(status -> workspace.commitArtifact("app", WorkspaceSyncOperation.document("delete", created, null), user));
        assertNull(store.find("app", "m", "ontology", ""));
        tx.execute(status -> workspace.commitArtifact("app", WorkspaceSyncOperation.document("restore", created, null), user));
        assertEquals(created.getDocId(), store.find("app", "m", "ontology", "").getDocId());
    }
}
