package net.locode.platform.migration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dao.MigrationRunControl;
import net.locode.platform.migration.dto.MigrationObjectType;
import net.locode.platform.migration.service.LegacyMigrationReader;
import net.locode.platform.migration.service.MigrationNativeAdapter;
import net.locode.platform.migration.service.MigrationPlanner;
import net.locode.platform.migration.service.MigrationProjection;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.*;

class MigrationIdentityControlTest {
    @Test void targetCollationEquivalentKeysArePreflightConflictsAndExplicitIgnoreUnblocksSibling() {
        var source = new EnumMap<LegacyMigrationReader.Table, JSONObject>(LegacyMigrationReader.Table.class);
        for (var table : LegacyMigrationReader.Table.values()) { source.put(table, JSONObject.of("status", "READY", "rows", List.of())); }
        source.put(LegacyMigrationReader.Table.CATALOG, JSONObject.of("status", "READY", "rows", List.of(
                JSONObject.of("catalogcode", "Status", "catalogname", "状态一", "catalogtype", "L"),
                JSONObject.of("catalogcode", "STATUS", "catalogname", "状态二", "catalogtype", "L"))));
        var targets = new EnumMap<MigrationObjectType, Map<String, JSONObject>>(MigrationObjectType.class);
        for (var type : MigrationObjectType.values()) { targets.put(type, Map.of()); }
        var adapter = Mockito.mock(MigrationNativeAdapter.class);
        Mockito.when(adapter.dictionaryIdentityToken(Mockito.anyString())).thenAnswer(c -> c.<String>getArgument(0).toLowerCase(Locale.ROOT));
        var plan = MigrationPlanner.plan(source, Map.of(), new JSONObject(), targets, adapter);
        Assertions.assertEquals(2, plan.records().stream().filter(r -> "PRIMARY_KEY_EQUIVALENT".equals(r.getString("problem"))).count());
        String mapId = MigrationProjection.mappingKey(MigrationObjectType.DICTIONARY, MigrationNativeAdapter.key("STATUS"));
        JSONObject ignored = JSONObject.of("data", JSONObject.of("disposition", "IGNORE", "targetKey", MigrationNativeAdapter.key("STATUS")));
        plan = MigrationPlanner.plan(source, Map.of(mapId, ignored), new JSONObject(), targets, adapter);
        Assertions.assertEquals(0, plan.records().stream().filter(r -> "PRIMARY_KEY_EQUIVALENT".equals(r.getString("problem"))).count());
        Mockito.when(adapter.dictionaryIdentityToken(Mockito.anyString())).thenAnswer(c -> c.getArgument(0));
        plan = MigrationPlanner.plan(source, Map.of(), new JSONObject(), targets, adapter);
        Assertions.assertEquals(0, plan.records().stream().filter(r -> "PRIMARY_KEY_EQUIVALENT".equals(r.getString("problem"))).count());
    }

    @Test void planningCatalogCacheEndsBeforeLaterChecksIncludingMissingCatalogs() {
        var dictionaries = Mockito.mock(net.locode.platform.resource.service.DictionaryManager.class);
        JdbcDataSource ds = new JdbcDataSource(); ds.setURL("jdbc:h2:mem:" + UUID.randomUUID());
        var adapter = new MigrationNativeAdapter(null, null, null, dictionaries, null, null, ds);
        try (var scope = adapter.planningScope()) {
            Assertions.assertNull(adapter.keyProblem(MigrationObjectType.DICTIONARY, MigrationNativeAdapter.key("C", "one"), new JSONObject()));
            Assertions.assertNull(adapter.keyProblem(MigrationObjectType.DICTIONARY, MigrationNativeAdapter.key("C", "two"), new JSONObject()));
            Mockito.verify(dictionaries, Mockito.times(1)).getDataCatalog("C");
        }
        var foreign = new net.locode.platform.resource.po.DataCatalog(); foreign.setCatalogCode("C"); foreign.setTopUnit("other-tenant");
        Mockito.when(dictionaries.getDataCatalog("C")).thenReturn(foreign);
        Assertions.assertEquals("PRIMARY_KEY_OCCUPIED", adapter.keyProblem(MigrationObjectType.DICTIONARY, MigrationNativeAdapter.key("C", "one"), new JSONObject()));
        Mockito.verify(dictionaries, Mockito.times(2)).getDataCatalog("C");
    }

    @Test void controlCommandsPersistAcrossInstancesAndRejectStaleConcurrentAndTerminalCommands() {
        JdbcDataSource ds = new JdbcDataSource(); ds.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1");
        MigrationTestStorage.create(ds);
        var control = new MigrationRunControl(ds); control.create("test-run");
        JSONObject first = control.command("test-run", "pause", "pause-1", 0, "admin", "RUNNING");
        Assertions.assertEquals("PAUSE", first.getString("desired"));
        Assertions.assertEquals(1, first.getIntValue("controlVersion"));
        Assertions.assertEquals(first, control.command("test-run", "pause", "pause-1", 0, "admin", "RUNNING"));
        Assertions.assertThrows(RuntimeException.class, () -> control.command("test-run", "stop", "stop-old", 0, "admin", "RUNNING"));
        Assertions.assertThrows(RuntimeException.class, () -> control.command("test-run", "stop", "pause-1", 1, "admin", "PAUSED"));
        var restarted = new MigrationRunControl(ds);
        Assertions.assertEquals("PAUSE", restarted.read("test-run").getString("desired"));
        restarted.command("test-run", "stop", "stop-1", 1, "admin", "PAUSED");
        restarted.finish("test-run");
        long version = restarted.read("test-run").getLongValue("controlVersion");
        Assertions.assertThrows(RuntimeException.class, () -> restarted.command("test-run", "resume", "resume-1", version, "admin", "PAUSED"));
    }
}
