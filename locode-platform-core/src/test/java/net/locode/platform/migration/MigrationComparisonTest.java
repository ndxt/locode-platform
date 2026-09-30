package net.locode.platform.migration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dto.MigrationObjectType;
import net.locode.platform.migration.service.*;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.Map;

class MigrationComparisonTest {
    private JSONObject user(String login, String name) {
        JSONObject source = JSONObject.of("loginName", login, "userName", name);
        return JSONObject.of("objectType", "USER", "sourceKey", "old", "source", source,
                "sourceFingerprint", MigrationFingerprint.of(source), "active", true);
    }
    @Test void samePersonNameNeverMergesAccounts() {
        JSONObject diff = MigrationComparison.compare(user("alice", "张三"), Map.of("other", JSONObject.of("loginName", "bob", "userName", "张三")), Map.of());
        Assertions.assertEquals("NEW", diff.getString("status"));
    }
    @Test void matchingLoginRequiresExplicitBinding() {
        JSONObject diff = MigrationComparison.compare(user("alice", "甲"), Map.of("existing", JSONObject.of("loginName", "alice", "userName", "乙")), Map.of());
        Assertions.assertEquals("MATCH_REQUIRED", diff.getString("status"));
        Assertions.assertNull(diff.get("targetKey"));
    }
    @Test void duplicateLoginCandidatesAreAConflict() {
        JSONObject candidate = JSONObject.of("loginName", "alice");
        JSONObject diff = MigrationComparison.compare(user("alice", "甲"), Map.of("first", candidate, "second", candidate), Map.of());
        Assertions.assertEquals("CONFLICT", diff.getString("status"));
    }
    @Test void sourceReadFailureCannotAppearAsEmpty() {
        JSONObject record = user("alice", "甲"); record.put("problem", "READ_FAILED");
        Assertions.assertEquals("READ_FAILED", MigrationComparison.compare(record, Map.of(), Map.of()).getString("status"));
    }
    @Test void staleSourceDecisionDoesNotAuthorizeNewOverwrite() {
        JSONObject target = JSONObject.of("loginName", "alice", "userName", "target");
        JSONObject mapping = JSONObject.of("version", 1, "data", JSONObject.of("targetKey", "u",
                "decisionFingerprint", "old-snapshot", "fields", JSONObject.of("userName", "SOURCE")));
        JSONObject diff = MigrationComparison.compare(user("alice", "changed"), Map.of("u", target),
                Map.of(MigrationProjection.mappingKey(MigrationObjectType.USER, "old"), mapping));
        Assertions.assertEquals("CONFLICT", diff.getString("status"));
    }
    @Test void sameCodeDictionaryDifferentMeaningIsNotAnAutomaticMatch() {
        JSONObject source = JSONObject.of("objectType", "POSITION", "sourceKey", MigrationNativeAdapter.key("StationType", "PT"),
                "source", JSONObject.of("dataValue", "源含义"), "sourceFingerprint", "source", "active", true);
        JSONObject diff = MigrationComparison.compare(source, Map.of(MigrationNativeAdapter.key(MigrationPolicy.TENANT + "-ST", "PT"),
                JSONObject.of("dataValue", "日常岗位", "_builtin", true)), Map.of());
        Assertions.assertEquals("CONFLICT", diff.getString("status"));
    }
    @Test void unreadableDictionaryDoesNotAttemptToParseAnIdentity() {
        JSONObject record = JSONObject.of("objectType", "DICTIONARY", "sourceKey", "READ:DICTIONARY", "source", new JSONObject(), "sourceFingerprint", "failed", "problem", "READ_FAILED");
        Assertions.assertEquals("READ_FAILED", MigrationComparison.compare(record, Map.of(), Map.of()).getString("status"));
    }
    @Test void missingNativePositionCatalogNeverGetsARandomIdentity() {
        JSONObject record = JSONObject.of("objectType", "POSITION", "sourceKey", MigrationNativeAdapter.key("StationType"), "source", JSONObject.of("catalogName", "岗位"), "sourceFingerprint", "catalog");
        Assertions.assertEquals("DEPENDENCY", MigrationComparison.compare(record, Map.of(), Map.of()).getString("status"));
    }
    @Test void duplicateLegacyDictionaryKeysBecomeOneVisibleConflict() {
        var input = new java.util.EnumMap<LegacyMigrationReader.Table, JSONObject>(LegacyMigrationReader.Table.class);
        for (var table : LegacyMigrationReader.Table.values()) { input.put(table, JSONObject.of("status", "READY", "rows", java.util.List.of())); }
        input.put(LegacyMigrationReader.Table.CATALOG, JSONObject.of("status", "READY", "rows", java.util.List.of(JSONObject.of("catalogcode", "legacy", "catalogtype", "L"))));
        input.put(LegacyMigrationReader.Table.DICTIONARY, JSONObject.of("status", "READY", "rows", java.util.List.of(
                JSONObject.of("catalogcode", "legacy", "datacode", "same", "datavalue", "甲", "datatag", "T"),
                JSONObject.of("catalogcode", "legacy", "datacode", "same", "datavalue", "乙", "datatag", "T"))));
        var projected = MigrationProjection.project(input, Map.of(), new JSONObject());
        var duplicate = projected.stream().filter(r -> "DUPLICATE_SOURCE_KEY".equals(r.getString("problem"))).findFirst().orElseThrow();
        Assertions.assertEquals(2, duplicate.getJSONArray("duplicateSourceRows").size());
        Assertions.assertEquals("CONFLICT", MigrationComparison.compare(duplicate, Map.of(), Map.of()).getString("status"));
        Assertions.assertEquals(2, projected.size());
    }
}
