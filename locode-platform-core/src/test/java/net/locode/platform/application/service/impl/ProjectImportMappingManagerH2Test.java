package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import net.locode.platform.application.dao.ApplicationImportMappingDao;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ImportMappingObjectKey;
import net.locode.platform.application.po.ApplicationImportMapping;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectImportMappingManager;
import net.locode.platform.application.service.ProjectImportMappingManager.ExpectedMapping;
import net.locode.platform.application.service.ProjectImportMappingManager.MappingWrite;
import net.locode.platform.application.service.ProjectImportMappingManager.TargetState;
import net.locode.platform.application.service.ProjectImportMappingTargetLoader;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

import java.lang.reflect.Field;
import java.util.*;

/** Actual H2 mapping SQL/transaction tests. Target proof reads a typed test domain table, not a production codec fixture. */
class ProjectImportMappingManagerH2Test {
    private static final String SOURCE = "A".repeat(22);
    private static final String B = "B".repeat(22);
    private static final String C = "C".repeat(22);
    private static final String OPERATION = "O".repeat(22);
    private static final String NEXT_OPERATION = "N".repeat(22);
    private static final String D0 = "0".repeat(64);
    private static final String D1 = "1".repeat(64);
    private SingleConnectionDataSource platform;
    private JdbcTemplate jdbc;
    private CountingMappingDao mappings;
    private ProjectImportMappingManagerImpl manager;
    private TransactionTemplate transaction;
    private DatabaseTargetLoader targets;

