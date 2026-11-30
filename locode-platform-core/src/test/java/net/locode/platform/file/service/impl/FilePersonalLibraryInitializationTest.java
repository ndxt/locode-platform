package net.locode.platform.file.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.dao.FileDownloadAuthDao;
import net.locode.platform.file.dao.FileLibraryInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/** Actual native DAO and transactional row locks on disposable synthetic H2 tables. */
class FilePersonalLibraryInitializationTest {
    private static final String APP = "fixture-personal-app";
    private static final String TENANT = "fixture-app-tenant";
    private static final String USER = "fixture-personal-user";
    private JdbcTemplate jdbc;
    private FileLibraryManager manager;
    private FileFolderManager folderManager;
    private FileLibraryInfoDao libraries;
    private FileFolderInfoDao folders;
    private UserInfo actor;

    @BeforeEach
    void setUp() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:personal_library_" + UUID.randomUUID()
                + ";MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=30000", "sa", "");
        jdbc = new JdbcTemplate(source);
        // No institution, membership or tenant tables: personal initialization must
        // not impose a direct job requirement or probe unrelated ID namespaces.
        for (Class<?> type : List.of(ApplicationInfo.class, UserInfo.class,
                FileLibraryInfo.class, FileFolderInfo.class)) createTable(type);
        libraries = Mockito.spy(new FileLibraryInfoDao());
        libraries.setDataSource(source);
        folders = Mockito.spy(new FileFolderInfoDao());
        folders.setDataSource(source);
        var applications = new ApplicationInfoDao();
        applications.setDataSource(source);
        var users = new UserInfoDao();
        users.setDataSource(source);
        var target = new FileLibraryManagerImpl();
        var folderTarget = new FileFolderManagerImpl();
        ReflectionTestUtils.setField(folderTarget, "fileLibraryInfoDao", libraries);
        ReflectionTestUtils.setField(folderTarget, "fileFolderInfoDao", folders);
        ReflectionTestUtils.setField(folderTarget, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(folderTarget, "fileDownloadAuthDao", Mockito.mock(FileDownloadAuthDao.class));
        folderManager = folderTarget;
        ReflectionTestUtils.setField(target, "fileLibraryInfoDao", libraries);
        ReflectionTestUtils.setField(target, "fileFolderInfoDao", folders);
        ReflectionTestUtils.setField(target, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(target, "userInfoDao", users);
        ReflectionTestUtils.setField(target, "fileFolderManager", folderManager);
        var proxy = new ProxyFactory(target);
        proxy.addAdvice(new TransactionInterceptor(new DataSourceTransactionManager(source),
                new AnnotationTransactionAttributeSource()));
        manager = (FileLibraryManager) proxy.getProxy();
        jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,APP_NAME,TOP_UNIT,APP_STATUS) values(?,?,?,'T')",
                APP, "Synthetic application", TENANT);
        jdbc.update("insert into F_USER_INFO(USER_CODE,USER_NAME,USER_STATUS) values(?,?,'T')", USER, "Synthetic user");
        actor = new UserInfo();
        actor.setUserCode(USER);
        actor.setUserStatus("T");
    }

    @AfterEach
    void closeDatabase() {
        jdbc.execute("shutdown");
    }

    @Test
    void anOrdinaryUserWithNoInstitutionCreatesOwnIdLibraryAndOwnerOnlyRootThenReusesIt() {
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject first = ensure();
            FileLibraryInfo library = library(first);
            FileFolderInfo root = root(first);
            Assertions.assertTrue(first.getBooleanValue("created"));
            Assertions.assertEquals(USER, library.getLibraryId());
            Assertions.assertEquals(USER, library.getOwnUser());
            Assertions.assertEquals("P", library.getLibraryType());
            Assertions.assertEquals(TENANT, library.getTopUnit());
            Assertions.assertNull(library.getOwnUnit());
            Assertions.assertEquals(USER, library.getCreator());
            Assertions.assertEquals(USER, root.getFolderId());
            Assertions.assertEquals(USER, root.getLibraryId());
            Assertions.assertEquals("/", root.getParentFolder());
            Assertions.assertEquals("O", root.getReadPower());
            Assertions.assertEquals("O", root.getWritePower());
            Assertions.assertFalse(ensure().getBooleanValue("created"));
            assertCounts(1, 1);
            security.verifyNoInteractions();
        }
    }

    @Test
    void nativeRootAndFileReadPowersBelongToTheOwnerWithoutGroupOrInstitutionMembership() {
        FileFolderInfo root = root(ensure());
        UserInfo stranger = new UserInfo(); stranger.setUserCode("fixture-stranger");
        Assertions.assertTrue(folderManager.checkWebAccessFolderPower(actor, root, "R"));
        Assertions.assertTrue(folderManager.checkWebAccessFolderPower(actor, root, "W"));
        Assertions.assertFalse(folderManager.checkWebAccessFolderPower(stranger, root, "R"));
        Assertions.assertFalse(folderManager.checkWebAccessFolderPower(stranger, root, "W"));
        FileInfo file = new FileInfo();
        file.setFileId("fixture-file"); file.setFolderId(USER); file.setLibraryId(USER);
        file.setTopUnit(TENANT); file.setFileOwner(USER);
        Assertions.assertTrue(folderManager.checkWebAccessFilePower(actor, file));
        Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(stranger, file));
    }

    @Test
    void twentyConcurrentFirstOpensCreateOneLibraryAndOneRoot() throws Exception {
        var executor = Executors.newFixedThreadPool(20);
        var ready = new CountDownLatch(20);
        var start = new CountDownLatch(1);
        List<Future<JSONObject>> results = new ArrayList<>();
        try {
            for (int i = 0; i < 20; i++) results.add(executor.submit(() -> {
                ready.countDown(); Assertions.assertTrue(start.await(10, TimeUnit.SECONDS)); return ensure();
            }));
            Assertions.assertTrue(ready.await(10, TimeUnit.SECONDS));
            start.countDown();
            int created = 0;
            for (Future<JSONObject> future : results) {
                JSONObject result = future.get(40, TimeUnit.SECONDS);
                if (result.getBooleanValue("created")) created++;
                Assertions.assertEquals(USER, library(result).getLibraryId());
                Assertions.assertEquals(USER, root(result).getFolderId());
            }
            Assertions.assertEquals(1, created);
            assertCounts(1, 1);
        } finally {
            start.countDown(); executor.shutdownNow();
            Assertions.assertTrue(executor.awaitTermination(10, TimeUnit.SECONDS));
        }
    }

    @Test
    void aDifferentlyKeyedPersonalLibraryRequiresDataCorrectionWithoutChangingExistingSettings() {
        existing("fixture-manual-library", TENANT, USER, false, true);
        jdbc.update("update F_FILE_FOLDER_INFO set READ_POWER='T',WRITE_POWER='O',FOLDER_NAME='manual-root' where FOLDER_ID='fixture-manual-library'");
        Map<String, Object> beforeLibrary = jdbc.queryForMap("select * from F_FILE_LIBRARY_INFO");
        Map<String, Object> beforeRoot = jdbc.queryForMap("select * from F_FILE_FOLDER_INFO");
        Assertions.assertThrows(ObjectException.class, this::ensure);
        Assertions.assertEquals(beforeLibrary, jdbc.queryForMap("select * from F_FILE_LIBRARY_INFO"));
        Assertions.assertEquals(beforeRoot, jdbc.queryForMap("select * from F_FILE_FOLDER_INFO"));
    }

    @Test
    void canonicalPersonalLibraryReusePreservesExistingNamesAndDirectoryPermissions() {
        existing(USER, TENANT, USER, false, true);
        jdbc.update("update F_FILE_FOLDER_INFO set READ_POWER='T',WRITE_POWER='W',FOLDER_NAME='manual-root' where FOLDER_ID=?", USER);
        Map<String, Object> beforeLibrary = jdbc.queryForMap("select * from F_FILE_LIBRARY_INFO");
        Map<String, Object> beforeRoot = jdbc.queryForMap("select * from F_FILE_FOLDER_INFO");
        Assertions.assertFalse(ensure().getBooleanValue("created"));
        Assertions.assertEquals(beforeLibrary, jdbc.queryForMap("select * from F_FILE_LIBRARY_INFO"));
        Assertions.assertEquals(beforeRoot, jdbc.queryForMap("select * from F_FILE_FOLDER_INFO"));
    }

    @Test
    void anotherOwnersLibraryIsNotSelectedOrChanged() {
        existing("fixture-other-owner", TENANT, "fixture-other-user", false, true);
        JSONObject result = ensure();
        Assertions.assertTrue(result.getBooleanValue("created"));
        Assertions.assertEquals(USER, library(result).getLibraryId());
        Assertions.assertEquals(TENANT, library(result).getTopUnit());
        assertCounts(2, 2);
    }

    @Test
    void theSameAuthenticatedUserReusesOnePersonalLibraryAcrossApplicationTenants() {
        JSONObject first = ensure();
        jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,APP_NAME,TOP_UNIT,APP_STATUS) values('fixture-other-app','Other app','fixture-other-tenant','T')");
        JSONObject second = manager.ensurePersonalLibrary("fixture-other-app", actor);
        Assertions.assertFalse(second.getBooleanValue("created"));
        Assertions.assertEquals(USER, library(second).getLibraryId());
        Assertions.assertEquals(library(first).getTopUnit(), library(second).getTopUnit());
        Assertions.assertEquals(TENANT, library(second).getTopUnit());
        Assertions.assertEquals(USER, root(second).getFolderId());
        assertCounts(1, 1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"W", "T"})
    void personalOwnerCanReadWriteAndManageFromAnotherTenantAfterLeavingTheOriginalTenant(String power) {
        FileLibraryInfo personal = library(ensure());
        jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,APP_NAME,TOP_UNIT,APP_STATUS) values('fixture-other-app','Other app','fixture-other-tenant','T')");
        FileFolderInfo child = new FileFolderInfo();
        child.setFolderId("fixture-owner-child"); child.setLibraryId(USER); child.setParentFolder(USER);
        child.setFolderName("private-docs"); child.setReadPower(power); child.setWritePower(power);
        folderManager.saveFileFolderInfo(child);
        FileInfo file = new FileInfo();
        file.setFileId("fixture-owner-file"); file.setFolderId(child.getFolderId());
        file.setLibraryId(USER); file.setTopUnit(TENANT); file.setFileOwner("fixture-former-uploader");
        UserInfo stranger = new UserInfo(); stranger.setUserCode("fixture-stranger");
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class);
             MockedStatic<CodeRepositoryUtil> repository = Mockito.mockStatic(CodeRepositoryUtil.class)) {
            security.when(() -> SecurityMetadata.isTenantUser(TENANT, USER)).thenReturn(false);
            JSONObject detail = manager.getLibrary("fixture-other-app", USER, actor);
            Assertions.assertEquals(TENANT, detail.getObject("libraryInfo", FileLibraryInfo.class).getTopUnit());
            Assertions.assertTrue(folderManager.checkWebAccessFolderPower(actor, child, "R"));
            Assertions.assertTrue(folderManager.checkWebAccessFolderPower(actor, child, "W"));
            Assertions.assertTrue(folderManager.checkWebAccessFilePower(actor, file));
            Assertions.assertTrue(manager.checkWebManageLibraryPower(actor, personal));
            Assertions.assertFalse(folderManager.checkWebAccessFolderPower(stranger, child, "R"));
            Assertions.assertFalse(folderManager.checkWebAccessFolderPower(stranger, child, "W"));
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(stranger, file));
            Assertions.assertFalse(manager.checkWebManageLibraryPower(stranger, personal));
            Assertions.assertThrows(ObjectException.class, () -> manager.getLibrary("fixture-other-app", USER, stranger));
            file.setTopUnit("fixture-other-tenant");
            Assertions.assertThrows(ObjectException.class, () -> folderManager.checkWebAccessFilePower(actor, file));
            repository.verify(() -> CodeRepositoryUtil.listUserUnits(TENANT, USER), Mockito.never());
        }
        assertCounts(1, 2);
    }

    @Test
    void aNoncanonicalPersonalLibraryInAnotherTenantCannotCauseASecondPersonalLibrary() {
        existing("fixture-noncanonical", "fixture-other-tenant", USER, false, true);
        Map<String, Object> before = jdbc.queryForMap("select * from F_FILE_LIBRARY_INFO");
        Assertions.assertThrows(ObjectException.class, this::ensure);
        Assertions.assertEquals(before, jdbc.queryForMap("select * from F_FILE_LIBRARY_INFO"));
        assertCounts(1, 1);
    }

    @Test
    void aClientCannotSubstituteAUserThatDoesNotExistOrIsInactiveInTheCurrentDatabase() {
        jdbc.update("update F_USER_INFO set USER_STATUS='F' where USER_CODE=?", USER);
        Assertions.assertThrows(ObjectException.class, this::ensure);
        jdbc.update("delete from F_USER_INFO where USER_CODE=?", USER);
        Assertions.assertThrows(ObjectException.class, this::ensure);
        assertCounts(0, 0);
    }

    @Test
    void missingSessionOrContextDoesNotCreateStorage() {
        Assertions.assertThrows(ObjectException.class, () -> manager.ensurePersonalLibrary(APP, null));
        Assertions.assertThrows(ObjectException.class, () -> manager.ensurePersonalLibrary(APP, new UserInfo()));
        Assertions.assertThrows(ObjectException.class, () -> manager.ensurePersonalLibrary(" ", actor));
        assertCounts(0, 0);
    }

    @Test
    void inactiveMissingOrTenantlessApplicationDoesNotCreateStorage() {
        Assertions.assertThrows(ObjectException.class, () -> manager.ensurePersonalLibrary("fixture-missing", actor));
        jdbc.update("update F_APPLICATION_INFO set APP_STATUS='F'");
        Assertions.assertThrows(ObjectException.class, this::ensure);
        jdbc.update("update F_APPLICATION_INFO set APP_STATUS='T',TOP_UNIT=null");
        Assertions.assertThrows(ObjectException.class, this::ensure);
        assertCounts(0, 0);
    }

    @Test
    void duplicateMatchingLibrariesAreNotGuessedAndDeletedOnlyLibrariesAreNotResurrected() {
        existing("fixture-existing-a", TENANT, USER, false, true);
        existing("fixture-existing-b", TENANT, USER, false, true);
        Assertions.assertThrows(ObjectException.class, this::ensure);
        jdbc.update("update F_FILE_LIBRARY_INFO set IS_DELETED=true");
        Assertions.assertThrows(ObjectException.class, this::ensure);
        assertCounts(2, 2);
    }

    @Test
    void anExistingMissingOrWrongRootIsNotRepairedOrOverwritten() {
        existing(USER, TENANT, USER, false, false);
        Assertions.assertThrows(ObjectException.class, this::ensure);
        jdbc.update("insert into F_FILE_FOLDER_INFO(FOLDER_ID,LIBRARY_ID,PARENT_FOLDER) values(?,'fixture-other','/')", USER);
        Assertions.assertThrows(ObjectException.class, this::ensure);
        Assertions.assertEquals("fixture-other", folders.getObjectById(USER).getLibraryId());
        assertCounts(1, 1);
    }

    @Test
    void aCanonicalIdOwnedByAnotherUserCannotBeOverwritten() {
        existing(USER, "fixture-other-tenant", "fixture-other-owner", false, true);
        Map<String, Object> before = jdbc.queryForMap("select * from F_FILE_LIBRARY_INFO");
        Assertions.assertThrows(ObjectException.class, this::ensure);
        Assertions.assertEquals(before, jdbc.queryForMap("select * from F_FILE_LIBRARY_INFO"));
        assertCounts(1, 1);
    }

    @Test
    void anOccupiedRootIdCannotBeOverwrittenOrLeaveAPartialLibrary() {
        jdbc.update("insert into F_FILE_FOLDER_INFO(FOLDER_ID,LIBRARY_ID,PARENT_FOLDER) values(?,?,'/')", USER, "fixture-other-library");
        Assertions.assertThrows(ObjectException.class, this::ensure);
        Assertions.assertEquals("fixture-other-library", folders.getObjectById(USER).getLibraryId());
        assertCounts(0, 1);
    }

    @Test
    void aRootSaveFailureRollsBackBothRecordsAndRetryCanSucceed() {
        Mockito.doThrow(new IllegalStateException("synthetic root save failure"))
                .when(folders).saveNewObject(Mockito.any(FileFolderInfo.class));
        Assertions.assertThrows(IllegalStateException.class, this::ensure);
        assertCounts(0, 0);
        Mockito.doCallRealMethod().when(folders).saveNewObject(Mockito.any(FileFolderInfo.class));
        Assertions.assertTrue(ensure().getBooleanValue("created"));
        assertCounts(1, 1);
    }

    private JSONObject ensure() { return manager.ensurePersonalLibrary(APP, actor); }
    private FileLibraryInfo library(JSONObject result) { return result.getObject("libraryInfo", FileLibraryInfo.class); }
    private FileFolderInfo root(JSONObject result) { return result.getObject("rootFolder", FileFolderInfo.class); }
    private void assertCounts(int libraryCount, int rootCount) {
        Assertions.assertEquals(libraryCount, jdbc.queryForObject("select count(*) from F_FILE_LIBRARY_INFO", Integer.class));
        Assertions.assertEquals(rootCount, jdbc.queryForObject("select count(*) from F_FILE_FOLDER_INFO", Integer.class));
    }
    private void existing(String id, String tenant, String owner, boolean deleted, boolean withRoot) {
        jdbc.update("insert into F_FILE_LIBRARY_INFO(LIBRARY_ID,LIBRARY_NAME,LIBRARY_TYPE,TOP_UNIT,OWN_USER,IS_DELETED) values(?,?,'P',?,?,?)",
                id, "Synthetic manual library", tenant, owner, deleted);
        if (withRoot) jdbc.update("insert into F_FILE_FOLDER_INFO(FOLDER_ID,LIBRARY_ID,PARENT_FOLDER,READ_POWER,WRITE_POWER) values(?,?,'/','O','O')", id, id);
    }
    private void createTable(Class<?> type) {
        List<String> columns = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class);
            if (column == null) continue;
            String sqlType = Date.class.isAssignableFrom(field.getType()) ? "timestamp"
                    : Number.class.isAssignableFrom(field.getType()) ? "bigint"
                    : field.getType() == Boolean.class || field.getType() == boolean.class ? "boolean"
                    : "varchar(8192)";
            columns.add(column.name() + " " + sqlType + (field.isAnnotationPresent(Id.class) ? " primary key" : ""));
        }
        jdbc.execute("create table " + type.getAnnotation(Table.class).name() + " (" + String.join(",", columns) + ")");
    }
}
