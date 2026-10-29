package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.WorkspaceSyncCommitCommand;
import net.locode.platform.application.dto.WorkspaceSyncOperation;
import net.locode.platform.application.po.ApplicationDocument;
import net.locode.platform.application.po.ModuleInfo;
import net.locode.platform.application.service.ApplicationDocumentManager;
import net.locode.platform.application.service.ProjectWriteGateManager;
import net.locode.platform.application.service.ProjectWriteTargetResolver;
import net.locode.platform.framework.certification.SecurityMetadata;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/** Actual application/workspace row locks fence competing first-document creation. */
class WorkspaceFirstDesignDocumentH2Test {
    private ProjectWriteGateManagerH2Test.Environment environment;
    private ApplicationDocumentManager documents;

    @BeforeEach
    void setUp() {
        environment = new ProjectWriteGateManagerH2Test.Environment();
        environment.jdbc.execute("alter table F_APPLICATION_DOCUMENT alter column DOC_CONTENT clob");
        ProjectWriteGateManagerH2Test.schema(environment.jdbc, ModuleInfo.class);
        environment.jdbc.update("insert into F_MODULE_INFO(MODULE_ID,APPLICATION_ID,MODULE_NAME,MODULE_TYPE) values('module','app','Business','O')");
        WorkspaceSyncManagerImpl workspace = AopTestUtils.getTargetObject(environment.workspace);
        documents = (ApplicationDocumentManager) ReflectionTestUtils.getField(workspace, "applicationDocumentManager");
        ApplicationDocumentManagerImpl manager = AopTestUtils.getTargetObject(documents);
        ProjectWriteTargetResolver resolver = new ProjectWriteTargetResolver();
        ReflectionTestUtils.setField(resolver, "applicationInfoDao", environment.applications);
        ReflectionTestUtils.setField(manager, "projectWriteTargetResolver", resolver);
    }

    private ApplicationDocument document(String name) {
        ApplicationDocument document = new ApplicationDocument();
        document.setDocId(UUID.randomUUID().toString().replace("-", ""));
        document.setApplicationId("app");
        document.setModuleId("module");
        document.setDocType(ApplicationDocument.DOC_TYPE_TABLE_DESIGN);
        document.setDocName(name);
        document.setDocContent("{\"type\":\"database-er-module-table-design\",\"format\":\"unified\",\"version\":2,\"resources\":[],\"tables\":[],\"graph\":{\"tables\":[],\"relations\":[],\"groups\":[]}}");
        return document;
    }

    private WorkspaceSyncCommitCommand command() {
        ApplicationDocument document = document("Design");
        WorkspaceSyncOperation operation = WorkspaceSyncOperation.artifact("upsert", "tableDesign", document.getDocId(), document.getDocName(), document);
        operation.setNodeId(document.getDocId());
        operation.setNode(JSONObject.of("id", document.getDocId(), "remoteId", document.getDocId(), "type", "file",
                "docType", "tableDesign", "name", document.getDocId(), "createdAt", 1, "updatedAt", 1));
        WorkspaceSyncCommitCommand command = new WorkspaceSyncCommitCommand();
        command.setOperationId(UUID.randomUUID().toString());
        command.setTransactionId(command.getOperationId());
        command.setClientId("first-design-test");
        command.setBaseRevision("0");
        command.setExpectedGeneration("7");
        command.setExpectedNoDesignDocuments(true);
        command.setOperations(List.of(operation));
        return command;
    }

