package net.locode.installation;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class BootstrapSqlTest {
    @Test
    void preservesQuotedSemicolonsAndCompleteStoredProcedures() {
        List<String> statements = BootstrapSql.statements("""
                -- comment with semicolon ; must not execute
                SELECT 'a;b', 'it''s;ok';
                DELIMITER $$
                CREATE PROCEDURE example()
                BEGIN
                  SELECT 'data;value';
                  IF TRUE THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='stop;here'; END IF;
                END$$
                DELIMITER ;
                CALL example();
                """);
        assertEquals(3, statements.size());
        assertTrue(statements.get(0).contains("'a;b'"));
        assertTrue(statements.get(1).endsWith("END"));
        assertTrue(statements.get(1).contains("END IF;"));
        assertEquals("CALL example()", statements.get(2));
    }

    @Test
    void manifestLoadsOnlyReviewedStructureAndReferenceData() throws Exception {
        var manifest = BootstrapSql.manifest();
        assertEquals(8, manifest.getIntValue("mysqlMajor"));
        assertEquals(1, manifest.getIntValue("lowerCaseTableNames"));
        List<String> scripts = manifest.getJSONArray("scripts").toJavaList(String.class);
        assertEquals("db/bootstrap/createTables.sql", scripts.get(0));
        assertEquals(List.of("db/bootstrap/createTables.sql", "db/bootstrap/specialty-mysql.sql",
                "db/bootstrap/specialty-submission-mysql.sql"), scripts);
        for (String script : scripts) {
            assertFalse(script.contains("cleanup"));
            assertFalse(script.contains("initData"));
            assertFalse(BootstrapSql.statements(BootstrapSql.read(script)).isEmpty(), script);
        }
        String reference = BootstrapSql.read(manifest.getString("referenceData"));
        assertFalse(reference.toLowerCase().contains("insert into f_user_info"));
        assertFalse(reference.contains("$2a$"));
        assertTrue(reference.contains("f_file_library_info"));
    }

    @Test
    void vastbaseManifestIncludesAllCurrentTablesAndDurableImportSession() throws Exception {
        var manifest = BootstrapSql.manifest(new BootstrapDatabase("vastbase").manifest());
        String sql = BootstrapSql.read(manifest.getJSONArray("scripts").getString(0));
        var statements = BootstrapSql.statements(sql);
        assertEquals("db/bootstrap/specialty-submission-postgresql.sql",manifest.getJSONArray("scripts").getString(1));
        assertEquals(84, statements.stream().filter(value -> value.startsWith("CREATE TABLE ")).count());
        assertTrue(sql.contains("CREATE TABLE f_application_import_session"));
        assertTrue(sql.contains("CONTEXT_JSON text NOT NULL"));
        assertFalse(sql.contains("ENGINE="));
        assertFalse(sql.contains("UNIQUE KEY"));
    }

    @Test
    void incompleteSqlAndUnsafeResourcePathsAreRejected() {
        assertThrows(IllegalArgumentException.class, () -> BootstrapSql.statements("SELECT 'unterminated;"));
        assertThrows(IllegalArgumentException.class, () -> BootstrapSql.statements("SELECT 1"));
        assertThrows(IllegalArgumentException.class, () -> BootstrapSql.read("db/bootstrap/../private"));
    }
}
