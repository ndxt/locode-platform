package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.database.utils.DBType;
import net.locode.platform.application.utils.ProjectMetadataDraftProjection;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.po.TableStruct;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.sql.SQLException;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.Map;
import java.util.List;

class ProjectImportSessionManagerTest {
    @Test
    void newDesignNamesShareTheNativeCaseInsensitiveSiblingNamespaceAndPreserveExistingTargets() {
        JSONArray nodes = JSONArray.of(
                JSONObject.of("id", "existing", "type", "file", "fileType", "db", "name", "DESIGN"),
                JSONObject.of("id", "folder", "type", "directory", "name", "Design(2).db.json"),
                JSONObject.of("id", "other-parent", "type", "directory", "name", "Elsewhere"),
                JSONObject.of("id", "elsewhere", "parentId", "other-parent", "type", "file", "fileType", "db", "name", "Design(3)"));
        String originalNodes = nodes.toJSONString();
        JSONArray plans = JSONArray.of(JSONObject.of("docName", "Design"), JSONObject.of("docName", "Design"),
                JSONObject.of("docId", "existing", "docName", "DESIGN", "expectedDocumentDigest", "frozen-existing"));
        ProjectImportSessionManagerImpl.allocateDocumentNames(plans, nodes, null);
        Assertions.assertEquals("Design(3)", plans.getJSONObject(0).getString("docName"));
        Assertions.assertEquals("Design(4)", plans.getJSONObject(1).getString("docName"));
        Assertions.assertEquals("DESIGN", plans.getJSONObject(2).getString("docName"));
        Assertions.assertEquals(originalNodes, nodes.toJSONString());
        JSONArray nested = JSONArray.of(JSONObject.of("docName", "Design"));
        ProjectImportSessionManagerImpl.allocateDocumentNames(nested, nodes, "other-parent");
        Assertions.assertEquals("Design", nested.getJSONObject(0).getString("docName"));
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportSessionManagerImpl.allocateDocumentNames(
                JSONArray.of(JSONObject.of("docName", "Design")), nodes, "missing-parent"));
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
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportSessionManagerImpl.verifyTable(draft, actual, unknown, DBType.MySql));
        actual.setServiceId("another-database");
        Assertions.assertThrows(ObjectException.class, () -> ProjectImportSessionManagerImpl.verifyTable(draft, actual, physical, DBType.MySql));
    }

    private JSONObject mapping(String from, String to) { return JSONObject.of("sourceServiceId", from, "targetServiceId", to); }
    private JSONObject physical() {
        return JSONObject.of("source", "jdbc-verification", "tableName", "TASK", "tableType", "TABLE", "unquotedIdentifierCase", "preserved",
                "columns", JSONArray.of(JSONObject.of("columnName", "ID", "columnType", "varchar", "fieldType", "string", "maxLength", 32, "primaryKey", true, "mandatory", true,
                        "defaultDefinition", JSONObject.of("present", false))), "indexes", new JSONArray(), "importedKeys", new JSONArray(), "exportedKeys", new JSONArray(),
                "unverified", JSONArray.of("check constraints, triggers and runtime behavior"));
    }
}
