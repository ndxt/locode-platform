package net.locode.platform.file.dao;

import jakarta.persistence.Column;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.service.impl.FileManagerImpl;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.test.util.ReflectionTestUtils;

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
            if ("file_name".equals(column.name())) type = "VARCHAR_IGNORECASE(200)";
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
        insert("old", "asset.txt", "2026-10-28 08:00:00");
        insert("b", "asset.txt", "2026-10-29 08:00:00");
        insert("a", "asset.txt", "2026-10-29 08:00:00");
        insert("different-case", "Asset.txt", "2026-10-29 09:00:00");

        Assertions.assertEquals("a", files.getLaseVersionFile("lib", "folder", "asset.txt").getFileId());
        reupload("old", "2026-10-29 08:00:00.001");
        Assertions.assertEquals("old", files.getLaseVersionFile("lib", "folder", "asset.txt").getFileId());
        reupload("a", "2026-10-29 08:00:00.002");
        Assertions.assertEquals("a", files.getLaseVersionFile("lib", "folder", "asset.txt").getFileId());
    }

    @Test
    void reuploadKeepsOriginalIdentityAndBecomesLatestEvenWhenTheClockHasNotAdvanced() {
        FileManagerImpl manager = new FileManagerImpl();
        ReflectionTestUtils.setField(manager, "fileInfoDao", files);
        FileInfo versionA = upload("asset.txt", "hash-a", "first-uploader");
        versionA.setFileDesc("original");
        versionA.setFileUnit("original-unit");
        versionA.setDownloadTimes(12L);
        versionA.setPreviewFileMd5("cached-preview");
        Assertions.assertTrue(manager.saveUploadedFileInfo(versionA));
        FileInfo versionB = upload("asset.txt", "hash-b", "second-uploader");
        Assertions.assertTrue(manager.saveUploadedFileInfo(versionB));
        Assertions.assertEquals(versionB.getFileId(), files.getLaseVersionFile("lib", "folder", "asset.txt").getFileId());

        Date nextMillisecond = new Date(System.currentTimeMillis() + 10_000);
        jdbc.update("update F_file_info set last_update_time=? where file_id=?", nextMillisecond, versionB.getFileId());
        FileInfo repeated = upload("asset.txt", "hash-a", "second-uploader");
        repeated.setFileDesc("updated");
        repeated.setFileUnit("other-unit");
        Assertions.assertFalse(manager.saveUploadedFileInfo(repeated));
        Assertions.assertEquals(versionA.getFileId(), repeated.getFileId());
        Assertions.assertEquals(2, files.listFileVersions("lib", "folder", "asset.txt").size());

        FileInfo latest = files.getLaseVersionFile("lib", "folder", "asset.txt");
        Assertions.assertEquals(versionA.getFileId(), latest.getFileId());
        Assertions.assertEquals(new Date(nextMillisecond.getTime() + 1), latest.getLastUpdateTime());
        Assertions.assertEquals("second-uploader", latest.getLastUpdator());
        Assertions.assertEquals("first-uploader", latest.getFileOwner());
        Assertions.assertEquals("original-unit", latest.getFileUnit());
        Assertions.assertEquals("updated", latest.getFileDesc());
        Assertions.assertEquals(12L, latest.getDownloadTimes());
        Assertions.assertEquals("cached-preview", latest.getPreviewFileMd5());

        FileInfo caseVariant = upload("Asset.txt", "hash-a", "second-uploader");
        Assertions.assertTrue(manager.saveUploadedFileInfo(caseVariant));
        Assertions.assertNotEquals(versionA.getFileId(), caseVariant.getFileId());
    }

    @Test
    void sameContentGetsSeparateIdsForDifferentNamesOrFolders() {
        FileManagerImpl manager = new FileManagerImpl();
        ReflectionTestUtils.setField(manager, "fileInfoDao", files);
        FileInfo original = upload("asset.txt", "hash-a", "uploader");
        FileInfo otherName = upload("copy.txt", "hash-a", "uploader");
        FileInfo otherFolder = upload("asset.txt", "hash-a", "uploader");
        otherFolder.setFolderId("another-folder");

        Assertions.assertTrue(manager.saveUploadedFileInfo(original));
        Assertions.assertTrue(manager.saveUploadedFileInfo(otherName));
        Assertions.assertTrue(manager.saveUploadedFileInfo(otherFolder));
        Assertions.assertNotEquals(original.getFileId(), otherName.getFileId());
        Assertions.assertNotEquals(original.getFileId(), otherFolder.getFileId());
        Assertions.assertNotEquals(otherName.getFileId(), otherFolder.getFileId());

        FileInfo repeated = upload("asset.txt", "hash-a", "uploader");
        Assertions.assertFalse(manager.saveUploadedFileInfo(repeated));
        Assertions.assertEquals(original.getFileId(), repeated.getFileId());
        Assertions.assertEquals(3, jdbc.queryForObject("select count(*) from F_file_info", Integer.class));
    }

    @Test
    void resourceUploadDoesNotReuseAnAttachmentIdentity() {
        FileManagerImpl manager = new FileManagerImpl();
        ReflectionTestUtils.setField(manager, "fileInfoDao", files);
        FileInfo attachment = upload("asset.txt", "hash-a", "uploader");
        attachment.setFileCatalog("C");
        FileInfo anotherAttachment = upload("asset.txt", "hash-a", "uploader");
        anotherAttachment.setFileCatalog("C");
        FileInfo resource = upload("asset.txt", "hash-a", "uploader");
        Assertions.assertTrue(manager.saveUploadedFileInfo(attachment));
        Assertions.assertTrue(manager.saveUploadedFileInfo(anotherAttachment));
        Assertions.assertTrue(manager.saveUploadedFileInfo(resource));
        Assertions.assertEquals(3, files.listFileVersions("lib", "folder", "asset.txt").size());
    }

    private FileInfo upload(String name, String md5, String user) {
        FileInfo fileInfo = new FileInfo();
        fileInfo.setFileName(name);
        fileInfo.setFileMd5(md5);
        fileInfo.setLibraryId("lib");
        fileInfo.setTopUnit("tenant");
        fileInfo.setFolderId("folder");
        fileInfo.setFileOwner(user);
        fileInfo.setLastUpdator(user);
        fileInfo.setFileSize(10L);
        return fileInfo;
    }

    private void insert(String id, String name, String time) {
        jdbc.update("insert into F_file_info(file_id,library_id,folder_id,file_name,last_update_time) values(?,?,?,?,?)",
                id, "lib", "folder", name, java.sql.Timestamp.valueOf(time));
    }

    private void reupload(String id, String time) {
        jdbc.update("update F_file_info set last_update_time=? where file_id=?",
                java.sql.Timestamp.valueOf(time), id);
    }
}
