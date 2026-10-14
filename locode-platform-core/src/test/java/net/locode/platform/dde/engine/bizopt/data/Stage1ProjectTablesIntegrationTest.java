package net.locode.platform.dde.engine.bizopt.data;

import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** M1.1/M1.4 项目治理表模板在专用 test 库的建表和清理验收。 */
@Tag("middle-platform")
class Stage1ProjectTablesIntegrationTest extends DdeMysqlIntegrationTestBase {

    private static final List<String> TABLES = List.of(
        "dmp_sync_run", "dmp_sync_batch", "dmp_sync_checkpoint", "dmp_meta_database",
        "dmp_meta_table", "dmp_meta_column", "dmp_meta_relation", "dmp_meta_sync_run",
        "dmp_meta_diff", "dmp_ddl_plan");

    @AfterEach
    void cleanupTables() {
        for (String table : TABLES) dropTableIfExists(table);
    }

    @Test
    void projectSchemaTemplateCreatesAllGovernanceTables() throws Exception {
        executeScript(Path.of("..", "locode-platform-core/src/test/resources/dde/integration/sql/stage1-project-tables.sql"));
        assertEquals(TABLES.size(), countTables());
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
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             Statement statement = conn.createStatement()) {
            for (String sql : statements) statement.execute(sql);
            conn.commit();
        }
    }

    private int countTables() throws Exception {
        String placeholders = String.join(",", TABLES.stream().map(value -> "?").toList());
        try (Connection conn = AbstractDBConnectPools.getDbcpConnect(dataService());
             PreparedStatement statement = conn.prepareStatement(
                 "select count(*) from information_schema.tables where table_schema=database()"
                     + " and table_name in (" + placeholders + ")")) {
            for (int i = 0; i < TABLES.size(); i++) statement.setString(i + 1, TABLES.get(i));
            try (ResultSet result = statement.executeQuery()) {
                result.next();
                return result.getInt(1);
            }
        }
    }
}
