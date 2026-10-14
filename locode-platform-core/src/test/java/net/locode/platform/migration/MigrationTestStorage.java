package net.locode.platform.migration;

import net.locode.platform.dde.service.JobRunManager;
import net.locode.platform.file.dao.FileStoreInfoDao;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.migration.dao.MigrationFileRepository;
import net.locode.platform.migration.dao.MigrationStoreDao;
import net.locode.platform.migration.service.MigrationPolicy;
import org.mockito.Mockito;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.ConcurrentHashMap;

final class MigrationTestStorage {
    record Fixture(MigrationStoreDao store, FileStore files, FileStoreInfoDao metadata, JobRunManager jobs) { }
    static MigrationStoreDao create(DataSource ds) { return fixture(ds).store(); }
    static void createJobTable(DataSource ds) {
        try {
            // Use the canonical JobRun schema, with the stricter deployed business-date constraint.
            String ddl = String.join("\n", java.nio.file.Files.readAllLines(java.nio.file.Path.of("../locode-background-apis/deploy/sql/p8_create_f_dde_job_run.sql"))
                    .stream().filter(line -> !line.stripLeading().startsWith("--")).toList());
            ddl = ddl.substring(0, ddl.indexOf(") ENGINE=") + 1);
            JdbcTemplate jdbc = new JdbcTemplate(ds);
            jdbc.execute(ddl);
            jdbc.execute("alter table F_DDE_JOB_RUN alter column BUSINESS_DATE set not null");
        } catch (IOException failure) { throw new IllegalStateException(failure); }
    }
    static Fixture fixture(DataSource ds) {
        JdbcTemplate jdbc = new JdbcTemplate(ds);
        createJobTable(ds);
        jdbc.execute("create table F_TENANT_INFO(TOP_UNIT varchar(32) primary key)");
        jdbc.update("insert into F_TENANT_INFO values (?)", MigrationPolicy.TENANT);
        jdbc.execute("create table F_FILE_INFO(FILE_ID varchar(32) primary key,FILE_MD5 varchar(32),FILE_SIZE bigint,TOP_UNIT varchar(32),LIBRARY_ID varchar(32),FOLDER_ID varchar(32),FILE_NAME varchar(200),FILE_CATALOG varchar(1),FILE_TYPE varchar(32),FILE_STATE varchar(1),MODULE_ID varchar(64),OPT_TAG varchar(200),CREATE_TIME timestamp)");
        jdbc.execute("create table F_FILE_LIBRARY_INFO(LIBRARY_ID varchar(32) primary key,LIBRARY_NAME varchar(255),LIBRARY_TYPE varchar(1),TOP_UNIT varchar(32),IS_DELETED varchar(1),CREATE_TIME timestamp)");
        jdbc.execute("create table F_FILE_FOLDER_INFO(FOLDER_ID varchar(32) primary key,LIBRARY_ID varchar(32),FOLDER_NAME varchar(255),PARENT_FOLDER varchar(32),READ_POWER varchar(4),WRITE_POWER varchar(4),CREATE_TIME timestamp)");
        FileStore files = Mockito.mock(FileStore.class); FileStoreInfoDao metadata = Mockito.mock(FileStoreInfoDao.class);
        var bodies = new ConcurrentHashMap<String, byte[]>(); var records = new ConcurrentHashMap<String, FileStoreInfo>();
        try {
            Mockito.when(files.saveFile(Mockito.anyString(), Mockito.any(InputStream.class))).thenAnswer(call -> {
                String md5 = call.getArgument(0); byte[] bytes = ((InputStream) call.getArgument(1)).readAllBytes();
                bodies.put(md5, bytes); FileStoreInfo info = new FileStoreInfo(); info.setFileMd5(md5); info.setFileSize((long) bytes.length); records.put(md5, info); return info;
            });
            Mockito.when(files.loadFileStream(Mockito.any())).thenAnswer(call -> new ByteArrayInputStream(bodies.get(((FileStoreInfo) call.getArgument(0)).getFileMd5())));
        } catch (IOException e) { throw new IllegalStateException(e); }
        Mockito.when(metadata.getObjectById(Mockito.anyString())).thenAnswer(call -> records.get(call.getArgument(0)));
        JobRunManager jobs = Mockito.mock(JobRunManager.class);
        return new Fixture(new MigrationStoreDao(new MigrationFileRepository(ds, files, metadata), jobs), files, metadata, jobs);
    }
}
