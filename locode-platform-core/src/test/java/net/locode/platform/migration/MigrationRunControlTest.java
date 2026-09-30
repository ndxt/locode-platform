package net.locode.platform.migration;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.migration.dao.MigrationRunControl;
import net.locode.platform.migration.service.MigrationFingerprint;
import net.locode.platform.migration.service.MigrationPolicy;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.UUID;

class MigrationRunControlTest {
    JdbcTemplate jdbc; MigrationRunControl controls; TransactionTemplate tx;
    @BeforeEach void prepare() {
        JdbcDataSource ds = new JdbcDataSource();
        ds.setURL("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1");
        MigrationTestStorage.createJobTable(ds);
        jdbc = new JdbcTemplate(ds); controls = new MigrationRunControl(ds);
        tx = new TransactionTemplate(new DataSourceTransactionManager(ds));
    }
    @Test void controlCreationSuppliesBusinessDateOnStrictExistingSchema() {
        java.sql.Date before = new java.sql.Date(System.currentTimeMillis());
        tx.executeWithoutResult(status -> controls.create("test-run"));
        var row = jdbc.queryForMap("select * from F_DDE_JOB_RUN");
        Assertions.assertEquals(before.toLocalDate(), ((java.sql.Date) row.get("BUSINESS_DATE")).toLocalDate());
        Assertions.assertEquals(MigrationPolicy.TENANT, row.get("TOP_UNIT"));
        Assertions.assertEquals(MigrationPolicy.APPLICATION, row.get("APPLICATION_ID"));
        Assertions.assertEquals("RUNNING", row.get("JOB_STATE"), "control rows must never enter the agent's pending queue");
        Assertions.assertEquals(MigrationFingerprint.of(List.of("migration-job", "test-run")).substring(0, 32), row.get("PARENT_RUN_ID"));
        JSONObject body = controls.read("test-run");
        Assertions.assertEquals("tenant-migration", body.getString("executorType"));
        Assertions.assertEquals("CONTROL", body.getString("kind"));
        Assertions.assertEquals(0, body.getLongValue("controlVersion"));
        JSONObject paused = controls.command("test-run", "pause", "pause-once", 0, "admin", "RUNNING");
        Assertions.assertEquals("PAUSE", paused.getString("desired"));
        Assertions.assertEquals(1, controls.command("test-run", "pause", "pause-once", 0, "admin", "RUNNING").getLongValue("controlVersion"));
    }
    @Test void failedStartupDoesNotLeaveAnOrphanControlRow() {
        Assertions.assertThrows(IllegalStateException.class, () -> tx.executeWithoutResult(status -> {
            controls.create("rolled-back");
            throw new IllegalStateException("failure after control creation");
        }));
        Assertions.assertNull(controls.read("rolled-back"));
        Assertions.assertEquals(0, jdbc.queryForObject("select count(*) from F_DDE_JOB_RUN", Integer.class));
        Assertions.assertDoesNotThrow(() -> tx.executeWithoutResult(status -> controls.create("rolled-back")));
    }
}
