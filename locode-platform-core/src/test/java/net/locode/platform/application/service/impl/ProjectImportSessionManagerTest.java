package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import net.locode.platform.application.dao.ApplicationImportSessionDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ProjectImportBindingIndex.TypedKey;
import net.locode.platform.application.dto.ProjectImportDefinition;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationImportSession;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationResources;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.ApplicationResourcesManager;
import net.locode.platform.application.service.ApplicationVersionOperationManager;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.application.utils.ProjectMetadataDraftProjection;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.resource.dao.*;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;
import net.locode.platform.resource.service.MetaDataManager;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.sql.SQLException;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;

class ProjectImportSessionManagerTest {
    @Test
    void preparedErEditsArePreservedWithCurrentDigestsWhileUnrelatedBindingsStayFrozen() {
        ProjectImportSessionManagerImpl manager = new ProjectImportSessionManagerImpl();
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("app");
        ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class); Mockito.when(applications.getObjectById("app")).thenReturn(app);
        ProjectImportNativeTargetLoader targets = Mockito.mock(ProjectImportNativeTargetLoader.class);
        ReflectionTestUtils.setField(manager, "applications", applications); ReflectionTestUtils.setField(manager, "nativeTargets", targets);
        JSONObject doc = JSONObject.of("docId", "er-target", "applicationId", "app", "moduleId", "module", "docType", "tableDesign", "docContent", "manually adapted design");
        JSONObject node = JSONObject.of("id", "node-target", "type", "file", "docType", "tableDesign", "remoteId", "er-target", "name", "renamed ER");
        TypedKey docKey = TypedKey.of("document", JSONObject.of("docId", "er-target")), nodeKey = TypedKey.of("file-node", JSONObject.of("id", "node-target"));
        Map<TypedKey, ProjectImportNativeTargetLoader.NativeTarget> actual = new java.util.LinkedHashMap<>();
        actual.put(docKey, preparedFile(docKey, doc, "a".repeat(64), true, false));
        actual.put(nodeKey, preparedFile(nodeKey, node, "b".repeat(64), true, false));
        Mockito.when(targets.loadNativeTargets(Mockito.eq(app), Mockito.anyList())).thenAnswer(call -> actual);
        JSONArray frozen = JSONArray.of(
                JSONObject.of("source", JSONObject.of("kind", "document", "key", JSONObject.of("docId", "er-source")), "target", JSONObject.of("kind", "document", "key", docKey.key()), "targetDigest", "1".repeat(64), "finalize", false),
                JSONObject.of("source", JSONObject.of("kind", "file-node", "key", JSONObject.of("id", "node-source")), "target", JSONObject.of("kind", "file-node", "key", nodeKey.key()), "targetDigest", "2".repeat(64), "finalize", false),
                JSONObject.of("source", JSONObject.of("kind", "module", "key", JSONObject.of("moduleId", "module-source")), "target", JSONObject.of("kind", "module", "key", JSONObject.of("moduleId", "module")), "targetDigest", "3".repeat(64), "finalize", true));
        ApplicationImportSession session = new ApplicationImportSession(); session.setApplicationId("app");
        session.setContextJson(JSONObject.of("preparedBindings", frozen, "designDocuments", JSONArray.of(JSONObject.of("sourceDocId", "er-source", "docId", "er-target", "sourceNodeId", "node-source", "nodeId", "node-target", "moduleId", "module"))));
        JSONArray result = ReflectionTestUtils.invokeMethod(manager, "preparedBindings", session);
        Assertions.assertEquals("a".repeat(64), result.getJSONObject(0).getString("targetDigest"));
        Assertions.assertEquals("b".repeat(64), result.getJSONObject(1).getString("targetDigest"));
        Assertions.assertEquals("3".repeat(64), result.getJSONObject(2).getString("targetDigest"));
        Assertions.assertEquals("1".repeat(64), frozen.getJSONObject(0).getString("targetDigest"), "Initial preparation evidence remains immutable");
        Assertions.assertEquals("manually adapted design", doc.getString("docContent"));
        Mockito.verify(targets).loadNativeTargets(app, List.of(docKey, nodeKey));

