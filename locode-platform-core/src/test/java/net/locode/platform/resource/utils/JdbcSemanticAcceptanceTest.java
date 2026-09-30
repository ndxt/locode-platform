package net.locode.platform.resource.utils;

import com.alibaba.fastjson2.JSONObject;
import org.h2.api.Trigger;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;

/** Isolated native semantics, never a substitute for the fixed Agent-generated task. */
class JdbcSemanticAcceptanceTest {
    @Test
    void checkUniqueNullLengthAndUpdateFailuresNeedActualExecutionEvidence() throws Exception {
        try (Connection connection = DriverManager.getConnection("jdbc:h2:mem:semantic_constraints");
             Statement statement = connection.createStatement()) {
            statement.execute("create table SAMPLE (ID int primary key, CODE varchar(8) unique not null, "
                    + "QTY decimal(12,2) not null check(QTY > 0 and QTY = floor(QTY)), "
                    + "STATUS varchar(16) default 'draft', OPTIONAL_VALUE varchar(16))");
            JSONObject structure = JdbcTableVerification.read(connection, "PUBLIC", "SAMPLE");
            Assertions.assertTrue(structure.getJSONArray("unverified")
                    .contains("check constraints, triggers and runtime behavior"));
            Assertions.assertEquals(1, statement.executeUpdate("insert into SAMPLE(ID,CODE,QTY) values(1,'stable',2)"));
            for (String quantity : new String[]{"0", "-1", "1.5", "null"}) {
                Assertions.assertThrows(SQLException.class, () -> statement.executeUpdate(
                        "insert into SAMPLE(ID,CODE,QTY) values(2,'other'," + quantity + ")"));
                Assertions.assertThrows(SQLException.class, () -> statement.executeUpdate(
                        "update SAMPLE set QTY=" + quantity + " where ID=1"));
            }
            Assertions.assertThrows(SQLException.class, () -> statement.executeUpdate(
                    "insert into SAMPLE(ID,CODE,QTY) values(2,'stable',1)"));
            Assertions.assertThrows(SQLException.class, () -> statement.executeUpdate(
                    "insert into SAMPLE(ID,CODE,QTY) values(2,'too-long-value',1)"));
            try (ResultSet rows = statement.executeQuery("select * from SAMPLE")) {
                Assertions.assertTrue(rows.next());
                Assertions.assertEquals(1, rows.getInt("ID"));
                Assertions.assertEquals(2, rows.getInt("QTY"));
                Assertions.assertEquals("draft", rows.getString("STATUS"));
                Assertions.assertNull(rows.getString("OPTIONAL_VALUE"));
                Assertions.assertFalse(rows.next(), "Rejected operations must not produce another row");
            }
            Assertions.assertEquals(structure, JdbcTableVerification.read(connection, "PUBLIC", "SAMPLE"),
                    "Unchanged metadata alone cannot tell whether runtime constraints were exercised");
        }
    }

    @Test
    void integerStorageDoesNotProveFractionalInputRejection() throws Exception {
        try (Connection connection = DriverManager.getConnection("jdbc:h2:mem:semantic_integer");
             Statement statement = connection.createStatement()) {
            statement.execute("create table SAMPLE (ID int primary key, QTY int not null)");
            JSONObject structure = JdbcTableVerification.read(connection, "PUBLIC", "SAMPLE");
            Assertions.assertTrue(structure.getJSONArray("unverified")
                    .contains("check constraints, triggers and runtime behavior"));
            Assertions.assertEquals(1, statement.executeUpdate("insert into SAMPLE values(1,1.5)"));
            try (ResultSet rows = statement.executeQuery("select QTY from SAMPLE where ID=1")) {
                Assertions.assertTrue(rows.next());
                Assertions.assertEquals(2, rows.getInt(1), "Native integer conversion is not application validation");
            }
        }
    }

    @Test
    void triggerBehaviorRemainsUnknownInStructureAndNeedsIndependentRowReadback() throws Exception {
        try (Connection connection = DriverManager.getConnection("jdbc:h2:mem:semantic_trigger");
             Statement statement = connection.createStatement()) {
            statement.execute("create table SAMPLE (ID int primary key, STATUS varchar(16) default 'draft')");
            JSONObject before = JdbcTableVerification.read(connection, "PUBLIC", "SAMPLE");
            statement.execute("create trigger SAMPLE_STATUS before insert on SAMPLE for each row call "
                    + "'net.locode.platform.resource.utils.JdbcSemanticAcceptanceTest$StatusTrigger'");
            JSONObject after = JdbcTableVerification.read(connection, "PUBLIC", "SAMPLE");
            Assertions.assertEquals(before, after, "Trigger behavior is deliberately outside JDBC structure coverage");
            statement.executeUpdate("insert into SAMPLE(ID) values(1)");
            try (ResultSet rows = statement.executeQuery("select STATUS from SAMPLE where ID=1")) {
                Assertions.assertTrue(rows.next());
                Assertions.assertEquals("pending", rows.getString(1));
            }
            Assertions.assertTrue(after.getJSONArray("unverified")
                    .contains("check constraints, triggers and runtime behavior"));
        }
    }

    public static class StatusTrigger implements Trigger {
        @Override
        public void fire(Connection connection, Object[] oldRow, Object[] newRow) {
            newRow[1] = "pending";
        }
    }
}