    @BeforeEach
    void setup() {
        platform = new SingleConnectionDataSource("jdbc:h2:mem:import_mapping_" + UUID.randomUUID()
                + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        jdbc = new JdbcTemplate(platform);
        createEntityTable(ApplicationInfo.class, "F_APPLICATION_INFO");
        createEntityTable(ApplicationImportMapping.class, "F_APPLICATION_IMPORT_MAPPING");
        jdbc.execute("CREATE UNIQUE INDEX uk_import_source ON F_APPLICATION_IMPORT_MAPPING "
                + "(TARGET_TOP_UNIT,TARGET_APPLICATION_ID,SOURCE_PROJECT_IDENTITY,OBJECT_KIND,PORTABLE_KEY)");
        jdbc.execute("CREATE INDEX idx_import_target ON F_APPLICATION_IMPORT_MAPPING (TARGET_TOP_UNIT,TARGET_APPLICATION_ID,OBJECT_KIND,TARGET_ID)");
        jdbc.execute("CREATE TABLE test_project_object (top_unit VARCHAR(32), application_id VARCHAR(32), project_identity CHAR(22),"
                + " object_kind VARCHAR(32), target_id VARCHAR(128), key_json CLOB, content_digest CHAR(64), deleted BOOLEAN, share_allowed BOOLEAN, source_id VARCHAR(128))");
        jdbc.execute("CREATE UNIQUE INDEX test_target_index ON test_project_object(application_id,object_kind,target_id)");
        for (String app : List.of("B", "C")) jdbc.update("INSERT INTO F_APPLICATION_INFO "
                + "(APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION,APP_SET_UP) VALUES (?,?,?,?,?,?,?)",
                app, "tenant", "T", "B".equals(app) ? B : C, 7L, 2L, "{\"sentinel\":\"keep\",\"im\":{\"enabled\":true}}");
        ApplicationInfoDao applications = new ApplicationInfoDao(); applications.setDataSource(platform);
        mappings = new CountingMappingDao(); mappings.setDataSource(platform);
        manager = new ProjectImportMappingManagerImpl();
        ReflectionTestUtils.setField(manager, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(manager, "mappingDao", mappings);
        transaction = new TransactionTemplate(new DataSourceTransactionManager(platform));
        targets = new DatabaseTargetLoader();
    }

    @AfterEach
    void close() { if (platform != null) platform.destroy(); }

    @Test
    void samePackageImportsIndependentlyIntoBAndCAndTypedScalarIdsNeverMix() {
        ImportMappingObjectKey page = key("page", "pageId", "same-source-id");
        ImportMappingObjectKey api = key("api", "optApiId", "same-source-id");
        for (String app : List.of("B", "C")) {
            ImportMappingObjectKey targetPage = key("page", "pageId", app + "-page");
            ImportMappingObjectKey targetApi = key("api", "optApiId", app + "-api");
            putTarget(app, targetPage, D0, false);
            putTarget(app, targetApi, D0, false);
            record(app, List.of(write(page, targetPage), write(api, targetApi)));
            List<ProjectImportMappingManager.ResolvedMapping> result = manager.resolveMappings(app, identity(app), SOURCE, List.of(page, api), targets);
            Assertions.assertEquals(List.of(app + "-page", app + "-api"), result.stream().map(row -> row.mapping().getTargetId()).toList());
            Assertions.assertTrue(result.stream().noneMatch(ProjectImportMappingManager.ResolvedMapping::targetChanged));
        }
        Assertions.assertEquals(4, countMappings());
        Assertions.assertEquals(7L, jdbc.queryForObject("SELECT PROJECT_REVISION FROM F_APPLICATION_INFO WHERE APPLICATION_ID='B'", Long.class));
        Assertions.assertTrue(jdbc.queryForObject("SELECT APP_SET_UP FROM F_APPLICATION_INFO WHERE APPLICATION_ID='B'", String.class).contains("sentinel"));
    }

    @Test
    void completeLongAndCompositeTuplesAreStoredAndForgedHashHitsAreRejected() {
        ImportMappingObjectKey source = key("directory", "id", "source".repeat(26));
        ImportMappingObjectKey target = key("directory", "id", "target".repeat(26));
        ImportMappingObjectKey composite = ImportMappingObjectKey.of("flow-role", JSONObject.of("roleCode", "r".repeat(100), "moduleId", "m".repeat(64)));
        ImportMappingObjectKey compositeTarget = ImportMappingObjectKey.of("flow-role", JSONObject.of("moduleId", "b".repeat(64), "roleCode", "s".repeat(100)));
        putTarget("B", target, D0, false); putTarget("B", compositeTarget, D0, false);
        record("B", List.of(write(source, target), write(composite, compositeTarget)));
        Assertions.assertEquals(71, source.indexKey().length());
        Assertions.assertEquals(71, composite.indexKey().length());
        Assertions.assertEquals(composite.keyJson(), jdbc.queryForObject("SELECT SOURCE_KEY_JSON FROM F_APPLICATION_IMPORT_MAPPING WHERE OBJECT_KIND='flow-role'", String.class));
        Assertions.assertEquals(target.keyJson(), jdbc.queryForObject("SELECT TARGET_KEY_JSON FROM F_APPLICATION_IMPORT_MAPPING WHERE OBJECT_KIND='directory'", String.class));
        // Simulate a digest-index hit containing a different full tuple, rather than weakening the shared hash algorithm.
        jdbc.update("UPDATE F_APPLICATION_IMPORT_MAPPING SET SOURCE_KEY_JSON=? WHERE OBJECT_KIND='directory'", key("directory", "id", "different".repeat(17)).keyJson());
        Assertions.assertThrows(ObjectException.class, () -> manager.resolveMappings("B", B, SOURCE, List.of(source), targets));
        jdbc.update("UPDATE F_APPLICATION_IMPORT_MAPPING SET SOURCE_KEY_JSON=?,TARGET_KEY_JSON=? WHERE OBJECT_KIND='directory'",
                source.keyJson(), key("directory", "id", "another".repeat(22)).keyJson());
        Assertions.assertThrows(ObjectException.class, () -> manager.resolveMappings("B", B, SOURCE, List.of(source), targets));
        Assertions.assertThrows(ObjectException.class, () -> key("directory", "id", "汉".repeat(22000)));
        ImportMappingObjectKey reserved = key("page", "pageId", "sha256:an-original-native-key");
        Assertions.assertEquals(71, reserved.indexKey().length());
    }

    @Test
    void changedTargetRequiresSelectedUpdateConfirmationAndStaleMappingCannotAdvance() {
        ImportMappingObjectKey source = key("page", "pageId", "source");
        ImportMappingObjectKey target = key("page", "pageId", "target");
        putTarget("B", target, D0, false); record("B", List.of(write(source, target)));
        ApplicationImportMapping original = resolve(source).mapping();
        jdbc.update("UPDATE test_project_object SET content_digest=? WHERE target_id=?", D1, target.indexKey());
        Assertions.assertTrue(resolve(source).targetChanged());
        MappingWrite unconfirmed = new MappingWrite(source, target, "CREATED", D1, D1, ExpectedMapping.of(original), false, null);
        Assertions.assertThrows(ObjectException.class, () -> record("B", List.of(unconfirmed)));
        Assertions.assertEquals(D0, resolve(source).mapping().getLastImportedTargetDigest());
        MappingWrite confirmed = new MappingWrite(source, target, "CREATED", D1, D1, ExpectedMapping.of(original), true, null);
        transaction.executeWithoutResult(status -> manager.recordMappings("B", B, SOURCE, NEXT_OPERATION, List.of(confirmed), targets));
        Assertions.assertFalse(resolve(source).targetChanged());
        Assertions.assertThrows(ObjectException.class, () -> record("B", List.of(confirmed)));
        Assertions.assertEquals(NEXT_OPERATION, resolve(source).mapping().getLastOperationId());
        // A plan digest that differs from the post-write actual domain proof cannot be recorded.
        MappingWrite wrongFinal = new MappingWrite(source, target, "CREATED", D1, D0, ExpectedMapping.of(resolve(source).mapping()), true, null);
        Assertions.assertThrows(ObjectException.class, () -> record("B", List.of(wrongFinal)));
    }

    @Test
    void recycledTargetsAreVisibleForExplicitRepairButForeignOrRecreatedProjectsRemainBlocked() {
        ImportMappingObjectKey source = key("api", "optApiId", "source");
        ImportMappingObjectKey target = key("api", "optApiId", "target");
        putTarget("B", target, D0, false); record("B", List.of(write(source, target)));
        jdbc.update("UPDATE test_project_object SET deleted=TRUE");
        Assertions.assertEquals(TargetState.RECYCLED, resolve(source).targetState());
        Assertions.assertTrue(resolve(source).targetChanged());
        jdbc.update("UPDATE test_project_object SET deleted=FALSE,top_unit='foreign'");
        Assertions.assertThrows(ObjectException.class, () -> resolve(source));
        jdbc.update("UPDATE test_project_object SET top_unit='tenant'");
        jdbc.update("UPDATE F_APPLICATION_INFO SET PROJECT_IDENTITY=? WHERE APPLICATION_ID='B'", "R".repeat(22));
        Assertions.assertThrows(ObjectException.class, () -> manager.resolveMappings("B", "R".repeat(22), SOURCE, List.of(source), targets));
        Assertions.assertThrows(ObjectException.class, () -> manager.resolveMappings("B", B, SOURCE, List.of(source), targets));
        Assertions.assertEquals(1, countMappings());
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void restoredDocumentAndNodeAdvanceTheirOriginalMappingsWithoutChangingFileIdentity(boolean recycled) {
        ImportMappingObjectKey document = key("document", "docId", "source-er"), node = key("file-node", "id", "source-node");
        ImportMappingObjectKey oldDocument = key("document", "docId", "old-er"), oldNode = key("file-node", "id", "old-node");
        putTarget("B", oldDocument, D0, false); putTarget("B", oldNode, D0, false);
        record("B", List.of(recycled ? write(document, oldDocument) : bound(document, oldDocument), bound(node, oldNode)));
        ApplicationImportMapping beforeDocument = resolve(document).mapping(), beforeNode = resolve(node).mapping();
        inactive(oldDocument, recycled); inactive(oldNode, recycled);
        Assertions.assertEquals(recycled ? TargetState.RECYCLED : TargetState.MISSING, resolve(document).targetState());
        Assertions.assertEquals(recycled ? TargetState.RECYCLED : TargetState.MISSING, resolve(node).targetState());
        Assertions.assertNull(resolve(node).currentTargetDigest(), "A missing or tombstoned workspace node has no invented active digest");
        if (recycled) jdbc.update("update test_project_object set content_digest=?,deleted=false", D1);
        else { putTarget("B", oldDocument, D1, false); putTarget("B", oldNode, D1, false); }
        List<MappingWrite> writes = List.of(new MappingWrite(document, oldDocument, beforeDocument.getMappingMode(), D1, D1, ExpectedMapping.of(beforeDocument), true, null),
                new MappingWrite(node, oldNode, beforeNode.getMappingMode(), D1, D1, ExpectedMapping.of(beforeNode), true, null));
        transaction.executeWithoutResult(status -> manager.recordMappings("B", B, SOURCE, NEXT_OPERATION, writes, targets));
        ApplicationImportMapping afterDocument = resolve(document).mapping(), afterNode = resolve(node).mapping();
        Assertions.assertEquals(oldDocument.keyJson(), afterDocument.getTargetKeyJson());
        Assertions.assertEquals(oldNode.keyJson(), afterNode.getTargetKeyJson());
        Assertions.assertEquals(beforeDocument.getMappingId(), afterDocument.getMappingId());
        Assertions.assertEquals(beforeDocument.getCreateTime(), afterDocument.getCreateTime());
        Assertions.assertEquals(beforeNode.getMappingId(), afterNode.getMappingId());
        Assertions.assertEquals(beforeDocument.getMappingMode(), afterDocument.getMappingMode());
        Assertions.assertEquals(NEXT_OPERATION, afterDocument.getLastOperationId());
        Assertions.assertEquals(2, countMappings());
        Assertions.assertEquals(2, jdbc.queryForObject("select count(*) from test_project_object where content_digest=? and deleted=false", Integer.class, D1));
        Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from test_project_object where content_digest=?", Integer.class, D0));
        Assertions.assertThrows(ObjectException.class, () -> record("B", writes), "The previous frozen tuple cannot retarget again after it has advanced");
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void mappedFilesKeepTheirIdentityRegardlessOfRetargetConfirmationOrReactivation(boolean recycled) {
        ImportMappingObjectKey source = key("document", "docId", "source"), old = key("document", "docId", "old"), next = key("document", "docId", "next");
        putTarget("B", old, D0, false); record("B", List.of(bound(source, old)));
        ApplicationImportMapping original = resolve(source).mapping(); inactive(old, recycled); putTarget("B", next, D1, false);
        Assertions.assertThrows(ObjectException.class, () -> record("B", List.of(rebind(source, next, original, false))));
        Assertions.assertThrows(ObjectException.class, () -> record("B", List.of(rebind(source, next, original, true))), "An inactive file still keeps its original identity");
        Assertions.assertEquals(old.keyJson(), resolve(source).mapping().getTargetKeyJson());
        if (recycled) jdbc.update("update test_project_object set deleted=false where target_id=?", old.indexKey());
        else putTarget("B", old, D0, false);
        Assertions.assertThrows(ObjectException.class, () -> record("B", List.of(rebind(source, next, original, true))));
        Assertions.assertEquals(old.keyJson(), resolve(source).mapping().getTargetKeyJson());
        Assertions.assertEquals(OPERATION, resolve(source).mapping().getLastOperationId());
    }

    @Test
    void retargetCannotUseUnknownForeignOrUnavailableProofsOrAConflictingReverseBinding() {
        ImportMappingObjectKey source = key("table", "tableId", "source"), other = key("table", "tableId", "other-source");
        ImportMappingObjectKey old = key("table", "tableId", "old"), next = key("table", "tableId", "next");
        putTarget("B", old, D0, false); record("B", List.of(bound(source, old)));
        ApplicationImportMapping original = resolve(source).mapping(); inactive(old, false); putTarget("B", next, D1, false);
        MappingWrite write = rebind(source, next, original, true);
        Assertions.assertThrows(ObjectException.class, () -> transaction.executeWithoutResult(status ->
                manager.recordMappings("B", B, SOURCE, NEXT_OPERATION, List.of(write), (app, keys, currentRead) -> Map.of())));
        jdbc.update("delete from test_project_object where target_id=?", next.indexKey());
        Assertions.assertThrows(ObjectException.class, () -> record("B", List.of(write)), "An unavailable new target is never a rebind destination");
        putTarget("B", next, D1, false);
        jdbc.update("update test_project_object set top_unit='foreign' where target_id=?", next.indexKey());
        Assertions.assertThrows(ObjectException.class, () -> record("B", List.of(write)));
        jdbc.update("update test_project_object set top_unit='tenant',deleted=true where target_id=?", next.indexKey());
        Assertions.assertThrows(ObjectException.class, () -> record("B", List.of(write)));
        jdbc.update("update test_project_object set deleted=false,content_digest=? where target_id=?", D0, next.indexKey());
        Assertions.assertThrows(ObjectException.class, () -> record("B", List.of(write)), "The new target digest is also frozen");
        jdbc.update("update test_project_object set content_digest=? where target_id=?", D1, next.indexKey());
        record("B", List.of(new MappingWrite(other, next, "BOUND", D1, D1, null, false, null)));
        Assertions.assertThrows(ObjectException.class, () -> record("B", List.of(write)), "Retargeting an existing source adds a new reverse-index owner");
        Assertions.assertEquals(old.keyJson(), resolve(source).mapping().getTargetKeyJson());
        Assertions.assertEquals(2, countMappings());
        putTarget("C", old, D0, false);
        jdbc.update("update test_project_object set deleted=true where application_id='C' and target_id=?", old.indexKey());
        Assertions.assertThrows(ObjectException.class, () -> resolve(source), "A foreign recycled object is not an owned missing target");
        Assertions.assertThrows(ObjectException.class, () -> record("B", List.of(write)));
    }

    @Test
    void fullOldTupleAndDaoCasProtectRetargetingAndRollbackKeepsTheOriginalMapping() {
        ImportMappingObjectKey source = key("table", "tableId", "source"), old = key("table", "tableId", "old");
        ImportMappingObjectKey next = key("table", "tableId", "next"), changed = key("table", "tableId", "changed");
        putTarget("B", old, D0, false); record("B", List.of(bound(source, old)));
        ApplicationImportMapping original = resolve(source).mapping(); inactive(old, true); putTarget("B", next, D1, false);
        MappingWrite write = rebind(source, next, original, true);
        Assertions.assertThrows(IllegalStateException.class, () -> transaction.executeWithoutResult(status -> {
            manager.recordMappings("B", B, SOURCE, NEXT_OPERATION, List.of(write), targets);
            throw new IllegalStateException("Synthetic failure after the mapping update and before the import receipt");
        }));
        Assertions.assertEquals(old.keyJson(), resolve(source).mapping().getTargetKeyJson());
        Assertions.assertEquals(OPERATION, resolve(source).mapping().getLastOperationId());
        transaction.executeWithoutResult(status -> {
            jdbc.update("update F_APPLICATION_IMPORT_MAPPING set TARGET_ID=?,TARGET_KEY_JSON=? where MAPPING_ID=?",
                    changed.indexKey(), changed.keyJson(), original.getMappingId());
            Assertions.assertThrows(ObjectException.class, () -> manager.recordMappings("B", B, SOURCE, NEXT_OPERATION, List.of(write), targets));
            Assertions.assertThrows(ObjectException.class, () -> mappings.updateMappings(List.of(
                    new ApplicationImportMappingDao.MappingUpdate(original, original))), "DAO WHERE includes the original target tuple even if receipt digests are unchanged");
            status.setRollbackOnly();
        });
        Assertions.assertEquals(old.keyJson(), resolve(source).mapping().getTargetKeyJson());
        Assertions.assertEquals(1, countMappings());
    }

    private static MappingWrite bound(ImportMappingObjectKey source, ImportMappingObjectKey target) {
        return new MappingWrite(source, target, "BOUND", D0, D0, null, false, null);
    }
    private static MappingWrite rebind(ImportMappingObjectKey source, ImportMappingObjectKey target,
                                       ApplicationImportMapping prior, boolean confirmed) {
        return new MappingWrite(source, target, "BOUND", D1, D1, ExpectedMapping.of(prior), confirmed, null);
    }
    private void inactive(ImportMappingObjectKey target, boolean recycled) {
        if (recycled) jdbc.update("update test_project_object set deleted=true where application_id='B' and object_kind=? and target_id=?", target.kind(), target.indexKey());
        else jdbc.update("delete from test_project_object where application_id='B' and object_kind=? and target_id=?", target.kind(), target.indexKey());
    }

    @Test
    void reverseIndexAllowsExplicitMultipleModuleBindingsButNeverMergedPages() {
        ImportMappingObjectKey target = key("module", "moduleId", "B_common");
        ImportMappingObjectKey source = key("module", "moduleId", "A_common");
        putTarget("B", target, D0, true);
        MappingWrite bound = new MappingWrite(source, target, "BOUND", D0, D0, null, false, null);
        record("B", List.of(bound));
        transaction.executeWithoutResult(status -> manager.recordMappings("B", B, C, NEXT_OPERATION, List.of(bound), targets));
        Assertions.assertEquals(2, countMappings());
        Assertions.assertEquals(1, manager.resolveMappings("B", B, SOURCE, List.of(source), targets).size());
        ImportMappingObjectKey page = key("page", "pageId", "existing-page");
        putTarget("B", page, D0, true);
        Assertions.assertThrows(ObjectException.class, () -> record("B", List.of(new MappingWrite(key("page", "pageId", "source-page"), page, "BOUND", D0, D0, null, false, null))));
        Assertions.assertEquals(2, countMappings());
    }

    @Test
    void anIndependentTargetCannotBeBoundByAnotherSourceAndModeCannotBeSwitched() {
        ImportMappingObjectKey source = key("page", "pageId", "first");
        ImportMappingObjectKey target = key("page", "pageId", "target");
        putTarget("B", target, D0, false); record("B", List.of(write(source, target)));
        MappingWrite other = new MappingWrite(key("page", "pageId", "second"), target, "BOUND", D0, D0, null, false, null);
        Assertions.assertThrows(ObjectException.class, () -> record("B", List.of(other)));
        MappingWrite switchMode = new MappingWrite(source, target, "BOUND", D0, D0, ExpectedMapping.of(resolve(source).mapping()), true, null);
        Assertions.assertThrows(ObjectException.class, () -> record("B", List.of(switchMode)));
        Assertions.assertEquals(1, countMappings());
    }

    @Test
    void differentSourceProjectNamespacesCanAliasOnlyTheExactActualNativeLineage() {
        ImportMappingObjectKey first = key("page", "pageId", "first"), next = key("page", "pageId", "next");
        ImportMappingObjectKey target = key("page", "pageId", "target");
        putTarget("B", target, D0, false);
        jdbc.update("update test_project_object set source_id='lineage' where target_id=?", target.indexKey());
        record("B", List.of(new MappingWrite(first, target, "CREATED", D0, D0, null, false, "lineage")));
        Assertions.assertThrows(ObjectException.class, () -> transaction.executeWithoutResult(status -> manager.recordMappings("B", B, C, NEXT_OPERATION,
                List.of(new MappingWrite(next, target, "BOUND", D0, D0, null, false, "LINEAGE")), targets)));
        Assertions.assertEquals(1, countMappings());
        transaction.executeWithoutResult(status -> manager.recordMappings("B", B, C, NEXT_OPERATION,
                List.of(new MappingWrite(next, target, "BOUND", D0, D0, null, false, "lineage")), targets));
        Assertions.assertEquals(2, countMappings());
        Assertions.assertEquals(target.keyJson(), resolve(first).mapping().getTargetKeyJson());
        Assertions.assertEquals(target.keyJson(), manager.resolveMappings("B", B, C, List.of(next), targets).get(0).mapping().getTargetKeyJson());
        jdbc.update("update test_project_object set source_id=null where target_id=?", target.indexKey());
        Assertions.assertThrows(ObjectException.class, () -> resolve(first), "Known aliases still require actual target lineage evidence");
        jdbc.update("update test_project_object set deleted=true where target_id=?", target.indexKey());
        Assertions.assertEquals(TargetState.RECYCLED, resolve(first).targetState(),
                "A recycled target cannot provide active lineage, but its complete historical mapping tuple remains visible for repair");
        Assertions.assertEquals(TargetState.RECYCLED, manager.resolveMappings("B", B, C, List.of(next), targets).get(0).targetState());
    }

    @ParameterizedTest
    @ValueSource(ints = {100, 1000})
    void sourceAndTargetQueriesAndActualOwnershipLoadStayBatchSized(int size) {
        List<MappingWrite> writes = new ArrayList<>();
        List<Object[]> nativeRows = new ArrayList<>();
        for (int index = 0; index < size; index++) {
            ImportMappingObjectKey source = key("page", "pageId", "source-" + index);
            ImportMappingObjectKey target = key("page", "pageId", "target-" + index);
            writes.add(write(source, target));
            nativeRows.add(targetRow("B", target, D0, false));
        }
        jdbc.batchUpdate("INSERT INTO test_project_object VALUES (?,?,?,?,?,?,?,?,?,?)", nativeRows);
        mappings.selectCount = 0; targets.selectCount = 0;
        record("B", writes);
        Assertions.assertEquals(2, mappings.selectCount, "One source lookup and one reverse lookup for the complete batch");
        Assertions.assertEquals(1, targets.selectCount, "The domain loader must receive the complete batch once");
        mappings.selectCount = 0; targets.selectCount = 0;
        Assertions.assertEquals(size, manager.resolveMappings("B", B, SOURCE, writes.stream().map(MappingWrite::sourceKey).toList(), targets).size());
        Assertions.assertEquals(2, mappings.selectCount); Assertions.assertEquals(1, targets.selectCount);
    }

    @Test
    void finalMappingRecordRequiresOwningPlatformTransactionAndRollsBackWithDomainAndRevision() {
        ImportMappingObjectKey source = key("page", "pageId", "source");
        ImportMappingObjectKey target = key("page", "pageId", "target");
        Assertions.assertThrows(ObjectException.class, () -> manager.recordMappings("B", B, SOURCE, OPERATION, List.of(write(source, target)), targets));
        Assertions.assertThrows(IllegalStateException.class, () -> transaction.executeWithoutResult(status -> {
            putTarget("B", target, D0, false);
            manager.recordMappings("B", B, SOURCE, OPERATION, List.of(write(source, target)), targets);
            jdbc.update("UPDATE F_APPLICATION_INFO SET PROJECT_REVISION=8,GENERATION=3 WHERE APPLICATION_ID='B'");
            throw new IllegalStateException("Simulated failure before the complete import receipt commits");
        }));
        Assertions.assertEquals(0, countMappings());
        Assertions.assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM test_project_object", Integer.class));
        Assertions.assertEquals(7L, jdbc.queryForObject("SELECT PROJECT_REVISION FROM F_APPLICATION_INFO WHERE APPLICATION_ID='B'", Long.class));
        Assertions.assertEquals(2L, jdbc.queryForObject("SELECT GENERATION FROM F_APPLICATION_INFO WHERE APPLICATION_ID='B'", Long.class));
    }

    private void createEntityTable(Class<?> type, String table) {
        List<String> columns = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class);
            if (column == null) continue;
            String sqlType = field.getType() == java.util.Date.class ? "TIMESTAMP" : field.getType() == Long.class ? "BIGINT"
                    : field.getType() == JSONObject.class || column.name().endsWith("_KEY_JSON") ? "CLOB" : "VARCHAR(2000)";
            columns.add(column.name() + " " + sqlType + (field.isAnnotationPresent(Id.class) ? " PRIMARY KEY" : ""));
        }
        jdbc.execute("CREATE TABLE " + table + " (" + String.join(",", columns) + ")");
    }

    private static ImportMappingObjectKey key(String kind, String field, String value) {
        return ImportMappingObjectKey.of(kind, JSONObject.of(field, value));
    }
    private static MappingWrite write(ImportMappingObjectKey source, ImportMappingObjectKey target) {
        return new MappingWrite(source, target, "CREATED", D0, D0, null, false, null);
    }
    private static String identity(String app) { return "B".equals(app) ? B : C; }
    private void record(String app, List<MappingWrite> writes) {
        transaction.executeWithoutResult(status -> manager.recordMappings(app, identity(app), SOURCE, OPERATION, writes, targets));
    }
    private ProjectImportMappingManager.ResolvedMapping resolve(ImportMappingObjectKey source) {
        return manager.resolveMappings("B", B, SOURCE, List.of(source), targets).get(0);
    }
    private Object[] targetRow(String app, ImportMappingObjectKey key, String digest, boolean shared) {
        return new Object[]{"tenant", app, identity(app), key.kind(), key.indexKey(), key.keyJson(), digest, false, shared, null};
    }
    private void putTarget(String app, ImportMappingObjectKey key, String digest, boolean shared) {
        jdbc.update("INSERT INTO test_project_object VALUES (?,?,?,?,?,?,?,?,?,?)", targetRow(app, key, digest, shared));
    }
    private int countMappings() { return jdbc.queryForObject("SELECT COUNT(*) FROM F_APPLICATION_IMPORT_MAPPING", Integer.class); }

    private static class CountingMappingDao extends ApplicationImportMappingDao {
        private int selectCount;
        @Override public Class<?> getPoClass() { return ApplicationImportMapping.class; }
        @Override public Class<?> getPkClass() { return String.class; }
        @Override public List<ApplicationImportMapping> listObjectsBySql(String sql, Object[] parameters) {
            selectCount++; return super.listObjectsBySql(sql, parameters);
        }
    }

    private class DatabaseTargetLoader implements ProjectImportMappingTargetLoader {
        private int selectCount;
        @Override public Map<ImportMappingObjectKey, TargetProof> loadTargets(ApplicationInfo app, List<ImportMappingObjectKey> keys, boolean currentRead) {
            selectCount++;
            List<String> conditions = new ArrayList<>(); List<Object> parameters = new ArrayList<>();
            for (ImportMappingObjectKey key : keys) {
                conditions.add("(object_kind=? AND target_id=?)"); parameters.add(key.kind()); parameters.add(key.indexKey());
            }
            Map<ImportMappingObjectKey, TargetProof> result = new HashMap<>();
            for (ImportMappingObjectKey key : keys) result.put(key, new TargetProof(app.getTopUnit(), app.getApplicationId(), app.getProjectIdentity(),
                    key, null, false, false, null, false, true));
            jdbc.query("SELECT * FROM test_project_object WHERE (" + String.join(" OR ", conditions) + ")"
                            + (currentRead ? " order by object_kind,target_id for update" : ""),
                    row -> {
                        ImportMappingObjectKey key = new ImportMappingObjectKey(row.getString("object_kind"), row.getString("key_json"));
                        boolean tombstone = "file-node".equals(key.kind()) && row.getBoolean("deleted");
                        result.put(key, new TargetProof(row.getString("top_unit"), row.getString("application_id"), row.getString("project_identity"),
                                key, tombstone ? null : row.getString("content_digest"), row.getBoolean("deleted"), row.getBoolean("share_allowed"), row.getString("source_id"),
                                !tombstone, app.getTopUnit().equals(row.getString("top_unit")) && app.getApplicationId().equals(row.getString("application_id"))
                                        && app.getProjectIdentity().equals(row.getString("project_identity"))));
                    }, parameters.toArray());
            return result;
        }
    }
}
