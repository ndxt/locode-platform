package net.locode.platform.migration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dao.MigrationStoreDao;
import net.locode.platform.migration.dto.MigrationObjectType;
import net.locode.platform.migration.service.MigrationLegacyArchive;
import net.locode.platform.migration.service.MigrationPolicy;
import net.locode.platform.migration.service.MigrationProjection;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;

import java.util.UUID;

class MigrationArchiveTest {
    MigrationStoreDao store; MigrationLegacyArchive archive; JdbcTemplate jdbc;
    @BeforeEach void prepare() {
        JdbcDataSource ds = new JdbcDataSource(); ds.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1");
        store = MigrationTestStorage.create(ds); jdbc = new JdbcTemplate(ds);
        for (var kind : MigrationStoreDao.Kind.values()) {
            jdbc.execute("create table F_MIGRATION_" + kind + " (ID varchar(64) primary key, APPLICATION_ID varchar(32),TOP_UNIT varchar(32),PARENT_ID varchar(64),RECORD_KEY varchar(64),STATE varchar(32),VERSION bigint,PAYLOAD clob,CREATE_TIME timestamp,LAST_UPDATE_TIME timestamp)");
        }
        archive = new MigrationLegacyArchive(ds, store, new DataSourceTransactionManager(ds));
    }
    void insert(String table, String id, String state, JSONObject data) {
        jdbc.update("insert into F_MIGRATION_" + table + " values(?,?,?,null,?,?,7,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)", id, MigrationPolicy.APPLICATION, MigrationPolicy.TENANT, id, state, data.toJSONString());
    }
    @Test void verifiedArchivePreservesBaselinesRekeysMappingsAndSurvivesObsoleteTableRemoval() {
        insert("CONFIGURATION", MigrationPolicy.APPLICATION, "READY", JSONObject.of("roots", JSONObject.of("old-root", "native-root")));
        insert("MAPPING", "old-hash", "SYNCED", JSONObject.of("objectType", "USER", "sourceKey", "old-user", "targetKey", "target-user", "sourceBaseline", JSONObject.of("userName", "原值")));
        insert("COMPARISON", "old-comparison", "READY", new JSONObject());
        Assertions.assertEquals(1, archive.archive().getIntValue("F_MIGRATION_MAPPING"));
        for (var kind : MigrationStoreDao.Kind.values()) { jdbc.execute("drop table F_MIGRATION_" + kind); }
        Assertions.assertEquals(1, archive.archive().getIntValue("F_MIGRATION_MAPPING"));
        JSONObject mapping = store.read(MigrationStoreDao.Kind.MAPPING, MigrationProjection.mappingKey(MigrationObjectType.USER, "old-user"));
        Assertions.assertEquals(7, mapping.getLongValue("version"));
        Assertions.assertEquals("原值", mapping.getJSONObject("data").getJSONObject("sourceBaseline").getString("userName"));
        Assertions.assertEquals("STALE", store.read(MigrationStoreDao.Kind.COMPARISON, "old-comparison").getString("state"));
        Assertions.assertEquals("old-hash", store.archive(MigrationLegacyArchive.ARCHIVE_KEY).getJSONObject("tables").getJSONArray("MAPPING").getJSONObject(0).getString("ID"));
    }
    @Test void activeTasksPreventArchivalAndLeaveNoPartialState() {
        insert("RUN", "active", "RUNNING", new JSONObject());
        Assertions.assertThrows(RuntimeException.class, archive::archive);
        Assertions.assertNull(store.archive(MigrationLegacyArchive.ARCHIVE_KEY));
        Assertions.assertTrue(store.list(MigrationStoreDao.Kind.RUN, null).isEmpty());
    }
}
