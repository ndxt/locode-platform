package net.locode.platform.migration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dao.MigrationStoreDao;
import net.locode.platform.migration.dto.MigrationObjectType;
import net.locode.platform.migration.service.*;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;

import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

class MigrationManagerTest {
    private MigrationManager manager;
    private MigrationStoreDao store;
    private JdbcTemplate jdbc;
    private AtomicReference<JSONObject> legacy;
    private AtomicInteger writes;
    private boolean failWrite;
    private volatile boolean requireReadOnly;
    private final Map<LegacyMigrationReader.Table, List<JSONObject>> extraSource = new EnumMap<>(LegacyMigrationReader.Table.class);
    private String failRole;
    private volatile boolean blockWrite;
    private final java.util.concurrent.CountDownLatch writing = new java.util.concurrent.CountDownLatch(1);
    private final java.util.concurrent.CountDownLatch releaseWrite = new java.util.concurrent.CountDownLatch(1);
    private final List<JSONObject> extraRoles = new java.util.concurrent.CopyOnWriteArrayList<>();
    private volatile boolean blockRead;
    private final java.util.concurrent.CountDownLatch reading = new java.util.concurrent.CountDownLatch(1);
    private final java.util.concurrent.CountDownLatch releaseRead = new java.util.concurrent.CountDownLatch(1);

