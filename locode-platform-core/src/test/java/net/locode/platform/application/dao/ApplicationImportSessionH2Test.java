package net.locode.platform.application.dao;

import com.alibaba.fastjson2.JSONObject;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import net.locode.platform.application.po.ApplicationImportSession;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.UUID;

class ApplicationImportSessionH2Test {
    @Test
    void frozenSourcePlansAndUnresolvedOperationSurviveNewDaoAndCasRollback() {
        DriverManagerDataSource database = new DriverManagerDataSource("jdbc:h2:mem:import_session_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        JdbcTemplate jdbc = new JdbcTemplate(database); List<String> columns = new ArrayList<>();
        for (Field field : ApplicationImportSession.class.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) continue;
            String type = field.getType() == JSONObject.class ? "clob" : field.getType() == Long.class ? "bigint" : field.getType() == Date.class ? "timestamp" : "varchar(2000)";
            columns.add(column.name() + " " + type + (field.isAnnotationPresent(Id.class) ? " primary key" : ""));
        }
        jdbc.execute("create table F_APPLICATION_IMPORT_SESSION (" + String.join(",", columns) + ")");
        jdbc.execute("create unique index UK_IMPORT_SESSION_KEY on F_APPLICATION_IMPORT_SESSION(APPLICATION_ID,PROJECT_IDENTITY,CREATOR,IDEMPOTENCY_KEY)");
        ApplicationImportSessionDao dao = new ApplicationImportSessionDao(); dao.setDataSource(database);
        ApplicationImportSession source = row(); dao.saveNewObject(source);
        ApplicationImportSessionDao restarted = new ApplicationImportSessionDao(); restarted.setDataSource(database);
        ApplicationImportSession read = restarted.findByKey("app", "A".repeat(22), "developer", "original-key");
        Assertions.assertEquals("source-digest", read.getContentDigest()); Assertions.assertEquals("source-archive", read.getArtifactKey());
        Assertions.assertEquals("frozen-plan", read.getPlanJson().getJSONObject("design").getString("planId"));
        Assertions.assertEquals("unknown-original-operation", read.getContextJson().getString("activeOperationId"));
        Assertions.assertNull(restarted.findByKey("app", "B".repeat(22), "developer", "original-key"));
        Assertions.assertNull(restarted.findByKey("app", "A".repeat(22), "another-user", "original-key"));
        TransactionTemplate tx = new TransactionTemplate(new DataSourceTransactionManager(database));
        Assertions.assertThrows(IllegalStateException.class, () -> tx.execute(status -> {
            ApplicationImportSession locked = restarted.lock(source.getSessionId()); locked.setSessionState("WAITING_PUBLICATION");
            Assertions.assertEquals(1, restarted.advance(locked, 0L)); throw new IllegalStateException("Synthetic rollback after state update");
        }));
        Assertions.assertEquals(0L, restarted.getObjectById(source.getSessionId()).getSessionRevision());
        read.setSessionState("WAITING_PUBLICATION"); Assertions.assertEquals(1, restarted.advance(read, 0L)); Assertions.assertEquals(0, restarted.advance(read, 0L));
        Assertions.assertEquals(1L, restarted.getObjectById(source.getSessionId()).getSessionRevision());
        Assertions.assertThrows(RuntimeException.class, () -> dao.saveNewObject(row()));
    }

    private ApplicationImportSession row() {
        ApplicationImportSession value = new ApplicationImportSession(); value.setSessionId(com.centit.support.algorithm.UuidOpt.getUuidAsString22());
        value.setTopUnit("tenant"); value.setApplicationId("app"); value.setProjectIdentity("A".repeat(22)); value.setCreator("developer"); value.setIdempotencyKey("original-key");
        value.setRequestFingerprint("request-digest"); value.setSessionState("SOURCE_FROZEN"); value.setSessionRevision(0L); value.setContentDigest("source-digest"); value.setArtifactKey("source-archive");
        value.setContextJson(JSONObject.of("activeOperationId", "unknown-original-operation", "selection", JSONObject.of("mode", "ALL")));
        value.setPlanJson(JSONObject.of("design", JSONObject.of("planId", "frozen-plan", "originalRevision", "13"))); value.setResultJson(new JSONObject());
        value.setCreateTime(new Date()); value.setLastUpdateTime(new Date()); return value;
    }
}
