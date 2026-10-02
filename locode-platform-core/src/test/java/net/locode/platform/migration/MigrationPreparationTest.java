package net.locode.platform.migration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dao.MigrationRunControl;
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

class MigrationPreparationTest {
    Map<LegacyMigrationReader.Table, JSONObject> source;
    MigrationNativeAdapter target; MigrationManager manager; MigrationStoreDao store; JdbcTemplate jdbc;
    boolean failMembership;
    final JSONObject config = JSONObject.of("roots", new JSONObject(), "rootPlacements", JSONObject.of("unit", JSONObject.of("mode", "ROOT")));

    @BeforeEach void setup() {
        source = new EnumMap<>(LegacyMigrationReader.Table.class);
        for (var t : LegacyMigrationReader.Table.values()) { source.put(t, JSONObject.of("status", "READY", "rows", new ArrayList<JSONObject>())); }
        add(LegacyMigrationReader.Table.UNIT, JSONObject.of("unitcode", "unit", "unitname", "机构", "isvalid", "T"));
        add(LegacyMigrationReader.Table.USER, JSONObject.of("usercode", "user", "loginname", "login", "username", "人员", "isvalid", "T"));
        add(LegacyMigrationReader.Table.ROLE, JSONObject.of("rolecode", "unrelated-role", "rolename", "无关角色", "isvalid", "T"));
        for (String catalog : List.of("StationType", "RankType")) {
            add(LegacyMigrationReader.Table.CATALOG, JSONObject.of("catalogcode", catalog, "catalogname", catalog, "catalogtype", "L"));
            add(LegacyMigrationReader.Table.DICTIONARY, JSONObject.of("catalogcode", catalog, "datacode", "a", "datavalue", catalog + "a", "datatag", "T"));
        }
        add(LegacyMigrationReader.Table.USER_UNIT, relation("a", "T"));
        JdbcDataSource ds = new JdbcDataSource(); ds.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1");
        jdbc = new JdbcTemplate(ds); jdbc.execute("create table test_native(typ varchar(32),id varchar(300),body clob,primary key(typ,id))");
        put(MigrationObjectType.UNIT, "unit", JSONObject.of("unitName", "机构", "unitStatus", "T", "parentUnit", null));
        for (String catalog : List.of("StationType", "RankType")) {
            put(MigrationObjectType.POSITION, MigrationNativeAdapter.key(MigrationProjection.catalog(catalog)), JSONObject.of("catalogName", catalog, "catalogType", "L"));
        }
        target = Mockito.mock(MigrationNativeAdapter.class);
        Mockito.lenient().when(target.captureTargetProjectGeneration(Mockito.anyString())).thenReturn("7");
        Mockito.lenient().when(target.withResourceConfiguration(Mockito.anyString(), Mockito.anyString(), Mockito.any()))
                .thenAnswer(call -> ((java.util.function.Supplier<?>) call.getArgument(2)).get());
        Mockito.when(target.read()).thenAnswer(c -> nativeRows());
        Mockito.when(target.read(Mockito.any(MigrationObjectType.class))).thenAnswer(c -> nativeRows().get(c.getArgument(0)));
        Mockito.when(target.apply(Mockito.any(), Mockito.nullable(String.class), Mockito.any(), Mockito.anyString(), Mockito.nullable(JSONObject.class))).thenAnswer(c -> {
            MigrationObjectType type = c.getArgument(0); String key = c.getArgument(1); JSONObject patch = c.getArgument(2), initial = c.getArgument(4);
            JSONObject current = nativeRows().get(type).get(key); current = current == null ? new JSONObject() : current; current.putAll(patch); put(type, key, current);
            if (type == MigrationObjectType.USER && initial != null) {
                JSONObject membership = MigrationEvaluation.copy(initial); membership.put("userCode", key);
                if (failMembership) { throw new IllegalArgumentException("isolated membership failure"); }
                put(MigrationObjectType.USER_UNIT, "initial-membership", membership);
            }
            return key;
        });
        LegacyMigrationReader reader = Mockito.mock(LegacyMigrationReader.class);
        Mockito.when(reader.read()).thenAnswer(c -> source);
        Mockito.when(reader.readFor(Mockito.any())).thenAnswer(c -> source);
        Mockito.when(reader.scriptDigest()).thenReturn("script");
        store = MigrationTestStorage.create(ds);
        manager = new MigrationManager(store, reader, target, Mockito.mock(MigrationAccess.class), new DataSourceTransactionManager(ds), new MigrationRunControl(ds));
        execute("configure", config);
    }
    @AfterEach void close() { manager.close(); }
    void add(LegacyMigrationReader.Table table, JSONObject row) { source.get(table).getJSONArray("rows").add(row); }
    JSONObject relation(String station, String primary) { return JSONObject.of("usercode", "user", "unitcode", "unit", "userstation", station, "userrank", "a", "isprimary", primary); }
    void put(MigrationObjectType type, String key, JSONObject value) { jdbc.update("merge into test_native key(typ,id) values(?,?,?)", type.name(), key, value.toJSONString()); }
    Map<MigrationObjectType, Map<String, JSONObject>> nativeRows() {
        Map<MigrationObjectType, Map<String, JSONObject>> result = new EnumMap<>(MigrationObjectType.class);
        for (var t : MigrationObjectType.values()) { result.put(t, new HashMap<>()); }
        jdbc.query("select * from test_native", rs -> { result.get(MigrationObjectType.valueOf(rs.getString("typ"))).put(rs.getString("id"), JSONObject.parseObject(rs.getString("body"))); }); return result;
    }
    List<JSONObject> evaluate(JSONObject configuration, Map<String, JSONObject> maps) { return MigrationPreparation.decorate(MigrationEvaluation.evaluate("cmp", "script", source, maps, configuration, nativeRows(), target), false); }
    JSONObject user(List<JSONObject> rows) { return rows.stream().filter(r -> "USER".equals(r.getJSONObject("data").getString("objectType"))).findFirst().orElseThrow(); }
    JSONObject enabled() { JSONObject result = MigrationEvaluation.copy(config); result.put("initialRelationRule", true); return result; }
    JSONObject execute(String action, JSONObject input) { return manager.execute(action, input, MigrationPolicy.TENANT, MigrationPolicy.APPLICATION, "admin"); }
    JSONObject await(MigrationStoreDao.Kind kind, String id) throws Exception {
        for (int i = 0; i < 250; i++) { JSONObject row = store.read(kind, id); if (row != null && !Set.of("QUEUED", "RUNNING").contains(row.getString("state"))) return row; Thread.sleep(20); }
        throw new AssertionError("Background operation did not finish");
    }
    JSONObject compare() throws Exception { return await(MigrationStoreDao.Kind.COMPARISON, execute("compare", new JSONObject()).getString("comparisonId")); }
    JSONObject request(JSONObject cmp) { return JSONObject.of("comparisonId", cmp.get("id"), "comparisonVersion", cmp.get("version"), "scope", JSONObject.of("kind", "STAGE", "stageId", 3)); }
    JSONObject userItem(JSONObject cmp) { return user(store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, cmp.getString("id"))); }
    void secondRelation(String primary) {
        add(LegacyMigrationReader.Table.DICTIONARY, JSONObject.of("catalogcode", "StationType", "datacode", "b", "datavalue", "StationTypeb", "datatag", "T"));
        add(LegacyMigrationReader.Table.USER_UNIT, relation("b", primary));
    }

    @Test void unconfirmedRuleHasDirectActionAndConfirmedRuleAutomaticallyIncludesOnlyNeededPositions() {
        var before = evaluate(config, Map.of());
        Assertions.assertEquals("INITIAL_RULE", user(before).getJSONObject("data").getJSONObject("preparation").getJSONObject("next").getString("action"));
        var after = evaluate(enabled(), Map.of());
        JSONObject summary = MigrationPreparation.summarize(after, JSONObject.of("kind", "STAGE", "stageId", 3), Map.of(), false);
        Assertions.assertEquals(1, summary.getIntValue("ready")); Assertions.assertEquals(2, summary.getIntValue("autoIncludeCount"));
        Assertions.assertTrue(summary.getJSONArray("automatic").stream().allMatch(v -> "POSITION".equals(((JSONObject)v).getString("objectType"))));
    }
    @Test void ruleSimulationAndSavePreserveRootConfigurationAndDoNotWriteNativeRecords() throws Exception {
        JSONObject cmp = compare(), req = request(cmp); req.put("initialRelationRule", true);
        JSONObject before = store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION);
        JSONObject simulated = execute("rulesPreview", req);
        Assertions.assertEquals(before, store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION));
        Assertions.assertEquals(1, simulated.getJSONArray("byStage").getJSONObject(2).getJSONObject("after").getJSONObject("actions").getIntValue("CREATE"));
        req.put("receipt", simulated.get("receipt")); JSONObject saved = execute("rulesSave", req);
        JSONObject next = await(MigrationStoreDao.Kind.COMPARISON, saved.getString("comparisonId"));
        Assertions.assertEquals("NEW", userItem(next).getString("state"));
        Assertions.assertEquals(config.get("rootPlacements"), store.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION).getJSONObject("data").get("rootPlacements"));
        Assertions.assertTrue(nativeRows().get(MigrationObjectType.USER).isEmpty());
        Assertions.assertThrows(RuntimeException.class, () -> execute("rulesSave", req));
    }
    @Test void blockedPrimaryNeverFallsBackToAnAvailableSecondaryMembership() {
        secondRelation("F"); source.get(LegacyMigrationReader.Table.USER_UNIT).getJSONArray("rows").getJSONObject(0).put("userstation", "missing");
        var rows = evaluate(enabled(), Map.of()); JSONObject u = user(rows).getJSONObject("data");
        Assertions.assertEquals(MigrationInitialRelation.key(source.get(LegacyMigrationReader.Table.USER_UNIT).getJSONArray("rows").getJSONObject(0)), u.getString("initialRelationKey"));
        Assertions.assertEquals("SKIP", u.getString("action"));
        Assertions.assertFalse(u.getJSONArray("dependencyBlockers").stream().anyMatch(v -> "UNIT".equals(((JSONObject)v).getString("objectType"))));
    }
    @Test void noPrimaryUsesOnlyUniqueLandableMembershipAndNeverGuessesAmongTwo() {
        source.get(LegacyMigrationReader.Table.USER_UNIT).getJSONArray("rows").getJSONObject(0).put("isprimary", "F");
        Assertions.assertEquals("NEW", user(evaluate(enabled(), Map.of())).getString("state"));
        secondRelation("F"); Assertions.assertEquals("INITIAL_RELATION_REQUIRED", user(evaluate(enabled(), Map.of())).getJSONObject("data").getString("problem"));
        source.get(LegacyMigrationReader.Table.USER_UNIT).getJSONArray("rows").getJSONObject(1).put("userstation", "missing");
        Assertions.assertEquals("NEW", user(evaluate(enabled(), Map.of())).getString("state"));
    }
    @Test void explicitChoiceForNewAccountSurvivesPreflightAndDoesNotReleaseOtherPrimaryRelations() throws Exception {
        secondRelation("T"); JSONObject cmp = compare(), item = userItem(cmp);
        Assertions.assertEquals("MULTIPLE_PRIMARY_STATIONS", item.getJSONObject("data").getString("problem"));
        JSONObject saved = execute("decide", JSONObject.of("decisionType", "INITIAL_RELATION", "itemId", item.get("id"), "version", item.get("version"), "initialRelationKey", MigrationInitialRelation.key(relation("a", "T"))));
        JSONObject next = await(MigrationStoreDao.Kind.COMPARISON, saved.getString("comparisonId"));
        Assertions.assertEquals("NEW", userItem(next).getString("state"));
        var relations = store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, next.getString("id")).stream().filter(r -> "USER_UNIT".equals(r.getJSONObject("data").getString("objectType"))).toList();
        Assertions.assertEquals(1, relations.stream().filter(r -> "CONFLICT".equals(r.getString("state"))).count());
        JSONObject req = request(next), preview = execute("preview", req); req.put("planDigest", preview.get("planDigest")); req.put("idempotencyKey", "one-user");
        JSONObject run = await(MigrationStoreDao.Kind.RUN, execute("synchronize", req).getString("runId"));
        Assertions.assertEquals("COMPLETED", run.getString("state"), () -> store.list(MigrationStoreDao.Kind.RUN_ITEM, run.getString("id")).toString());
        Assertions.assertEquals(1, nativeRows().get(MigrationObjectType.USER).size()); Assertions.assertEquals(1, nativeRows().get(MigrationObjectType.USER_UNIT).size());
        JSONObject again = compare(); Assertions.assertEquals("EQUAL", userItem(again).getString("state"));
    }
    @Test void selectionRejectsOtherUsersOrChangedRelationsAndUserWriteRollsBackWithMembership() throws Exception {
        JSONObject cmp = compare(), item = userItem(cmp);
        JSONObject req = JSONObject.of("decisionType", "INITIAL_RELATION", "itemId", item.get("id"), "version", item.get("version"), "initialRelationKey", MigrationNativeAdapter.key("other", "unit", "a", "a"));
        Assertions.assertThrows(RuntimeException.class, () -> execute("decide", req));
        req.put("initialRelationKey", MigrationInitialRelation.key(relation("a", "T")));
        source.get(LegacyMigrationReader.Table.USER_UNIT).getJSONArray("rows").getJSONObject(0).put("rankmemo", "changed");
        Assertions.assertThrows(RuntimeException.class, () -> execute("decide", req));
        cmp = compare(); item = userItem(cmp); req.put("itemId", item.get("id")); req.put("version", item.get("version"));
        JSONObject next = await(MigrationStoreDao.Kind.COMPARISON, execute("decide", req).getString("comparisonId"));
        JSONObject runReq = request(next); runReq.put("planDigest", execute("preview", runReq).get("planDigest")); runReq.put("idempotencyKey", "rollback-user"); failMembership = true;
        JSONObject run = await(MigrationStoreDao.Kind.RUN, execute("synchronize", runReq).getString("runId"));
        Assertions.assertNotEquals("COMPLETED", run.getString("state"));
        Assertions.assertTrue(nativeRows().get(MigrationObjectType.USER).isEmpty()); Assertions.assertTrue(nativeRows().get(MigrationObjectType.USER_UNIT).isEmpty());
    }
    @Test void excludedPrerequisitesAndSourceReadFailuresAreExplicitAndNeverReady() {
        source.get(LegacyMigrationReader.Table.DICTIONARY).getJSONArray("rows").getJSONObject(0).put("datatag", "D");
        var rows = evaluate(enabled(), Map.of());
        Assertions.assertEquals("SKIP", user(rows).getJSONObject("data").getString("action"));
        Assertions.assertTrue(user(rows).getJSONObject("data").getJSONArray("dependencyBlockers").stream()
                .anyMatch(v -> "INACTIVE_EXCLUDED".equals(((JSONObject)v).getString("reason"))));
        source.put(LegacyMigrationReader.Table.USER, JSONObject.of("status", "READ_FAILED", "error", "isolated unavailable"));
        var failed = evaluate(enabled(), Map.of());
        Assertions.assertTrue(failed.stream().anyMatch(r -> "READ_FAILED".equals(r.getString("state"))));
        JSONObject summary = MigrationPreparation.summarize(failed, JSONObject.of("kind", "STAGE", "stageId", 3), Map.of(), false);
        Assertions.assertEquals(0, summary.getIntValue("ready"));
        Assertions.assertTrue(summary.getIntValue("blocked") > 0);
    }
    @Test void distinctPrimaryUnitsRequireSelectionAndMissingMembershipHasNoFabricatedStatus() {
        JSONObject other = relation("a", "T"); other.put("unitcode", "second");
        add(LegacyMigrationReader.Table.USER_UNIT, other);
        Assertions.assertEquals("MULTIPLE_PRIMARY", user(evaluate(enabled(), Map.of())).getJSONObject("data").getString("problem"));
        source.get(LegacyMigrationReader.Table.USER_UNIT).getJSONArray("rows").clear();
        Assertions.assertEquals("NO_INITIAL_UNIT", user(evaluate(enabled(), Map.of())).getJSONObject("data").getString("problem"));
    }

    @Test void historicalRelationshipsRemainExcludedWhenDependenciesAreBlocked() {
        add(LegacyMigrationReader.Table.USER_ROLE, JSONObject.of("usercode", "user", "rolecode", "unrelated-role", "obtaindate", new Date(0), "secededate", new Date(1000)));
        var rows = evaluate(config, Map.of());
        var members = rows.stream().filter(r -> "USER_ROLE".equals(r.getJSONObject("data").getString("objectType"))).toList();
        Assertions.assertEquals(0, MigrationEffects.summary(members, false).getIntValue("issues"));
        Assertions.assertEquals(1, MigrationPreparation.summarize(rows, JSONObject.of("kind", "STAGE", "stageId", 6), Map.of(), false).getIntValue("excluded"));
    }

    @Test void oldSemanticSnapshotCannotConfirmNewInitialRelationRules() throws Exception {
        JSONObject cmp = compare(); cmp.getJSONObject("data").put("schemaVersion", 7);
        new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(jdbc.getDataSource())).executeWithoutResult(status -> store.update(MigrationStoreDao.Kind.COMPARISON, cmp, "READY", cmp.getJSONObject("data")));
        JSONObject req = request(store.read(MigrationStoreDao.Kind.COMPARISON, cmp.getString("id"))); req.put("initialRelationRule", true);
        Assertions.assertThrows(RuntimeException.class, () -> execute("rulesPreview", req));
    }

}