    @BeforeEach void prepare() {
        JdbcDataSource ds = new JdbcDataSource();
        ds.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1");
        jdbc = new JdbcTemplate(ds); jdbc.execute("create table test_native_role (id varchar(20) primary key, name varchar(50), description varchar(100))");
        store = MigrationTestStorage.create(ds); writes = new AtomicInteger();
        legacy = new AtomicReference<>(JSONObject.of("rolecode", "old-role", "rolename", "审批员", "roledesc", "源说明", "isvalid", "T"));
        LegacyMigrationReader source = Mockito.mock(LegacyMigrationReader.class);
        Mockito.when(source.read()).thenAnswer(call -> {
            if (blockRead) { reading.countDown(); releaseRead.await(3, java.util.concurrent.TimeUnit.SECONDS); }
            Map<LegacyMigrationReader.Table, JSONObject> result = new EnumMap<>(LegacyMigrationReader.Table.class);
            for (var table : LegacyMigrationReader.Table.values()) {
                List<JSONObject> roles = new ArrayList<>(); roles.add(legacy.get()); roles.addAll(extraRoles);
                result.put(table, JSONObject.of("status", "READY", "rows", table == LegacyMigrationReader.Table.ROLE ? roles : extraSource.getOrDefault(table, List.of())));
            }
            return result;
        });
        Mockito.when(source.readFor(Mockito.any())).thenAnswer(call -> source.read());
        MigrationNativeAdapter target = Mockito.mock(MigrationNativeAdapter.class);
        Mockito.lenient().when(target.captureTargetProjectGeneration(Mockito.anyString())).thenReturn("7");
        Mockito.lenient().when(target.withResourceConfiguration(Mockito.anyString(), Mockito.anyString(), Mockito.any()))
                .thenAnswer(call -> ((java.util.function.Supplier<?>) call.getArgument(2)).get());
        Mockito.when(target.read()).thenAnswer(call -> {
            if (requireReadOnly) {
                Assertions.assertTrue(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive());
                Assertions.assertTrue(org.springframework.transaction.support.TransactionSynchronizationManager.isCurrentTransactionReadOnly());
            }
            Map<MigrationObjectType, Map<String, JSONObject>> result = new EnumMap<>(MigrationObjectType.class);
            for (var type : MigrationObjectType.values()) { result.put(type, new HashMap<>()); }
            result.get(MigrationObjectType.UNIT).put("root", JSONObject.of("unitName", "厅机关"));
            jdbc.query("select * from test_native_role", row -> {
                result.get(MigrationObjectType.ROLE).put(row.getString("id"), JSONObject.of("roleName", row.getString("name"), "roleDesc", row.getString("description")));
            });
            return result;
        });
        Mockito.when(target.read(Mockito.any(MigrationObjectType.class))).thenAnswer(call -> target.read().get(call.getArgument(0)));
        Mockito.when(target.apply(Mockito.eq(MigrationObjectType.ROLE), Mockito.nullable(String.class), Mockito.any(), Mockito.anyString(), Mockito.nullable(JSONObject.class)))
                .thenAnswer(call -> {
                    writes.incrementAndGet(); String id = call.getArgument(1); JSONObject patch = call.getArgument(2);
                    if (id == null || jdbc.queryForObject("select count(*) from test_native_role where id=?", Integer.class, id) == 0) { if (id == null) id = "old-role"; jdbc.update("insert into test_native_role values(?,?,?)", id, patch.getString("roleName"), patch.getString("roleDesc")); }
                    else { if (patch.containsKey("roleName")) jdbc.update("update test_native_role set name=? where id=?", patch.getString("roleName"), id);
                        if (patch.containsKey("roleDesc")) jdbc.update("update test_native_role set description=? where id=?", patch.getString("roleDesc"), id); }
                    if (blockWrite) { writing.countDown(); releaseWrite.await(5, java.util.concurrent.TimeUnit.SECONDS); }
                    if (failWrite || Objects.equals(id, failRole)) { throw new org.springframework.dao.DuplicateKeyException("simulated duplicate key"); }
                    return id;
                });
        manager = new MigrationManager(store, source, target, Mockito.mock(MigrationAccess.class), new DataSourceTransactionManager(ds), new net.locode.platform.migration.dao.MigrationRunControl(ds));
        execute("configure", JSONObject.of("roots", JSONObject.of("old-root", "root")));
    }
    @AfterEach void close() { releaseRead.countDown(); releaseWrite.countDown(); manager.close(); }
    private JSONObject execute(String action, JSONObject input) { return manager.execute(action, input, MigrationPolicy.TENANT, MigrationPolicy.APPLICATION, "admin"); }
    private JSONObject compare() throws Exception {
        String id = execute("compare", new JSONObject()).getString("comparisonId");
        return await(MigrationStoreDao.Kind.COMPARISON, id);
    }
    private JSONObject await(MigrationStoreDao.Kind kind, String id) throws Exception {
        long deadline = System.currentTimeMillis() + 5000;
        while (System.currentTimeMillis() < deadline) {
            JSONObject result = store.read(kind, id);
            if (result != null && !Set.of("RUNNING", "QUEUED").contains(result.getString("state"))) { return result; }
            Thread.sleep(20);
        }
        throw new AssertionError("Background job did not finish");
    }
    private JSONObject request(JSONObject comparison) { return JSONObject.of("comparisonId", comparison.getString("id"), "comparisonVersion", comparison.getLongValue("version"), "idempotencyKey", UUID.randomUUID().toString(), "objectType", "ROLE"); }
    private JSONObject sync(JSONObject request) throws Exception { return await(MigrationStoreDao.Kind.RUN, execute("synchronize", request).getString("runId")); }
    @Test void explicitRootBindingPreservesNativeAttributesAndUnblocksChildren() throws Exception {
        extraSource.put(LegacyMigrationReader.Table.UNIT, List.of(
                JSONObject.of("unitcode", "old-root", "parentunit", "0", "unitname", "旧厅机关", "unitshortname", "旧简称", "depno", "1", "isvalid", "T"),
                JSONObject.of("unitcode", "child", "parentunit", "old-root", "unitname", "下级机构", "isvalid", "T")));
        JSONObject before = compare();
        Assertions.assertEquals("CONFLICT", store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, before.getString("id")).stream()
                .filter(r -> "old-root".equals(r.getJSONObject("data").getString("sourceKey"))).findFirst().orElseThrow().getString("state"));
        JSONObject config = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
        String mapId = MigrationProjection.mappingKey(MigrationObjectType.UNIT, "old-root");
        new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(jdbc.getDataSource())).executeWithoutResult(status -> {
            JSONObject mapping = store.read(MigrationStoreDao.Kind.MAPPING, mapId);
            JSONObject data = mapping.getJSONObject("data"); data.put("sourceBaseline", JSONObject.of("unitName", "上次源名")); data.put("targetBaseline", JSONObject.of("unitName", "厅机关"));
            store.update(MigrationStoreDao.Kind.MAPPING, mapping, "SYNCED", data);
        });
        execute("configure", JSONObject.of("roots", JSONObject.of("old-root", "root"), "version", config.get("version"), "preserveRootAttributes", true));
        Assertions.assertEquals("上次源名", store.read(MigrationStoreDao.Kind.MAPPING, mapId).getJSONObject("data").getJSONObject("sourceBaseline").getString("unitName"));
        JSONObject comparison = compare();
        List<JSONObject> units = store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, comparison.getString("id")).stream()
                .filter(r -> "UNIT".equals(r.getJSONObject("data").getString("objectType"))).toList();
        JSONObject root = units.stream().filter(r -> "old-root".equals(r.getJSONObject("data").getString("sourceKey"))).findFirst().orElseThrow();
        Assertions.assertEquals("TARGET_PRESERVED", root.getString("state"));
        Assertions.assertTrue(root.getJSONObject("data").getJSONObject("patch").isEmpty());
        JSONObject child = units.stream().filter(r -> "child".equals(r.getJSONObject("data").getString("sourceKey"))).findFirst().orElseThrow();
        Assertions.assertEquals("NEW", child.getString("state")); Assertions.assertEquals("root", child.getJSONObject("data").getJSONObject("source").getString("parentUnit"));
        JSONObject preview = execute("preview", JSONObject.of("comparisonId", comparison.get("id"), "comparisonVersion", comparison.get("version"), "scope", JSONObject.of("kind", "STAGE", "stageId", 2)));
        Assertions.assertEquals(2, preview.getIntValue("executable")); Assertions.assertEquals(0, writes.get());
    }
    @Test void rootPlacementPlansOldRootItselfAndOnlyItsAncestors() throws Exception {
        extraSource.put(LegacyMigrationReader.Table.UNIT, List.of(
                JSONObject.of("unitcode", "old-root", "parentunit", "0", "unitname", "厅机关", "isvalid", "T"),
                JSONObject.of("unitcode", "child", "parentunit", "old-root", "unitname", "下级机构", "isvalid", "T"),
                JSONObject.of("unitcode", "sibling", "parentunit", "old-root", "unitname", "其他下级", "isvalid", "T")));
        JSONObject config = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
        execute("configure", JSONObject.of("roots", new JSONObject(), "rootPlacements", JSONObject.of("old-root", JSONObject.of("mode", "ROOT")), "version", config.get("version")));
        Assertions.assertNull(store.read(MigrationStoreDao.Kind.MAPPING, MigrationProjection.mappingKey(MigrationObjectType.UNIT, "old-root")), "unused binding must be cleared");
        JSONObject comparison = compare();
        List<JSONObject> units = store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, comparison.getString("id")).stream()
                .filter(r -> "UNIT".equals(r.getJSONObject("data").getString("objectType"))).toList();
        JSONObject root = units.stream().filter(r -> "old-root".equals(r.getJSONObject("data").getString("sourceKey"))).findFirst().orElseThrow();
        Assertions.assertEquals("NEW", root.getString("state"));
        Assertions.assertEquals("old-root", root.getJSONObject("data").getString("targetKey"));
        Assertions.assertTrue(root.getJSONObject("data").getJSONObject("patch").containsKey("parentUnit"));
        Assertions.assertNull(root.getJSONObject("data").getJSONObject("patch").get("parentUnit"));
        Assertions.assertTrue(root.getJSONObject("data").getJSONArray("dependencies").isEmpty(), "legacy parent sentinel is not a dependency");
        JSONObject child = units.stream().filter(r -> "child".equals(r.getJSONObject("data").getString("sourceKey"))).findFirst().orElseThrow();
        Assertions.assertEquals("NEW", child.getString("state"));
        Assertions.assertEquals("old-root", child.getJSONObject("data").getJSONObject("source").getString("parentUnit"));
        JSONObject preview = execute("preview", JSONObject.of("comparisonId", comparison.get("id"), "comparisonVersion", comparison.get("version"), "scope", JSONObject.of("kind", "ITEMS", "itemIds", List.of(child.getString("id")))));
        Assertions.assertEquals(2, preview.getIntValue("executable"));
        Assertions.assertEquals(0, writes.get());
    }
    @Test void parentPlacementAndMalformedPlacementValidation() throws Exception {
        JSONObject config = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
        for (JSONObject placement : List.of(JSONObject.of("mode", "PARENT"), JSONObject.of("mode", "PARENT", "parentUnit", "foreign"), JSONObject.of("mode", "ROOT", "parentUnit", "root"), JSONObject.of("mode", "unknown"))) {
            Assertions.assertThrows(RuntimeException.class, () -> execute("configure", JSONObject.of("roots", new JSONObject(), "rootPlacements", JSONObject.of("old-root", placement), "version", config.get("version"))));
        }
        Assertions.assertThrows(RuntimeException.class, () -> execute("configure", JSONObject.of("roots", new JSONObject(), "version", config.get("version"))));
        extraSource.put(LegacyMigrationReader.Table.UNIT, List.of(JSONObject.of("unitcode", "old-root", "parentunit", "0", "unitname", "另一机构", "isvalid", "T")));
        execute("configure", JSONObject.of("roots", new JSONObject(), "rootPlacements", JSONObject.of("old-root", JSONObject.of("mode", "PARENT", "parentUnit", "root")), "version", config.get("version")));
        JSONObject comparison = compare();
        JSONObject root = store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, comparison.getString("id")).stream().filter(r -> "UNIT".equals(r.getJSONObject("data").getString("objectType")) && "old-root".equals(r.getJSONObject("data").getString("sourceKey"))).findFirst().orElseThrow();
        Assertions.assertEquals("NEW", root.getString("state"));
        Assertions.assertEquals("root", root.getJSONObject("data").getJSONObject("patch").getString("parentUnit"));
        Assertions.assertTrue(root.getJSONObject("data").getJSONArray("dependencies").isEmpty());
    }
    @Test void completedRootCannotBeChangedToTopLevel() {
        String mapId = MigrationProjection.mappingKey(MigrationObjectType.UNIT, "old-root");
        new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(jdbc.getDataSource())).executeWithoutResult(status -> {
            JSONObject mapping = store.read(MigrationStoreDao.Kind.MAPPING, mapId);
            JSONObject data = mapping.getJSONObject("data"); data.put("sourceBaseline", JSONObject.of("unitName", "厅机关"));
            store.update(MigrationStoreDao.Kind.MAPPING, mapping, "SYNCED", data);
        });
        JSONObject config = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
        Assertions.assertThrows(RuntimeException.class, () -> execute("configure", JSONObject.of("roots", new JSONObject(), "rootPlacements", JSONObject.of("old-root", JSONObject.of("mode", "ROOT")), "version", config.get("version"))));
        Assertions.assertEquals("root", store.read(MigrationStoreDao.Kind.MAPPING, mapId).getJSONObject("data").getString("targetKey"));
    }
    @Test void controlInsertFailureRollsBackStartupAndSameRequestCanRetry() throws Exception {
        JSONObject request = request(compare());
        jdbc.execute("alter table F_DDE_JOB_RUN add constraint reject_control check (JOB_STATE <> 'RUNNING')");
        Assertions.assertThrows(RuntimeException.class, () -> execute("synchronize", request));
        Assertions.assertTrue(store.list(MigrationStoreDao.Kind.RUN, null).isEmpty());
        Assertions.assertNull(store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION).getJSONObject("data").getString("activeRun"));
        Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from F_DDE_JOB_RUN", Integer.class));
        Assertions.assertEquals(0, writes.get());
        jdbc.execute("alter table F_DDE_JOB_RUN drop constraint reject_control");
        Assertions.assertEquals("COMPLETED", sync(request).getString("state"));
        Assertions.assertEquals(1, writes.get());
    }
    @Test void firstSyncThenRepeatIsZeroNativeWrites() throws Exception {
        JSONObject request = request(compare()); JSONObject first = sync(request);
        Assertions.assertEquals("COMPLETED", first.getString("state")); Assertions.assertEquals(1, writes.get(), () -> store.list(MigrationStoreDao.Kind.RUN, null).toString() + store.list(MigrationStoreDao.Kind.RUN_ITEM, null).toString());
        Assertions.assertEquals(first.getString("id"), execute("synchronize", request).getString("runId"));
        sync(request(compare())); Assertions.assertEquals(1, writes.get());
        Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from test_native_role", Integer.class));
    }
    @Test void incrementalSourceUpdateAndTargetProtection() throws Exception {
        sync(request(compare())); legacy.get().put("roledesc", "源端变更"); sync(request(compare()));
        Assertions.assertEquals("源端变更", jdbc.queryForObject("select description from test_native_role", String.class));
        jdbc.update("update test_native_role set description='目标维护'"); sync(request(compare()));
        Assertions.assertEquals("目标维护", jdbc.queryForObject("select description from test_native_role", String.class));
        Assertions.assertEquals(2, writes.get());
    }
    @Test void staleComparisonNeverWritesTarget() throws Exception {
        JSONObject request = request(compare()); legacy.get().put("roledesc", "比对后修改");
        JSONObject run = sync(request); Assertions.assertEquals("PARTIAL", run.getString("state"));
        Assertions.assertEquals(0, writes.get());
    }
    @Test void nativeWriteMappingAndResultRollBackAsOneObject() throws Exception {
        failWrite = true; JSONObject run = sync(request(compare()));
        Assertions.assertEquals("PARTIAL", run.getString("state"));
        Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from test_native_role", Integer.class));
        Assertions.assertNull(store.read(MigrationStoreDao.Kind.MAPPING, MigrationProjection.mappingKey(MigrationObjectType.ROLE, "old-role")));
        Assertions.assertEquals("FAILED", store.list(MigrationStoreDao.Kind.RUN_ITEM, run.getString("id")).get(0).getString("state"));
    }
    @Test void idempotencyKeyRejectsDifferentRequest() throws Exception {
        JSONObject request = request(compare()); sync(request); request.put("includeInactive", true);
        Assertions.assertThrows(RuntimeException.class, () -> execute("synchronize", request));
    }
    @Test void requestCannotOverrideServerScopeOrSql() {
        for (String field : List.of("sql", "tenant", "topUnit", "applicationId", "sourceId", "dataSource")) {
            Assertions.assertThrows(RuntimeException.class, () -> execute("overview", JSONObject.of(field, "arbitrary")));
        }
    }
    @Test void targetCustomizationRemainsProtectedAfterAnotherSourceChange() throws Exception {
        sync(request(compare()));
        jdbc.update("update test_native_role set description='目标自定义'"); sync(request(compare()));
        legacy.get().put("roledesc", "源端后续修改");
        JSONObject comparison = compare();
        JSONObject role = store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, comparison.getString("id")).stream()
                .filter(r -> "ROLE".equals(r.getJSONObject("data").getString("objectType")) && r.getJSONObject("data").getString("sourceKey") != null).findFirst().orElseThrow();
        Assertions.assertEquals("CONFLICT", role.getString("state"));
        sync(request(comparison));
        Assertions.assertEquals("目标自定义", jdbc.queryForObject("select description from test_native_role", String.class));
    }
    @Test void onlyOneApplicationWriteRunCanBeActive() throws Exception {
        JSONObject request = request(compare()); blockRead = true;
        execute("synchronize", request);
        Assertions.assertTrue(reading.await(2, java.util.concurrent.TimeUnit.SECONDS));
        JSONObject other = JSONObject.parseObject(request.toJSONString()); other.put("idempotencyKey", UUID.randomUUID().toString());
        Assertions.assertThrows(RuntimeException.class, () -> execute("synchronize", other));
        releaseRead.countDown(); blockRead = false;
    }
    @Test void expiredProcessLeaseRequiresExplicitRetryAndFreshComparison() throws Exception {
        JSONObject comparison = compare(); JSONObject request = request(comparison);
        String runId = "interrupted-run";
        new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(jdbc.getDataSource())).executeWithoutResult(status -> {
        store.insert(MigrationStoreDao.Kind.RUN, runId, null, runId, "RUNNING", JSONObject.of("owner", "previous-process", "heartbeatAt", 1,
                "operator", "admin", "request", request));
        JSONObject config = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
        config.getJSONObject("data").put("activeRun", runId);
        store.update(MigrationStoreDao.Kind.CONFIGURATION, config, "RUNNING", config.getJSONObject("data"));
        });
        execute("overview", new JSONObject());
        Assertions.assertEquals("INTERRUPTED", store.read(MigrationStoreDao.Kind.RUN, runId).getString("state"));
        Assertions.assertEquals(0, writes.get());
        JSONObject retry = JSONObject.parseObject(request.toJSONString()); retry.put("previousRunId", runId);
        JSONObject staleRetry = retry;
        Assertions.assertThrows(RuntimeException.class, () -> execute("retry", staleRetry));
        JSONObject newComparison = compare(); retry = request(newComparison); retry.put("previousRunId", runId);
        retry.put("previewOnly", true);
        Assertions.assertEquals(1, execute("retry", retry).getIntValue("executable"));
        Assertions.assertEquals(0, writes.get());
        Assertions.assertEquals(1, store.list(MigrationStoreDao.Kind.RUN, null).size());
        retry.remove("previewOnly");
        String newRun = execute("retry", retry).getString("runId");
        Assertions.assertEquals("COMPLETED", await(MigrationStoreDao.Kind.RUN, newRun).getString("state"));
        Assertions.assertEquals(1, writes.get());
    }

    @Test void dictionaryCollisionGroupSharesNewCatalogAndPreservesItemCodes() {
        var transaction = new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(jdbc.getDataSource()));
        transaction.executeWithoutResult(status -> {
            store.insert(MigrationStoreDao.Kind.COMPARISON, "collision", null, "collision", "READY", new JSONObject());
            for (String key : List.of(MigrationNativeAdapter.key("OLD"), MigrationNativeAdapter.key("OLD", "001"), MigrationNativeAdapter.key("OLD", "002"))) {
                JSONObject data = JSONObject.of("objectType", "DICTIONARY", "sourceKey", key, "problem", "PRIMARY_KEY_OCCUPIED", "extra", JSONObject.of("catalogcode", "OLD"));
                store.insert(MigrationStoreDao.Kind.COMPARISON_ITEM, key, "collision", key, "CONFLICT", data);
            }
        });
        JSONObject comparison = store.read(MigrationStoreDao.Kind.COMPARISON, "collision");
        JSONObject group = execute("groups", JSONObject.of("comparisonId", "collision")).getJSONArray("groups").getJSONObject(0);
        JSONObject request = JSONObject.of("comparisonId", "collision", "comparisonVersion", comparison.get("version"), "groupId", group.get("groupId"), "decision", "NEW_ID");
        JSONObject preview = execute("groupPreview", request);
        Assertions.assertEquals(3, preview.getIntValue("count"));
        request.put("receipt", preview.get("receipt")); execute("groupDecide", request);
        String catalogTarget = store.read(MigrationStoreDao.Kind.MAPPING, MigrationProjection.mappingKey(MigrationObjectType.DICTIONARY, MigrationNativeAdapter.key("OLD"))).getJSONObject("data").getString("targetKey");
        String catalog = com.alibaba.fastjson2.JSON.parseArray(catalogTarget).getString(0);
        Assertions.assertNotEquals("OLD", catalog);
        for (String code : List.of("001", "002")) {
            JSONObject mapping = store.read(MigrationStoreDao.Kind.MAPPING, MigrationProjection.mappingKey(MigrationObjectType.DICTIONARY, MigrationNativeAdapter.key("OLD", code)));
            Assertions.assertEquals(MigrationNativeAdapter.key(catalog, code), mapping.getJSONObject("data").getString("targetKey"));
        }
        Assertions.assertEquals(0, writes.get());
    }

    @Test void scopedPreviewDigestBindsSelectionAndRecordsActualSnapshots() throws Exception {
        JSONObject request = request(compare()); request.put("scope", JSONObject.of("kind", "STAGE", "stageId", 4));
        JSONObject preview = execute("preview", request);
        Assertions.assertEquals(1, preview.getIntValue("directCount"));
        Assertions.assertEquals(1, preview.getJSONObject("actions").getIntValue("CREATE"));
        request.put("planDigest", preview.get("planDigest"));
        JSONObject changed = JSONObject.parseObject(request.toJSONString()); changed.put("scope", JSONObject.of("kind", "ALL"));
        Assertions.assertThrows(RuntimeException.class, () -> execute("synchronize", changed));
        Assertions.assertEquals(0, writes.get());
        JSONObject run = sync(request);
        JSONObject result = execute("effects", JSONObject.of("runId", run.get("id"), "scope", JSONObject.of("kind", "ALL"))).getJSONArray("objList").getJSONObject(0);
        Assertions.assertEquals("CREATE", result.getJSONObject("data").getString("action"));
        Assertions.assertEquals("审批员", result.getJSONObject("data").getJSONObject("after").getString("roleName"));
        jdbc.update("update test_native_role set name='后续编辑'");
        JSONObject historical = execute("effects", JSONObject.of("runId", run.get("id"), "scope", JSONObject.of("kind", "ALL"))).getJSONArray("objList").getJSONObject(0);
        Assertions.assertEquals("审批员", historical.getJSONObject("data").getJSONObject("after").getString("roleName"));
    }
    @Test void rootlessRoleScopeCanExecuteAndRootsCanBeConfiguredLater() throws Exception {
        new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(jdbc.getDataSource())).executeWithoutResult(status -> {
            JSONObject config = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
            store.update(MigrationStoreDao.Kind.CONFIGURATION, config, "READY", JSONObject.of("roots", new JSONObject()));
        });
        JSONObject request = request(compare()); request.put("scope", JSONObject.of("kind", "STAGE", "stageId", 4));
        request.put("planDigest", execute("preview", request).get("planDigest"));
        Assertions.assertEquals("COMPLETED", sync(request).getString("state"));
        JSONObject config = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
        execute("configure", JSONObject.of("roots", JSONObject.of("old-root", "root"), "version", config.get("version")));
        Assertions.assertEquals(1, writes.get());
    }
    @Test void multipleProblemGroupsPreviewAndSaveOnceAndRejectStaleReceipt() throws Exception {
        extraSource.put(LegacyMigrationReader.Table.CATALOG, List.of(
                JSONObject.of("catalogcode","C1","catalogname","C1","catalogtype","L"), JSONObject.of("catalogcode","C2","catalogname","C2","catalogtype","L")));
        extraSource.put(LegacyMigrationReader.Table.DICTIONARY, List.of(
                JSONObject.of("catalogcode","C1","datacode","x","datavalue","x","datatag",null), JSONObject.of("catalogcode","C2","datacode","y","datavalue","y","datatag",null)));
        JSONObject comparison=compare(); String id=comparison.getString("id");
        var groups=execute("groups",JSONObject.of("comparisonId",id)).getJSONArray("groups");
        List<JSONObject> decisions=groups.toJavaList(JSONObject.class).stream().map(g->JSONObject.of("groupId",g.get("groupId"),"decision","STATUS_T")).toList();
        JSONObject request=JSONObject.of("comparisonId",id,"comparisonVersion",comparison.get("version"),"decisions",decisions);
        String configBefore=MigrationFingerprint.of(store.read(MigrationStoreDao.Kind.CONFIGURATION,MigrationPolicy.APPLICATION));
        requireReadOnly=true;
        JSONObject preview=execute("rulesPreview",request); Assertions.assertEquals(2,preview.getIntValue("count"));
        requireReadOnly=false;
        Assertions.assertEquals(configBefore,MigrationFingerprint.of(store.read(MigrationStoreDao.Kind.CONFIGURATION,MigrationPolicy.APPLICATION)));
        Assertions.assertEquals(0,writes.get());
        request.put("receipt","wrong"); Assertions.assertThrows(RuntimeException.class,()->execute("rulesSave",request));
        Assertions.assertEquals("READY",store.read(MigrationStoreDao.Kind.COMPARISON,id).getString("state"));
        request.put("receipt",preview.get("receipt")); JSONObject saved=execute("rulesSave",request); Assertions.assertEquals(2,saved.getIntValue("changed"));
        Assertions.assertEquals("STALE",store.read(MigrationStoreDao.Kind.COMPARISON,id).getString("state"));
        JSONObject refreshed=await(MigrationStoreDao.Kind.COMPARISON,saved.getString("comparisonId"));
        JSONObject workspace=execute("workspace",JSONObject.of("comparisonId",refreshed.get("id"),"stageId",1));
        Assertions.assertEquals(preview.getJSONObject("after"),workspace.getJSONObject("summary"));
        Assertions.assertEquals(0,writes.get());
    }

    @Test void ruleReceiptRejectsSourceAndTargetChangesWithoutSaving() throws Exception {
        JSONObject comparison=compare();
        JSONObject request=JSONObject.of("comparisonId",comparison.get("id"),"comparisonVersion",comparison.get("version"),"presets",List.of("EMPTY_STATUS_T"));
        JSONObject preview=execute("rulesPreview",request); request.put("receipt",preview.get("receipt"));
        String before=MigrationFingerprint.of(store.read(MigrationStoreDao.Kind.CONFIGURATION,MigrationPolicy.APPLICATION));
        jdbc.update("insert into test_native_role values('target-extra','new','new')");
        Assertions.assertThrows(RuntimeException.class,()->execute("rulesSave",request));
        Assertions.assertEquals(before,MigrationFingerprint.of(store.read(MigrationStoreDao.Kind.CONFIGURATION,MigrationPolicy.APPLICATION)));
        preview=execute("rulesPreview",request); request.put("receipt",preview.get("receipt"));
        legacy.get().put("roledesc","source changed");
        Assertions.assertThrows(RuntimeException.class,()->execute("rulesSave",request));
        Assertions.assertEquals(before,MigrationFingerprint.of(store.read(MigrationStoreDao.Kind.CONFIGURATION,MigrationPolicy.APPLICATION)));
        Assertions.assertEquals(0,writes.get());
    }

    @Test void targetOnlyObjectsRemainPreservedInPreviewAndResults() throws Exception {
        jdbc.update("insert into test_native_role values('extra', '目标额外角色', '保留')");
        JSONObject request=request(compare());request.put("scope",JSONObject.of("kind","STAGE","stageId",4));
        JSONObject preview=execute("preview",request);assertPreservedCount(preview.getJSONObject("actions"));
        request.put("planDigest",preview.get("planDigest")); JSONObject run=sync(request);
        assertPreservedCount(run.getJSONObject("data").getJSONObject("actions"));
        Assertions.assertEquals(2,jdbc.queryForObject("select count(*) from test_native_role",Integer.class));
    }
    private void assertPreservedCount(JSONObject counts) { Assertions.assertEquals(1,counts.getIntValue("PRESERVE")); }

    @Test void rollbackThenSplitDoesNotPoisonPlannedMappings() throws Exception {
        extraRoles.add(JSONObject.of("rolecode", "second-role", "rolename", "另一个角色", "isvalid", "T"));
        JSONObject comparison = compare();
        var rows = store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, comparison.getString("id")).stream()
                .filter(r -> "ROLE".equals(r.getJSONObject("data").getString("objectType"))).toList();
        failRole = rows.get(1).getJSONObject("data").getString("sourceKey");
        JSONObject run = sync(request(comparison));
        Assertions.assertEquals("PARTIAL", run.getString("state"));
        Assertions.assertEquals(1, run.getJSONObject("data").getJSONObject("counts").getIntValue("SUCCESS"));
        Assertions.assertEquals(1, run.getJSONObject("data").getJSONObject("counts").getIntValue("FAILED"));
        Assertions.assertEquals(1, jdbc.queryForObject("select count(*) from test_native_role", Integer.class));
        for (JSONObject row : rows) { Assertions.assertTrue(store.read(MigrationStoreDao.Kind.COMPARISON_ITEM, row.getString("id")).getJSONObject("data").getJSONObject("plannedMapping").getJSONObject("data").getBooleanValue("planned")); }
        Assertions.assertNull(store.read(MigrationStoreDao.Kind.MAPPING, MigrationProjection.mappingKey(MigrationObjectType.ROLE, failRole)));
        JSONObject refresh = await(MigrationStoreDao.Kind.COMPARISON, run.getJSONObject("data").getString("refreshComparisonId"));
        Assertions.assertEquals("READY", refresh.getString("state"));
        failRole = null; sync(request(refresh));
        Assertions.assertEquals(2, jdbc.queryForObject("select count(*) from test_native_role", Integer.class));
    }

    private JSONObject command(String action, String id) {
        JSONObject view = execute("run", JSONObject.of("runId", id));
        return execute(action, JSONObject.of("runId", id, "controlVersion", view.getJSONObject("data").get("controlVersion"), "commandId", UUID.randomUUID().toString()));
    }

    @Test void pauseRequestDoesNotWaitForNativeTransactionAndResumeKeepsCommittedRows() throws Exception {
        JSONObject request = request(compare()); blockWrite = true;
        String id = execute("synchronize", request).getString("runId");
        Assertions.assertTrue(writing.await(3, java.util.concurrent.TimeUnit.SECONDS));
        JSONObject view = Assertions.assertTimeoutPreemptively(java.time.Duration.ofSeconds(1), () -> command("pause", id));
        Assertions.assertEquals("PAUSING", view.getString("state"));
        Assertions.assertEquals(0, view.getJSONObject("data").getIntValue("completed"));
        releaseWrite.countDown();
        JSONObject paused = await(MigrationStoreDao.Kind.RUN, id);
        Assertions.assertEquals("PAUSED", paused.getString("state"));
        Assertions.assertEquals(1, paused.getJSONObject("data").getIntValue("completed"));
        command("resume", id);
        long end = System.currentTimeMillis() + 5000;
        while (System.currentTimeMillis() < end && !"COMPLETED".equals(store.read(MigrationStoreDao.Kind.RUN, id).getString("state"))) { Thread.sleep(20); }
        Assertions.assertEquals("COMPLETED", store.read(MigrationStoreDao.Kind.RUN, id).getString("state"));
        Assertions.assertEquals(1, writes.get());
    }

    @Test void stopDuringReadPreventsWritesAndCreatesExactlyOneRefresh() throws Exception {
        JSONObject request = request(compare()); blockRead = true;
        String id = execute("synchronize", request).getString("runId");
        Assertions.assertTrue(reading.await(3, java.util.concurrent.TimeUnit.SECONDS));
        JSONObject view = execute("run", JSONObject.of("runId", id));
        JSONObject command = JSONObject.of("runId", id, "controlVersion", view.getJSONObject("data").get("controlVersion"), "commandId", "stop-once");
        execute("stop", command); execute("stop", command); releaseRead.countDown();
        JSONObject stopped = await(MigrationStoreDao.Kind.RUN, id);
        Assertions.assertEquals("STOPPED", stopped.getString("state")); Assertions.assertEquals(0, writes.get());
        String comparison = stopped.getJSONObject("data").getString("refreshComparisonId");
        await(MigrationStoreDao.Kind.COMPARISON, comparison);
        Assertions.assertEquals(2, store.list(MigrationStoreDao.Kind.COMPARISON, null).size());
        Assertions.assertNull(store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION).getJSONObject("data").getString("activeRun"));
    }

    @Test void pausedRunSurvivesNewManagerAndChangedRemainingSourceBlocksResume() throws Exception {
        JSONObject request = request(compare()); blockRead = true;
        String id = execute("synchronize", request).getString("runId");
        Assertions.assertTrue(reading.await(3, java.util.concurrent.TimeUnit.SECONDS));
        command("pause", id); releaseRead.countDown();
        Assertions.assertEquals("PAUSED", await(MigrationStoreDao.Kind.RUN, id).getString("state"));
        manager.close();
        var source = (LegacyMigrationReader) org.springframework.test.util.ReflectionTestUtils.getField(manager, "source");
        var target = (MigrationNativeAdapter) org.springframework.test.util.ReflectionTestUtils.getField(manager, "target");
        manager = new MigrationManager(store, source, target, Mockito.mock(MigrationAccess.class), new DataSourceTransactionManager(jdbc.getDataSource()), new net.locode.platform.migration.dao.MigrationRunControl(jdbc.getDataSource()));
        Assertions.assertEquals("PAUSED", execute("overview", new JSONObject()).getJSONObject("latestRun").getString("state"));
        legacy.get().put("roledesc", "暂停时更改来源");
        Assertions.assertThrows(RuntimeException.class, () -> command("resume", id));
        Assertions.assertEquals(0, writes.get());
        command("stop", id);
    }

}