        for (String mismatch : List.of("permission", "deleted", "application", "module", "type", "entry")) {
            JSONObject changedDoc = JSONObject.parseObject(doc.toJSONString()), changedNode = JSONObject.parseObject(node.toJSONString());
            if ("application".equals(mismatch)) changedDoc.put("applicationId", "another-project");
            if ("module".equals(mismatch)) changedDoc.put("moduleId", "another-module");
            if ("type".equals(mismatch)) changedDoc.put("docType", "requirement");
            if ("entry".equals(mismatch)) changedNode.put("remoteId", "another-document");
            actual.put(docKey, preparedFile(docKey, changedDoc, "a".repeat(64), !"permission".equals(mismatch), "deleted".equals(mismatch)));
            actual.put(nodeKey, preparedFile(nodeKey, changedNode, "b".repeat(64), true, false));
            Assertions.assertThrows(ObjectException.class, () -> ReflectionTestUtils.invokeMethod(manager, "preparedBindings", session), mismatch);
        }
    }

    private static ProjectImportNativeTargetLoader.NativeTarget preparedFile(TypedKey key, JSONObject body, String digest, boolean authorized, boolean deleted) {
        return new ProjectImportNativeTargetLoader.NativeTarget(key, authorized, true, true, deleted, "W", digest,
                List.of(new ProjectImportDefinition(key, "CURRENT", null, "PROJECT", null, body.toJSONString())), false);
    }

    @Test
    void acceptedContentRereadsTheActualPreparedDraftAndRejectsBothDraftAndFrozenIdentityDrift() {
        ProjectImportSessionManagerImpl manager = new ProjectImportSessionManagerImpl();
        ApplicationInfo app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant"); app.setProjectIdentity("P".repeat(22)); app.setAppStatus("T"); app.setProjectRevision(3L); app.setGeneration(7L);
        UserInfo user = new UserInfo(); user.setUserCode("developer");
        TableStruct actualDraft = ProjectMetadataDraftProjection.draftForImport(JSONObject.of("tableId", "source-table", "serviceId", "source", "tableName", "TASK", "tableType", "T",
                "columns", JSONArray.of(JSONObject.of("columnName", "ID", "fieldType", "string", "columnLength", 32))), "target", "real-draft-id", "source-table");
        MetaTable actualMetadata = new MetaTable(); actualMetadata.setTableId("metadata-id"); actualMetadata.setServiceId("target"); actualMetadata.setTableName("task"); actualMetadata.setColumns(List.of()); actualMetadata.setRelations(List.of());
        JSONObject physical = JSONObject.of("source", "jdbc-verification", "tableName", "task",
                "requestedTableName", "TASK", "identityResolution", "unquoted-case-fold");
        String metadataDigest = ReflectionTestUtils.invokeMethod(ProjectImportSessionManagerImpl.class, "metadataDigest", actualMetadata);
        JSONObject proof = JSONObject.of("sourceTableId", "source-table", "targetServiceId", "target", "targetDraftId", "real-draft-id", "draftFingerprint", actualDraft.getDraftFingerprint(),
                "targetMetadataTableId", "metadata-id", "metadataDigest", metadataDigest, "physicalDigest", ProjectArchiveSupport.sha256(ProjectArchiveSupport.canonicalBytes(physical)));
        JSONObject frozenBinding = JSONObject.of("source", JSONObject.of("kind", "table", "key", JSONObject.of("tableId", "source-table")),
                "target", JSONObject.of("kind", "table", "key", JSONObject.of("tableId", "metadata-id")), "targetDraftId", "real-draft-id", "draftFingerprint", actualDraft.getDraftFingerprint());
        ApplicationImportSession session = new ApplicationImportSession(); session.setSessionId("session"); session.setApplicationId("app"); session.setTopUnit("tenant"); session.setProjectIdentity(app.getProjectIdentity()); session.setCreator("developer"); session.setSessionState("METADATA_VERIFIED");
        session.setContextJson(JSONObject.of("activeOperationId", "operation", "verification", JSONArray.of(proof)));
        ApplicationVersionOperation operation = new ApplicationVersionOperation(); operation.setOperationType("IMPORT"); operation.setFrozenInputJson(JSONObject.of("stage", "IMPORT_CONTENT", "sessionId", "session", "applyPlan", JSONObject.of("preparedBindings", JSONArray.of(frozenBinding))));
        ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class); Mockito.when(applications.getApplicationForUpdate("app")).thenReturn(app); Mockito.when(applications.getObjectById("app")).thenReturn(app);
        ApplicationImportSessionDao sessions = Mockito.mock(ApplicationImportSessionDao.class); Mockito.when(sessions.lock("session")).thenReturn(session);
        ApplicationVersionOperationManager operations = Mockito.mock(ApplicationVersionOperationManager.class); Mockito.when(operations.getInternal("app", "operation", user)).thenReturn(operation);
        TableStructDao drafts = Mockito.mock(TableStructDao.class); Mockito.when(drafts.lockById("real-draft-id")).thenReturn(actualDraft);
        MetaTableDao tables = Mockito.mock(MetaTableDao.class); Mockito.when(tables.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of(actualMetadata));
        MetaColumnDao columns = Mockito.mock(MetaColumnDao.class); Mockito.when(columns.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of());
        MetaRelationDao relations = Mockito.mock(MetaRelationDao.class); Mockito.when(relations.listObjectsBySql(Mockito.anyString(), Mockito.any(Object[].class))).thenReturn(List.of());
        DataService service = new DataService(); service.setServiceId("target"); service.setServiceType("D"); service.setTopUnit("tenant"); DataServiceDao services = Mockito.mock(DataServiceDao.class); Mockito.when(services.getObjectById("target")).thenReturn(service);
        ApplicationResources association = new ApplicationResources(); association.setResourceId("target"); ApplicationResourcesManager permissions = Mockito.mock(ApplicationResourcesManager.class); Mockito.when(permissions.listApplicationResources("app", "1", null)).thenReturn(List.of(association));
        MetaDataManager metadata = Mockito.mock(MetaDataManager.class); Mockito.when(metadata.verifyRealTable("target", "TASK")).thenReturn(physical);
        ReflectionTestUtils.setField(manager, "applications", applications); ReflectionTestUtils.setField(manager, "sessions", sessions); ReflectionTestUtils.setField(manager, "operations", operations); ReflectionTestUtils.setField(manager, "drafts", drafts);
        ReflectionTestUtils.setField(manager, "metaTables", tables); ReflectionTestUtils.setField(manager, "metaColumns", columns); ReflectionTestUtils.setField(manager, "metaRelations", relations); ReflectionTestUtils.setField(manager, "services", services); ReflectionTestUtils.setField(manager, "resourcePermissions", permissions); ReflectionTestUtils.setField(manager, "metadata", metadata);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertDoesNotThrow(() -> manager.verifyAcceptedContent("app", "operation", user));
            Mockito.verify(metadata).verifyRealTable("target", "TASK");
            Mockito.verify(metadata, Mockito.never()).verifyRealTable("target", "task");
            Mockito.verify(drafts).lockById("real-draft-id"); Mockito.verify(drafts, Mockito.never()).lockById("metadata-id");
            physical.put("catalog", "changed-native-identity");
            Assertions.assertThrows(ObjectException.class, () -> manager.verifyAcceptedContent("app", "operation", user));
            physical.remove("catalog");
            actualDraft.getMetadataJson().getJSONArray("columns").getJSONObject(0).put("maxLength", 64);
            Assertions.assertThrows(ObjectException.class, () -> manager.verifyAcceptedContent("app", "operation", user));
            Mockito.clearInvocations(drafts, metadata);
            proof.put("targetDraftId", "another-draft");
            Assertions.assertThrows(ObjectException.class, () -> manager.verifyAcceptedContent("app", "operation", user));
            Mockito.verifyNoInteractions(drafts, metadata);
        }
    }

    @Test
    void sameTargetTableRequiresOneExplicitFrozenSourceAndNeverUsesIterationOrder() {
        var source = ProjectSnapshotManagerTest.mixed();
        java.util.List<SnapshotDefinition> rows = new java.util.ArrayList<>();
        rows.add(source.definitions().stream().filter(value -> "application".equals(value.kind())).findFirst().orElseThrow());
        for (String service : List.of("first", "second")) {
            rows.add(new SnapshotDefinition("service", JSONObject.of("serviceId", service), "CURRENT", null, null, "TENANT", JSONObject.of("serviceId", service, "serviceType", "D", "topUnit", "tenant")));
            rows.add(new SnapshotDefinition("table", JSONObject.of("tableId", service + "-table"), "FORMAL_BASELINE", null, null, "PROJECT",
                    JSONObject.of("tableId", service + "-table", "serviceId", service, "tableName", "TASK", "tableType", "T", "columns", new JSONArray())));
        }
        var archive = new ProjectSnapshotManagerImpl().assemble(new LoadedProject(source.application(), new JSONObject(), rows, new JSONArray()),
                new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.CURRENT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "developer");
        JSONArray diagnostics = new JSONArray(); Map<String, String> mappings = Map.of("first", "target", "second", "target");
        JSONArray groups = ProjectImportSessionManagerImpl.tableGroups(archive, mappings, new JSONArray(), new JSONArray(), diagnostics);
        Assertions.assertEquals(1, groups.size()); Assertions.assertNull(groups.getJSONObject(0).getString("chosenSourceTableId"));
        Assertions.assertEquals("import.session.table_source_selection_required", diagnostics.getJSONObject(0).getString("code"));
        JSONArray choices = JSONArray.of(JSONObject.of("targetServiceId", "target", "tableName", "task", "sourceTableId", "second-table"));
        diagnostics.clear(); groups = ProjectImportSessionManagerImpl.tableGroups(archive, mappings, choices, new JSONArray(), diagnostics);
        Assertions.assertEquals("second-table", groups.getJSONObject(0).getString("chosenSourceTableId")); Assertions.assertTrue(diagnostics.isEmpty());
        JSONArray invalid = JSONArray.of(JSONObject.of("targetServiceId", "target", "tableName", "TASK", "sourceTableId", "missing"));
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportSessionManagerImpl.tableGroups(archive, mappings, invalid, new JSONArray(), new JSONArray()));
    }

    @Test
    void designFailureDiagnosticsKeepOriginalLocationsAndSqlCodesWithoutNativeMessages() {
        SQLException sql = new SQLException("jdbc-secret-and-native-source", "23000", 1062);
        IllegalStateException failure = new IllegalStateException("private-import-content", sql);
        failure.addSuppressed(new IllegalArgumentException("another-private-value"));
        Throwable safe = ReflectionTestUtils.invokeMethod(ProjectImportSessionManagerImpl.class,
                "diagnosticException", failure, Collections.newSetFromMap(new IdentityHashMap<>()));
        Assertions.assertNotNull(safe);
        Assertions.assertArrayEquals(failure.getStackTrace(), safe.getStackTrace());
        Assertions.assertArrayEquals(sql.getStackTrace(), safe.getCause().getStackTrace());
        StringWriter output = new StringWriter(); safe.printStackTrace(new PrintWriter(output));
        String diagnostic = output.toString();
        Assertions.assertTrue(diagnostic.contains("java.sql.SQLException SQLState=23000 vendorCode=1062"));
        Assertions.assertTrue(diagnostic.contains("java.lang.IllegalArgumentException"));
        for (String privateValue : List.of("jdbc-secret-and-native-source", "private-import-content", "another-private-value"))
            Assertions.assertFalse(diagnostic.contains(privateValue));
    }

    @Test
    void gitResearchPackageCannotBypassMetadataOnlyExchangeBoundary() {
        var archive = new ProjectSnapshotManagerImpl().assemble(ProjectSnapshotManagerTest.mixed(), new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT,
                ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "developer");
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportSessionManagerImpl.validateExchangeSource(archive));
    }

    @Test
    void abandoningNeverUnlocksRunningUnknownOrDatabaseAppliedOperations() {
        ApplicationVersionOperation operation = new ApplicationVersionOperation(); operation.setOperationState("RUNNING"); operation.setOperationPhase("ARTIFACT_READY"); operation.setCheckpointJson(new JSONObject());
        Assertions.assertFalse(ProjectImportSessionManagerImpl.abandonable(operation));
        operation.setOperationState("NEEDS_REVIEW"); Assertions.assertFalse(ProjectImportSessionManagerImpl.abandonable(operation));
        operation.setOperationState("FAILED"); Assertions.assertTrue(ProjectImportSessionManagerImpl.abandonable(operation));
        operation.setOperationPhase("DB_APPLIED"); operation.getCheckpointJson().put("dbApplied", true);
        Assertions.assertFalse(ProjectImportSessionManagerImpl.abandonable(operation));
        operation.setOperationState("SUCCEEDED"); operation.setOperationPhase("COMPLETED"); Assertions.assertTrue(ProjectImportSessionManagerImpl.abandonable(operation));
    }
    @Test
    void everyFrozenDatabaseNeedsExactlyOneExplicitMappingAndTargetsMayRepeat() {
        JSONArray sources = JSONArray.of(JSONObject.of("serviceId", "used"), JSONObject.of("serviceId", "empty"));
        JSONArray mappings = JSONArray.of(mapping("used", "target"), mapping("empty", "target"));
        Assertions.assertEquals(Map.of("used", "target", "empty", "target"), ProjectImportSessionManagerImpl.databaseMappings(sources, mappings));
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportSessionManagerImpl.databaseMappings(sources, JSONArray.of(mapping("used", "target"))));
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportSessionManagerImpl.databaseMappings(sources, JSONArray.of(mapping("used", "target"), mapping("used", "other"), mapping("empty", "target"))));
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportSessionManagerImpl.databaseMappings(sources, JSONArray.of(mapping("used", "target"), mapping("empty", "target"), mapping("foreign", "target"))));
        Assertions.assertEquals(Map.of(), ProjectImportSessionManagerImpl.databaseMappings(new JSONArray(), new JSONArray()));
    }

    @Test
    void metadataIdentityAndNativeColumnEvidenceAreBothRequiredBeforeBinding() {
        TableStruct draft = ProjectMetadataDraftProjection.draft(JSONObject.of("tableId", "source-table", "serviceId", "source", "tableName", "TASK", "tableType", "T",
                "columns", JSONArray.of(JSONObject.of("tableId", "source-table", "columnName", "ID", "columnType", "varchar", "fieldType", "string", "columnLength", 32, "primaryKey", true, "mandatory", true))),
                "target", "actual-draft", "source-table");
        MetaTable actual = draft.toTableInfo(DBType.MySql); actual.setTableId("actual-metadata"); actual.setServiceId("target");
        JSONObject physical = physical();
        Assertions.assertDoesNotThrow(() -> ProjectImportSessionManagerImpl.verifyTable(draft, actual, physical, DBType.MySql));
        JSONObject missingColumn = physical(); missingColumn.getJSONArray("columns").clear();
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportSessionManagerImpl.verifyTable(draft, actual, missingColumn, DBType.MySql));
        JSONObject wrongLength = physical(); wrongLength.getJSONArray("columns").getJSONObject(0).put("maxLength", 64);
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportSessionManagerImpl.verifyTable(draft, actual, wrongLength, DBType.MySql));
        JSONObject unknown = physical(); unknown.getJSONArray("unverified").add("column nullability: ID");
        Assertions.assertTrue(ProjectImportSessionManagerImpl.verifyTable(draft, actual, unknown, DBType.MySql).contains("column nullability: ID"));
        actual.setServiceId("another-database");
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportSessionManagerImpl.verifyTable(draft, actual, physical, DBType.MySql));
    }

    @Test
    void unsupportedSourceTypeRemainsEditableAndItsMissingComparisonCapabilityDoesNotBecomeAFalseVerification() {
        JSONObject source = JSONObject.of("tableId", "source-table", "serviceId", "source", "tableName", "TASK", "tableType", "T",
                "columns", JSONArray.of(JSONObject.of("tableId", "source-table", "columnName", "ID", "columnType", "VENDOR_VECTOR", "fieldType", "vendor_vector", "columnLength", 32, "primaryKey", true, "mandatory", true)));
        TableStruct draft = ProjectMetadataDraftProjection.draftForImport(source, "target", "editable-draft", "source-table");
        Assertions.assertEquals("vendor_vector", draft.getMetadataJson().getJSONArray("columns").getJSONObject(0).getString("fieldType"));
        Assertions.assertEquals("vendor_vector", source.getJSONArray("columns").getJSONObject(0).getString("fieldType"));
        TableStruct metadataProperties = ProjectMetadataDraftProjection.draftForImport(source, "target", "metadata-properties", "source-table");
        metadataProperties.getMetadataJson().getJSONArray("columns").clear();
        MetaTable actual = metadataProperties.toTableInfo(DBType.MySql); actual.setColumns(source.toJavaObject(MetaTable.class).getColumns()); actual.setTableId("actual-metadata");
        JSONObject physical = physical(); physical.getJSONArray("columns").getJSONObject(0).put("columnType", "VENDOR_VECTOR"); physical.getJSONArray("columns").getJSONObject(0).put("fieldType", "vendor_vector");
        JSONArray unsupported = ProjectImportSessionManagerImpl.verifyTable(draft, actual, physical, DBType.MySql);
        Assertions.assertTrue(unsupported.contains("field-type:ID"));
        physical.getJSONArray("columns").clear();
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportSessionManagerImpl.verifyTable(draft, actual, physical, DBType.MySql), "A capability warning cannot conceal a known missing column");
    }

    private JSONObject mapping(String from, String to) { return JSONObject.of("sourceServiceId", from, "targetServiceId", to); }
    private JSONObject physical() {
        return JSONObject.of("source", "jdbc-verification", "tableName", "TASK", "tableType", "TABLE", "unquotedIdentifierCase", "preserved",
                "columns", JSONArray.of(JSONObject.of("columnName", "ID", "columnType", "varchar", "fieldType", "string", "maxLength", 32, "primaryKey", true, "mandatory", true,
                        "defaultDefinition", JSONObject.of("present", false))), "indexes", new JSONArray(), "importedKeys", new JSONArray(), "exportedKeys", new JSONArray(),
                "unverified", JSONArray.of("check constraints, triggers and runtime behavior"));
    }
}
