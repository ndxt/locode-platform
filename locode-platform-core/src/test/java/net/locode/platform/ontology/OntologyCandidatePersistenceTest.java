package net.locode.platform.ontology;

import com.alibaba.fastjson2.JSONObject;
import com.zaxxer.hikari.HikariDataSource;
import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.service.impl.ApplicationDocumentManagerImpl;
import net.locode.platform.ontology.service.OntologyAccess;
import net.locode.platform.ontology.service.OntologyCandidateWriteGuard;
import net.locode.platform.ontology.service.OntologyDraftStore;
import net.locode.platform.ontology.service.impl.OntologyCandidateManagerImpl;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;

class OntologyCandidatePersistenceTest {
    private net.locode.platform.application.po.ApplicationDocument candidateInput() {
        var row = new net.locode.platform.application.po.ApplicationDocument();
        row.setDocId(UUID.randomUUID().toString().replace("-", "")); row.setApplicationId("app");
        row.setModuleId("module"); row.setDocType("ontoCandidate"); row.setDocName("approve"); row.setDocContent("{}");
        return row;
    }
    @Test
    void candidateIsNotMergedAndFailedChangesRollbackWithRealDocumentPersistence() {
        try (HikariDataSource source = new HikariDataSource()) {
            source.setJdbcUrl("jdbc:h2:mem:candidate_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1");
            source.setUsername("sa");
            source.setMaximumPoolSize(2);
            JdbcTemplate jdbc = new JdbcTemplate(source);
            try {
                jdbc.execute("create table F_APPLICATION_DOCUMENT (DOC_ID varchar(32) primary key, APPLICATION_ID varchar(32), MODULE_ID varchar(32), DOC_TYPE varchar(16), DOC_NAME varchar(100), DOC_SUMMARY varchar(200), DOC_CONTENT longtext, IS_DELETED char(1) default 'F', CREATOR varchar(32), CREATE_TIME timestamp, LAST_UPDATOR varchar(32), LAST_UPDATE_TIME timestamp)");
                jdbc.execute("create table F_MODULE_INFO (MODULE_ID varchar(32) primary key, APPLICATION_ID varchar(32))");
                jdbc.execute("insert into F_MODULE_INFO values ('module', 'app')");
                ApplicationDocumentManagerImpl documents = new ApplicationDocumentManagerImpl();
                ReflectionTestUtils.setField(documents, "applicationDocumentDao", OntologyPersistenceIntegrationTest.dao(new ApplicationDocumentDao(), source));
                var factory = new org.springframework.beans.factory.support.DefaultListableBeanFactory();
                factory.registerSingleton("candidateGuard", new OntologyCandidateWriteGuard());
                ReflectionTestUtils.setField(documents, "writeGuards", factory.getBeanProvider(
                        net.locode.platform.application.service.ApplicationDocumentWriteGuard.class));
                OntologyCandidateManagerImpl candidates = new OntologyCandidateManagerImpl();
                OntologyAccess access = Mockito.mock(OntologyAccess.class);
                Mockito.when(access.currentUser()).thenReturn("reviewer");
                ReflectionTestUtils.setField(candidates, "access", access);
                ReflectionTestUtils.setField(candidates, "documents", OntologyWorkspaceFixture.store(documents));
                OntologyDraftStore drafts = new OntologyDraftStore();
                ReflectionTestUtils.setField(drafts, "documentManager", OntologyWorkspaceFixture.store(documents));
                TransactionTemplate tx = new TransactionTemplate(new DataSourceTransactionManager(source));
                JSONObject saved = tx.execute(status -> candidates.save("app", "module", "approve", 0,
                        "actions", JSONObject.of("id", "approve"), JSONObject.of("requirement", "isolated-test")));
                Assertions.assertNull(drafts.getMergedDraft("app", "module"));
                tx.execute(status -> candidates.decide("app", "module", "approve", 1,
                        saved.getString("contentHash"), "accepted", "checked"));
                Assertions.assertNull(drafts.getMergedDraft("app", "module"));
                Assertions.assertThrows(IllegalStateException.class, () -> tx.execute(status -> {
                    candidates.save("app", "module", "approve", 2, "actions",
                            JSONObject.of("id", "changed"), JSONObject.of("requirement", "changed"));
                    throw new IllegalStateException("injected failure");
                }));
                Assertions.assertEquals("accepted", candidates.get("app", "module", "approve").getString("status"));
                Assertions.assertEquals(2, candidates.get("app", "module", "approve").getIntValue("revision"));
                Assertions.assertThrows(RuntimeException.class, () -> tx.execute(status -> documents.saveWorkspaceDocument(
                        candidateInput(), "reviewer")));
                Assertions.assertEquals(2, jdbc.queryForObject("select count(*) from F_APPLICATION_DOCUMENT", Integer.class));
            } finally {
                jdbc.execute("shutdown");
            }
        }
    }
}
