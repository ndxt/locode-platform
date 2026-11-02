package net.locode.platform.file.dao;

import jakarta.persistence.Column;
import net.locode.platform.file.po.FileInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.UUID;

class FileInfoLatestOrderingH2Test {
    private SingleConnectionDataSource database;
    private JdbcTemplate jdbc;
    private FileInfoDao files;

    @BeforeEach
    void setup() {
        database = new SingleConnectionDataSource("jdbc:h2:mem:latest_file_" + UUID.randomUUID()
                + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE", "sa", "", true);
        jdbc = new JdbcTemplate(database);
        files = new FileInfoDao();
        files.setDataSource(database);
        List<String> columns = new ArrayList<>();
        for (Field field : FileInfo.class.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class);
            if (column == null) continue;
            String type = Date.class.isAssignableFrom(field.getType()) ? "TIMESTAMP"
                    : Number.class.isAssignableFrom(field.getType()) ? "BIGINT" : "VARCHAR(1024)";
            columns.add(column.name() + " " + type);
        }
        jdbc.execute("create table F_file_info(" + String.join(",", columns) + ",primary key(file_id))");
    }

    @AfterEach
    void close() {
        database.destroy();
    }

    @Test
    void latestUsesUploadTimeAndAStableAscendingIdForEqualTimes() {
        insert("old", "2026-10-28 08:00:00");
        insert("b", "2026-10-29 08:00:00");
        insert("a", "2026-10-29 08:00:00");

        Assertions.assertEquals("a", files.getLaseVersionFile("lib", "folder", "asset.txt").getFileId());
        jdbc.update("update F_file_info set create_time='2026-10-29 09:00:00' where file_id='b'");
        Assertions.assertEquals("b", files.getLaseVersionFile("lib", "folder", "asset.txt").getFileId());
    }

    private void insert(String id, String time) {
        jdbc.update("insert into F_file_info(file_id,library_id,folder_id,file_name,create_time) values(?,?,?,?,?)",
                id, "lib", "folder", "asset.txt", java.sql.Timestamp.valueOf(time));
    }
}
