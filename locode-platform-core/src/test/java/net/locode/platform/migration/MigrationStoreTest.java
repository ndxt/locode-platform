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
    @BeforeEach void prepare() {
        JdbcDataSource source = new JdbcDataSource();
        source.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1");
        new ResourceDatabasePopulator(new FileSystemResource("../document/platform/sql/migration/20260922-basic-data-migration.sql")).execute(source);
        store = new MigrationStoreDao(source); tx = new TransactionTemplate(new DataSourceTransactionManager(source));
    }
    @Test void mappingKeysAreUniqueAndWritesRollBackTogether() {
        Assertions.assertThrows(RuntimeException.class, () -> tx.execute(status -> {
            store.insert(MigrationStoreDao.Kind.MAPPING, "one", null, "same", "BOUND", JSONObject.of("value", 1));
            store.insert(MigrationStoreDao.Kind.MAPPING, "two", null, "same", "BOUND", JSONObject.of("value", 2));
            return null;
        }));
        Assertions.assertNull(store.read(MigrationStoreDao.Kind.MAPPING, "one"));
    }
    @Test void staleVersionCannotOverwriteNewDecision() {
        store.insert(MigrationStoreDao.Kind.MAPPING, "one", null, "one", "BOUND", JSONObject.of("value", 1));
        JSONObject first = store.read(MigrationStoreDao.Kind.MAPPING, "one");
        store.update(MigrationStoreDao.Kind.MAPPING, first, "CONFIRMED", JSONObject.of("value", 2));
        Assertions.assertThrows(RuntimeException.class, () -> store.update(MigrationStoreDao.Kind.MAPPING, first, "BOUND", JSONObject.of("value", 3)));
        Assertions.assertEquals(2, store.read(MigrationStoreDao.Kind.MAPPING, "one").getJSONObject("data").getIntValue("value"));
    }
    @Test void configurationLockRequiresExplicitSetup() {
        Assertions.assertThrows(RuntimeException.class, () -> tx.execute(status -> store.lockConfiguration()));
        store.insert(MigrationStoreDao.Kind.CONFIGURATION, MigrationPolicy.APPLICATION, null, MigrationPolicy.APPLICATION, "READY", JSONObject.of("roots", new JSONObject()));
        Assertions.assertEquals(MigrationPolicy.APPLICATION, tx.execute(status -> store.lockConfiguration()).getString("id"));
    }
    @Test void platformRecordsSurviveManagerRecreation() {
        store.insert(MigrationStoreDao.Kind.RUN, "run", null, "idem", "RUNNING", JSONObject.of("completed", 2));
        Assertions.assertEquals("RUNNING", store.read(MigrationStoreDao.Kind.RUN, "run").getString("state"));
        Assertions.assertEquals(2, store.list(MigrationStoreDao.Kind.RUN, null).get(0).getJSONObject("data").getIntValue("completed"));
    }
}
