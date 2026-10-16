package net.locode.platform.ontology;

import net.locode.platform.application.dao.ApplicationDocumentDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.application.service.WorkspaceSyncManager;
import net.locode.platform.application.service.impl.ApplicationDocumentManagerImpl;
import net.locode.platform.application.service.impl.WorkspaceGateTestFixture;
import net.locode.platform.application.service.impl.WorkspaceSyncManagerImpl;
import net.locode.platform.ontology.service.OntologyDocumentStore;
import org.mockito.Mockito;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.UUID;

/** Real document/workspace persistence shared by ontology transaction tests. */
final class OntologyWorkspaceFixture {
    static OntologyDocumentStore store(ApplicationDocumentManagerImpl documents) {
        var dao = (ApplicationDocumentDao) ReflectionTestUtils.getField(documents, "applicationDocumentDao");
        var applications = new ApplicationInfoDao();
        applications.setDataSource(dao.getDataSource());
        var resolver = new ProjectWriteTargetResolver();
        ReflectionTestUtils.setField(resolver, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(documents, "projectWriteTargetResolver", resolver);
        var workspace = new WorkspaceSyncManagerImpl();
        WorkspaceGateTestFixture.attach(workspace);
        ReflectionTestUtils.setField(workspace, "applicationDocumentManager", documents);
        var factory = new DefaultListableBeanFactory();
        factory.registerSingleton("workspace", workspace);
        var store = new OntologyDocumentStore();
        ReflectionTestUtils.setField(store, "documents", ReflectionTestUtils.getField(documents, "applicationDocumentDao"));
        ReflectionTestUtils.setField(store, "workspace", factory.getBeanProvider(WorkspaceSyncManager.class));
        var gate = (ProjectWriteGateManager) ReflectionTestUtils.getField(workspace, "projectWriteGateManager");
        Mockito.when(gate.scopeGeneration(Mockito.anyString())).thenReturn("0");
        ReflectionTestUtils.setField(store, "projectWriteGate", gate);
        return store;
    }

    static ApplicationDocument saveSource(ApplicationDocumentManagerImpl documents, String app, String module,
                                           String content, String user) {
        var dao = (ApplicationDocumentDao) ReflectionTestUtils.getField(documents, "applicationDocumentDao");
        var rows = dao.listDocumentsWithContent(app, "tableDesign");
        ApplicationDocument row = rows.isEmpty() ? new ApplicationDocument() : rows.get(0);
        if (row.getDocId() == null) row.setDocId(UUID.randomUUID().toString().replace("-", ""));
        row.setApplicationId(app); row.setModuleId(module); row.setDocType("tableDesign"); row.setDocName("source");
        row.setDocContent(content);
        return documents.saveWorkspaceDocument(row, user);
    }
}
