package net.locode.platform.migration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.service.MigrationDiff;
import net.locode.platform.migration.service.MigrationFingerprint;
import net.locode.platform.migration.service.MigrationPolicy;
import net.locode.platform.migration.service.LegacyMigrationReader;
import net.locode.platform.migration.service.MigrationSqlRegistry;
import org.junit.jupiter.api.Test;

import java.util.Date;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.Assertions;

class MigrationDiffTest {
    private JSONObject value(String value) { return JSONObject.of("name", value); }

    @Test void firstBindingRequiresDecision() {
        Assertions.assertEquals("CONFLICT", MigrationDiff.compare(value("source"), value("target"),
                null, null, null).getString("status"));
    }
    @Test void sourceIncrementOnlyUpdatesUnmodifiedTarget() {
        JSONObject diff = MigrationDiff.compare(value("new"), value("old"), value("old"), value("old"), null);
        Assertions.assertEquals("new", diff.getJSONObject("patch").getString("name"));
    }
    @Test void independentTargetChangeIsPreserved() {
        JSONObject diff = MigrationDiff.compare(value("old"), value("target"), value("old"), value("old"), null);
        Assertions.assertTrue(diff.getJSONObject("patch").isEmpty());
        Assertions.assertEquals("PRESERVED", diff.getJSONObject("fields").getJSONObject("name").getString("status"));
    }
    @Test void concurrentDifferentChangesNeverProducePartialPatch() {
        JSONObject diff = MigrationDiff.compare(JSONObject.of("name", "a", "order", 2),
                JSONObject.of("name", "b", "order", 1), JSONObject.of("name", "old", "order", 1),
                JSONObject.of("name", "old", "order", 1), null);
        Assertions.assertEquals("CONFLICT", diff.getString("status"));
        Assertions.assertTrue(diff.getJSONObject("patch").isEmpty());
    }
    @Test void explicitDecisionsResolveOnlySelectedFields() {
        JSONObject diff = MigrationDiff.compare(value("source"), value("target"), null, null,
                JSONObject.of("name", "TARGET"));
        Assertions.assertTrue(diff.getJSONObject("patch").isEmpty());
        diff = MigrationDiff.compare(value("source"), value("target"), null, null, JSONObject.of("name", "SOURCE"));
        Assertions.assertEquals("source", diff.getJSONObject("patch").getString("name"));
    }
    @Test void nullClearingIsAnExplicitPatch() {
        JSONObject source = new JSONObject(); source.put("name", null);
        JSONObject diff = MigrationDiff.compare(source, value("old"), value("old"), value("old"), null);
        Assertions.assertTrue(diff.getJSONObject("patch").containsKey("name"));
        Assertions.assertNull(diff.getJSONObject("patch").get("name"));
    }
    @Test void sameDataIsIdempotent() {
        Assertions.assertTrue(MigrationDiff.compare(value("same"), value("same"), null, null, null)
                .getJSONObject("patch").isEmpty());
    }
    @Test void fingerprintIgnoresInsertionOrderButIncludesNull() {
        Assertions.assertEquals(MigrationFingerprint.of(JSONObject.of("a", 1, "b", 2)),
                MigrationFingerprint.of(JSONObject.of("b", 2, "a", 1)));
        JSONObject nullable = new JSONObject(); nullable.put("a", null);
        Assertions.assertNotEquals(MigrationFingerprint.of(nullable), MigrationFingerprint.of(new JSONObject()));
    }
    @Test void finiteRoleGrantsNeverBecomePermanent() {
        Date now = new Date(1000);
        Assertions.assertEquals("CONFLICT", MigrationPolicy.rolePeriod(new Date(0), new Date(2000), now));
        Assertions.assertEquals("HISTORICAL", MigrationPolicy.rolePeriod(new Date(2000), null, now));
        Assertions.assertEquals("HISTORICAL", MigrationPolicy.rolePeriod(null, now, now));
        Assertions.assertEquals("ACTIVE", MigrationPolicy.rolePeriod(new Date(0), null, now));
    }
    @Test void rejectsCyclesMissingParentsAndUnmappedRoots() {
        Map<String, JSONObject> units = Map.of("a", JSONObject.of("parentunit", "b"),
                "b", JSONObject.of("parentunit", "a"), "root", new JSONObject());
        Assertions.assertEquals("UNIT_CYCLE", MigrationPolicy.hierarchyProblem("a", units, Set.of()));
        Assertions.assertEquals("MISSING_PARENT", MigrationPolicy.hierarchyProblem("missing", units, Set.of()));
        Assertions.assertEquals("ROOT_MAPPING_REQUIRED", MigrationPolicy.hierarchyProblem("root", units, Set.of()));
        Assertions.assertNull(MigrationPolicy.hierarchyProblem("root", units, Set.of("root")));
    }
    @Test void legacyQueriesAreReadOnlyAndExcludeSecrets() {
        Assertions.assertThrows(RuntimeException.class, () -> MigrationSqlRegistry.validateSelect("select user_pin from F_USER_INFO"));
        Assertions.assertThrows(RuntimeException.class, () -> MigrationSqlRegistry.validateSelect("select x from t; delete from t"));
        Assertions.assertDoesNotThrow(() -> MigrationSqlRegistry.validateSelect("select usercode,loginname from F_USERINFO"));
    }
}
