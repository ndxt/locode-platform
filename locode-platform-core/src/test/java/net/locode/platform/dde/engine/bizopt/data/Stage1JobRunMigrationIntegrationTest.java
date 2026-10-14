package net.locode.platform.dde.engine.bizopt.data;

import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** M1.0 在专用 test 库验证 f_dde_job_run 建表、升级和重复执行。 */
@Tag("middle-platform")
class Stage1JobRunMigrationIntegrationTest extends DdeMysqlIntegrationTestBase {

    @AfterEach
    void cleanupJobRunTable() {
        dropTableIfExists("f_dde_job_run");
    }

    @Test
    void createAndUpgradeScriptsAreRepeatable() throws Exception {
        executeScript(Path.of("..", "locode-background-apis/deploy/sql/p8_create_f_dde_job_run.sql"));
        executeScript(Path.of("..", "locode-background-apis/deploy/sql/p8_upgrade_f_dde_job_run.sql"));
        executeScript(Path.of("..", "locode-background-apis/deploy/sql/p8_upgrade_f_dde_job_run.sql"));

        assertEquals(1, countColumn("DEDUPE_KEY"));
        assertEquals(1, countColumn("PROGRESS_VERSION"));
        assertEquals(1, countIndex("uk_dedupe_key"));
    }

    private void executeScript(Path path) throws Exception {
        String content = Files.readString(path);
        List<String> statements = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        for (String line : content.split("\\R")) {
            String trimmed = line.trim();
            if (trimmed.startsWith("--") || trimmed.isEmpty()) continue;
            current.append(line).append('\n');
            if (trimmed.endsWith(";")) {
                statements.add(current.substring(0, current.length() - 1));
                current.setLength(0);
            }
        }
        if (current.length() > 0) statements.add(current.toString());
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             Statement statement = conn.createStatement()) {
            for (String sql : statements) {
                if (!sql.isBlank()) statement.execute(sql);
            }
            conn.commit();
        }
    }

    private int countColumn(String columnName) throws SQLException {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             java.sql.PreparedStatement statement = conn.prepareStatement(
                 "select count(*) from information_schema.columns where table_schema=database()"
                     + " and table_name='f_dde_job_run' and column_name=?")) {
            statement.setString(1, columnName);
            try (ResultSet result = statement.executeQuery()) {
                result.next();
                return result.getInt(1);
            }
        }
    }

    private int countIndex(String indexName) throws SQLException {
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             java.sql.PreparedStatement statement = conn.prepareStatement(
                 "select count(*) from information_schema.statistics where table_schema=database()"
                     + " and table_name='f_dde_job_run' and index_name=?")) {
            statement.setString(1, indexName);
            try (ResultSet result = statement.executeQuery()) {
                result.next();
                return result.getInt(1);
            }
        }
    }
}
