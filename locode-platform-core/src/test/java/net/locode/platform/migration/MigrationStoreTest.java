package net.locode.platform.migration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dao.MigrationStoreDao;
import net.locode.platform.migration.service.MigrationPolicy;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Assertions;
import org.springframework.core.io.FileSystemResource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;

class MigrationStoreTest {
    private MigrationStoreDao store;
    private TransactionTemplate tx;
    private JdbcDataSource source; private MigrationTestStorage.Fixture fixture;
    @BeforeEach void prepare() {
        source = new JdbcDataSource();
        source.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1");
        fixture = MigrationTestStorage.fixture(source); store = fixture.store(); tx = new TransactionTemplate(new DataSourceTransactionManager(source));
    }
    @Test void readOnlySnapshotNeverTakesTenantWriteLockOrAllowsPersistence() {
        var repository = org.mockito.Mockito.mock(net.locode.platform.migration.dao.MigrationFileRepository.class);
        var reader = new MigrationStoreDao(repository, fixture.jobs());
        var readTx = new TransactionTemplate(new DataSourceTransactionManager(source)); readTx.setReadOnly(true);
        readTx.executeWithoutResult(status -> {
            Assertions.assertNull(reader.read(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION));
            Assertions.assertTrue(reader.list(MigrationStoreDao.Kind.MAPPING, null).isEmpty());
            Assertions.assertThrows(RuntimeException.class, () -> reader.insert(MigrationStoreDao.Kind.MAPPING, "new", null, "new", "BOUND", new JSONObject()));
        });
        org.mockito.Mockito.verify(repository, org.mockito.Mockito.never()).lockTenant();
        org.mockito.Mockito.verify(repository, org.mockito.Mockito.never()).write(org.mockito.Mockito.any());
    }
    @Test void mappingKeysAreUniqueAndWritesRollBackTogether() {
        Assertions.assertThrows(RuntimeException.class, () -> tx.execute(status -> {
            tx.executeWithoutResult(inner -> store.insert(MigrationStoreDao.Kind.MAPPING, "one", null, "same", "BOUND", JSONObject.of("value", 1)));
            tx.executeWithoutResult(inner -> store.insert(MigrationStoreDao.Kind.MAPPING, "two", null, "same", "BOUND", JSONObject.of("value", 2)));
            return null;
        }));
        Assertions.assertNull(store.read(MigrationStoreDao.Kind.MAPPING, "one"));
    }
    @Test void staleVersionCannotOverwriteNewDecision() {
        tx.executeWithoutResult(inner -> store.insert(MigrationStoreDao.Kind.MAPPING, "one", null, "one", "BOUND", JSONObject.of("value", 1)));
        JSONObject first = store.read(MigrationStoreDao.Kind.MAPPING, "one");
        tx.executeWithoutResult(status -> store.update(MigrationStoreDao.Kind.MAPPING, first, "CONFIRMED", JSONObject.of("value", 2)));
        Assertions.assertThrows(RuntimeException.class, () -> tx.executeWithoutResult(status -> store.update(MigrationStoreDao.Kind.MAPPING, first, "BOUND", JSONObject.of("value", 3))));
        Assertions.assertEquals(2, store.read(MigrationStoreDao.Kind.MAPPING, "one").getJSONObject("data").getIntValue("value"));
    }
    @Test void configurationLockRequiresExplicitSetup() {
        Assertions.assertThrows(RuntimeException.class, () -> tx.execute(status -> store.lockConfiguration()));
        tx.executeWithoutResult(inner -> store.insert(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION, null, MigrationPolicy.APPLICATION, "READY", JSONObject.of("roots", new JSONObject())));
        Assertions.assertEquals(MigrationPolicy.APPLICATION, tx.execute(status -> store.lockConfiguration()).getString("id"));
    }
    @Test void platformRecordsSurviveManagerRecreation() {
        tx.executeWithoutResult(inner -> store.insert(MigrationStoreDao.Kind.RUN, "run", null, "idem", "RUNNING", JSONObject.of("completed", 2)));
        Assertions.assertEquals("RUNNING", store.read(MigrationStoreDao.Kind.RUN, "run").getString("state"));
        Assertions.assertEquals(2, store.list(MigrationStoreDao.Kind.RUN, null).get(0).getJSONObject("data").getIntValue("completed"));
    }
    @Test void fileFailureRollsBackNativeWriteAndKeepsReadablePreviousHead() throws Exception {
        var jdbc = new org.springframework.jdbc.core.JdbcTemplate(source);
        jdbc.execute("create table test_native_value(id varchar(32) primary key)");
        tx.executeWithoutResult(status -> store.insert(MigrationStoreDao.Kind.MAPPING, "old", null, "old", "SYNCED", JSONObject.of("value", 1)));
        org.mockito.Mockito.when(fixture.files().saveFile(org.mockito.Mockito.anyString(), org.mockito.Mockito.any(java.io.InputStream.class))).thenThrow(new java.io.IOException("disk full"));
        Assertions.assertThrows(org.springframework.dao.DataAccessResourceFailureException.class, () -> tx.executeWithoutResult(status -> {
            jdbc.update("insert into test_native_value values ('new')");
            store.insert(MigrationStoreDao.Kind.MAPPING, "new", null, "new", "SYNCED", JSONObject.of("value", 2));
        }));
        Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from test_native_value", Integer.class));
        var recreated = new MigrationStoreDao(new net.locode.platform.migration.dao.MigrationFileRepository(source, fixture.files(), fixture.metadata()), fixture.jobs());
        Assertions.assertNull(recreated.read(MigrationStoreDao.Kind.MAPPING, "new"));
        Assertions.assertEquals(1, recreated.read(MigrationStoreDao.Kind.MAPPING, "old").getJSONObject("data").getIntValue("value"));
    }

