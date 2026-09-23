package net.locode.platform.migration;

import net.locode.platform.migration.dao.*;
import net.locode.platform.migration.service.MigrationPolicy;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.dao.FileStoreInfoDao;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.dde.service.JobRunManager;
import org.springframework.jdbc.core.JdbcTemplate;
import javax.sql.DataSource;
import java.util.concurrent.ConcurrentHashMap;
import java.io.*;
import org.mockito.Mockito;

final class MigrationTestStorage {
    record Fixture(MigrationStoreDao store, FileStore files, FileStoreInfoDao metadata, JobRunManager jobs) { }
    static MigrationStoreDao create(DataSource ds) { return fixture(ds).store(); }
    static Fixture fixture(DataSource ds) {
        JdbcTemplate jdbc = new JdbcTemplate(ds);
        jdbc.execute("create table F_DDE_JOB_RUN(RUN_ID varchar(64) primary key,OPT_API_ID varchar(64),DEDUPE_KEY varchar(255),TOP_UNIT varchar(32),APPLICATION_ID varchar(32),JOB_STATE varchar(32),TRIGGER_TYPE varchar(32),PARENT_RUN_ID varchar(64),RETRY_ATTEMPT int,PROGRESS_JSON clob,PROGRESS_VERSION bigint,CREATE_TIME timestamp,LAST_UPDATE_TIME timestamp)");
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
