package net.locode.platform.resource.service.impl;

import com.centit.support.database.metadata.JdbcMetadata;
import com.centit.support.database.metadata.SimpleTableInfo;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

class MetaDataManagerH2MetadataTest {

    @Test
    void appendsH2BaseTablesWithoutDuplicatingFutureJdbcMetadataResults() throws Exception {
        try (Connection connection = DriverManager.getConnection(
                "jdbc:h2:mem:locode_h2_metadata;DB_CLOSE_DELAY=-1", "sa", "");
             Statement statement = connection.createStatement()) {
            statement.execute("create table TODO_MEETING "
                    + "(MEETING_ID bigint primary key, MEETING_NAME varchar(20) not null)");
            statement.execute("create table OUT_OF_SCOPE (ID bigint primary key)");

            JdbcMetadata jdbcMetadata = new JdbcMetadata();
            jdbcMetadata.setDBConfig(connection);
            List<SimpleTableInfo> tables = jdbcMetadata.listTables(
                    true, new String[]{"TODO_MEETING"});

            ReflectionTestUtils.invokeMethod(
                    new MetaDataManagerImpl(), "appendBaseTables",
                    jdbcMetadata, connection, tables, true, new String[]{"TODO_MEETING"});

            assertEquals(1, tables.size());
            SimpleTableInfo table = tables.get(0);
            assertEquals("TODO_MEETING", table.getTableName());
            assertEquals("T", table.getTableType());
            assertNotNull(table.getColumns());
            assertEquals(2, table.getColumns().size());
            assertNotNull(table.findFieldByColumn("MEETING_ID"));
            assertNotNull(table.findFieldByColumn("MEETING_NAME"));
        }
    }
}