    @Test void batchReadsAndWritesDoNotLoadUnrelatedHistoricalPartitions() throws Exception {
        for (int i = 0; i < 12; i++) {
            final String batch = "batch-" + i;
            tx.executeWithoutResult(status -> store.insert(MigrationStoreDao.Kind.COMPARISON_ITEM, batch + "-item", batch, batch + "-item", "NEW", JSONObject.of("value", batch)));
        }
        org.mockito.Mockito.clearInvocations(fixture.files());
        Assertions.assertEquals(1, store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, "batch-11").size());
        org.mockito.Mockito.verify(fixture.files(), org.mockito.Mockito.times(2)).loadFileStream(org.mockito.Mockito.any()); // head + requested batch
        org.mockito.Mockito.clearInvocations(fixture.files());
        Assertions.assertNull(store.read(MigrationStoreDao.Kind.COMPARISON_ITEM, "absent", "batch-11"));
        org.mockito.Mockito.verify(fixture.files(), org.mockito.Mockito.times(2)).loadFileStream(org.mockito.Mockito.any());
        org.mockito.Mockito.clearInvocations(fixture.files());
        tx.executeWithoutResult(status -> store.insert(MigrationStoreDao.Kind.COMPARISON_ITEM, "new-item", "new-batch", "new-item", "NEW", new JSONObject()));
        org.mockito.Mockito.verify(fixture.files(), org.mockito.Mockito.times(1)).loadFileStream(org.mockito.Mockito.any()); // only head, never old batches
        org.mockito.Mockito.clearInvocations(fixture.files());
        tx.executeWithoutResult(status -> {
            JSONObject item = store.read(MigrationStoreDao.Kind.COMPARISON_ITEM, "batch-11-item", "batch-11");
            store.update(MigrationStoreDao.Kind.COMPARISON_ITEM, item, "EQUAL", item.getJSONObject("data"));
        });
        org.mockito.Mockito.verify(fixture.files(), org.mockito.Mockito.times(2)).loadFileStream(org.mockito.Mockito.any());
        Assertions.assertEquals(13, store.list(MigrationStoreDao.Kind.COMPARISON_ITEM, null).size(), "explicit history queries remain available");
    }

}