    private JSONObject commit(WorkspaceSyncCommitCommand command) {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            return environment.workspace.commit("app", command, environment.user);
        }
    }

    private int countDesigns() {
        return environment.jdbc.queryForObject("select count(*) from F_APPLICATION_DOCUMENT where APPLICATION_ID='app' and DOC_TYPE='tableDesign' and IS_DELETED='F'", Integer.class);
    }

    @Test
    void firstDesignPreconditionDoesNotCoerceUntrustedJsonValuesOrPermitNonDesignWrites() {
        for (Object value : List.of(false, "true", 1)) {
            Assertions.assertThrows(ObjectException.class, () -> WorkspaceSyncCommitCommand.fromJson(
                    JSONObject.of("expectedGeneration", "7", "expectedNoDesignDocuments", value)));
        }
        WorkspaceSyncCommitCommand command = command();
        command.getOperations().get(0).setDocType("requirement");
        command.getOperations().get(0).getNode().put("docType", "requirement");
        command.getOperations().get(0).getNode().put("docType", "requirement");
        Assertions.assertThrows(ObjectException.class, () -> commit(command));
        Assertions.assertEquals(0, countDesigns());
    }

    @Test
    void savesOneNativeDocumentWithExactIdentityAndRecoversItsOriginalReceipt() {
        WorkspaceSyncCommitCommand command = command();
        JSONObject receipt = commit(command);
        String id = command.getOperations().get(0).getRemoteId();
        Assertions.assertEquals("committed", receipt.getString("status"));
        Assertions.assertEquals(1, countDesigns());
        Assertions.assertEquals("module", documents.getDocumentById(id).getModuleId());
        Assertions.assertEquals(command.getOperations().get(0).getDraft().getString("docContent"), documents.getDocumentContent(id));
        JSONObject replay = commit(command);
        Assertions.assertTrue(replay.getBooleanValue("idempotentReplay"));
        Assertions.assertEquals(receipt.getString("revision"), replay.getString("revision"));
        command.setExpectedNoDesignDocuments(null);
        Assertions.assertThrows(ObjectException.class, () -> commit(command));
        Assertions.assertEquals(1, countDesigns());
        environment.assertCounters(4, 7);
    }

    @Test
    void nativeOrphanInAnotherModuleBlocksCreationEvenWithAnEmptyManifest() {
        ApplicationDocument existing = document("Unregistered");
        environment.jdbc.update("insert into F_APPLICATION_DOCUMENT(DOC_ID,APPLICATION_ID,MODULE_ID,DOC_TYPE,DOC_CONTENT,IS_DELETED) values(?,?,?,?,?,'F')",
                existing.getDocId(), "app", "other-module", "tableDesign", existing.getDocContent());
        WorkspaceSyncCommitCommand command = command();
        Assertions.assertThrows(ObjectException.class, () -> commit(command));
        Assertions.assertNull(documents.getDocumentById(command.getOperations().get(0).getRemoteId()));
        Assertions.assertEquals(1, countDesigns());
        environment.assertCounters(3, 7);
    }

    @Test
    void deletedAndOtherApplicationDocumentsAreNotActiveCandidates() {
        environment.jdbc.update("insert into F_APPLICATION_DOCUMENT(DOC_ID,APPLICATION_ID,DOC_TYPE,IS_DELETED) values('deleted','app','tableDesign','T'),('foreign','other','tableDesign','F')");
        commit(command());
        Assertions.assertEquals(1, countDesigns());
    }

    @Test
    void unrelatedWorkspaceChangesStillInvalidateZeroCandidateDiscovery() {
        WorkspaceSyncCommitCommand other = command();
        other.setExpectedNoDesignDocuments(null);
        other.getOperations().get(0).setDocType("requirement");
        other.getOperations().get(0).getNode().put("docType", "requirement");
        other.getOperations().get(0).getNode().put("docType", "requirement");
        other.getOperations().get(0).getDraft().put("docType", "requirement");
        other.getOperations().get(0).getDraft().put("docContent", "Note");
        commit(other);
        Assertions.assertThrows(ObjectException.class, () -> commit(command()));
        Assertions.assertEquals(0, countDesigns());
        environment.assertCounters(4, 7);
    }

    @Test
    void concurrentFirstDocumentCommitsCannotBothCreateDifferentIds() throws Exception {
        var executor = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            java.util.concurrent.Callable<Boolean> create = () -> {
                Assertions.assertTrue(start.await(5, TimeUnit.SECONDS));
                try { commit(command()); return true; }
                catch (ObjectException rejected) { return false; }
            };
            var first = executor.submit(create);
            var second = executor.submit(create);
            start.countDown();
            Assertions.assertNotEquals(first.get(10, TimeUnit.SECONDS), second.get(10, TimeUnit.SECONDS));
            Assertions.assertEquals(1, countDesigns());
            environment.assertCounters(4, 7);
        } finally { executor.shutdownNow(); }
    }

    @Test
    void directNativeCreateUsesTheSameLockBeforeFirstDocumentPrecondition() throws Exception {
        var executor = Executors.newFixedThreadPool(2);
        CountDownLatch directSaved = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        try {
            var direct = executor.submit(() -> {
                try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
                    environment.transaction.executeWithoutResult(status -> environment.gate.execute("app", "7", environment.user,
                            ProjectWriteGateManager.WriteMode.CONTENT, () -> {
                                environment.workspace.commitArtifact("app", WorkspaceSyncOperation.document("create", document("Manual"), null), environment.user);
                                directSaved.countDown();
                                try { Assertions.assertTrue(release.await(5, TimeUnit.SECONDS)); }
                                catch (InterruptedException error) { throw new IllegalStateException(error); }
                                return null;
                            }));
                }
            });
            Assertions.assertTrue(directSaved.await(5, TimeUnit.SECONDS));
            var automated = executor.submit(() -> Assertions.assertThrows(ObjectException.class, () -> commit(command())));
            release.countDown();
            direct.get(10, TimeUnit.SECONDS);
            automated.get(10, TimeUnit.SECONDS);
            Assertions.assertEquals(1, countDesigns());
            environment.assertCounters(4, 7);
        } finally { release.countDown(); executor.shutdownNow(); }
    }
}
