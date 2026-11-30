package net.locode.platform.file.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.dao.FileLibraryInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.dao.TenantInfoDao;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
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
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/** Synthetic in-memory tables only. Exercises actual DAO row locks and transaction boundaries. */
class FileOrganizationLibraryInitializationTest {
    private static final String TENANT = "fixture-tenant";
    private static final String APP = "fixture-app";
    private static final String UNIT = "fixture-unit";
    private static final String USER = "fixture-member";

    private JdbcTemplate jdbc;
    private FileLibraryManager manager;
    private FileFolderManager folderManager;
    private FileLibraryInfoDao libraries;
    private FileFolderInfoDao folders;
    private UserInfo actor;

    @BeforeEach
    void setUp() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:org_library_" + UUID.randomUUID()
                + ";MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=30000", "sa", "");
        jdbc = new JdbcTemplate(source);
        for (Class<?> type : List.of(ApplicationInfo.class, TenantInfo.class, UnitInfo.class,
                UserInfo.class, UserUnit.class, FileLibraryInfo.class, FileFolderInfo.class)) {
            createTable(type);
        }
        libraries = new FileLibraryInfoDao();
        libraries.setDataSource(source);
        folders = Mockito.spy(new FileFolderInfoDao());
        folders.setDataSource(source);
        var applications = new ApplicationInfoDao();
        applications.setDataSource(source);
        var tenants = new TenantInfoDao();
        tenants.setDataSource(source);
        var units = new UnitInfoDao();
        units.setDataSource(source);
        var memberships = new UserUnitDao();
        memberships.setDataSource(source);
        var target = new FileLibraryManagerImpl();
        var folderTarget = new FileFolderManagerImpl();
        ReflectionTestUtils.setField(folderTarget, "fileLibraryInfoDao", libraries);
        ReflectionTestUtils.setField(folderTarget, "fileFolderInfoDao", folders);
        ReflectionTestUtils.setField(folderTarget, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(folderTarget, "tenantInfoDao", tenants);
        ReflectionTestUtils.setField(folderTarget, "userUnitDao", memberships);
        folderManager = folderTarget;
        ReflectionTestUtils.setField(target, "fileLibraryInfoDao", libraries);
        ReflectionTestUtils.setField(target, "fileFolderInfoDao", folders);
        ReflectionTestUtils.setField(target, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(target, "tenantInfoDao", tenants);
        ReflectionTestUtils.setField(target, "unitInfoDao", units);
        ReflectionTestUtils.setField(target, "userUnitDao", memberships);
        ReflectionTestUtils.setField(target, "fileFolderManager", folderManager);
        var proxy = new ProxyFactory(target);
        proxy.addAdvice(new TransactionInterceptor(new DataSourceTransactionManager(source),
                new AnnotationTransactionAttributeSource()));
        manager = (FileLibraryManager) proxy.getProxy();
        jdbc.update("insert into F_TENANT_INFO(TOP_UNIT,TENANT_NAME,TENANT_STATUS) values(?,?,'T')", TENANT, "Synthetic tenant");
        application(APP, TENANT);
        institution(UNIT, TENANT, "T", null);
        actor = user(USER, "T");
        membership(USER, UNIT, TENANT, "T");
    }

    @AfterEach
    void closeDatabase() {
        jdbc.execute("shutdown");
    }

    @Test
    void ordinaryDirectMemberCreatesExactlyOneLibraryAndRootAndRetryReusesThem() {
        JSONObject first = ensure();
        FileLibraryInfo library = library(first);
        FileFolderInfo root = root(first);
        Assertions.assertTrue(first.getBooleanValue("created"));
        Assertions.assertEquals(UNIT, library.getLibraryId());
        Assertions.assertEquals("U", library.getLibraryType());
        Assertions.assertEquals(TENANT, library.getTopUnit());
        Assertions.assertEquals(UNIT, library.getOwnUnit());
        Assertions.assertNull(library.getOwnUser(), "An institution library must not become its first visitor's private library");
        Assertions.assertEquals(UNIT, root.getFolderId());
        Assertions.assertEquals(UNIT, root.getLibraryId());
        Assertions.assertEquals("/", root.getParentFolder());
        Assertions.assertEquals("D", root.getReadPower());
        Assertions.assertEquals("D", root.getWritePower());

        JSONObject second = ensure();
        Assertions.assertFalse(second.getBooleanValue("created"));
        Assertions.assertEquals(UNIT, library(second).getLibraryId());
        assertCounts(1, 1);
    }

    @Test
    void twentyConcurrentFirstOpensUseTheActualDatabaseLockAndConverge() throws Exception {
        ExecutorService executor = Executors.newFixedThreadPool(20);
        CountDownLatch ready = new CountDownLatch(20);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<JSONObject>> requests = new ArrayList<>();
        try {
            for (int i = 0; i < 20; i++) {
                requests.add(executor.submit(() -> {
                    ready.countDown();
                    Assertions.assertTrue(start.await(10, TimeUnit.SECONDS));
                    return ensure();
                }));
            }
            Assertions.assertTrue(ready.await(10, TimeUnit.SECONDS));
            start.countDown();
            int created = 0;
            for (Future<JSONObject> request : requests) {
                JSONObject result = request.get(40, TimeUnit.SECONDS);
                Assertions.assertEquals(UNIT, library(result).getLibraryId());
                Assertions.assertEquals(UNIT, root(result).getFolderId());
                if (result.getBooleanValue("created")) created++;
            }
            Assertions.assertEquals(1, created);
            assertCounts(1, 1);
        } finally {
            start.countDown();
            executor.shutdownNow();
            Assertions.assertTrue(executor.awaitTermination(10, TimeUnit.SECONDS));
        }
    }

    @Test
    void newRootRightsAllowDirectActiveMembersButNotHierarchyOrForeignTenantMemberships() {
        FileFolderInfo root = root(ensure());
        Assertions.assertTrue(folderManager.checkWebAccessFolderPower(actor, root, "R"));
        Assertions.assertTrue(folderManager.checkWebAccessFolderPower(actor, root, "W"));
        UserInfo childMember = user("fixture-child-member", "T");
        institution("fixture-child", TENANT, "T", UNIT);
        membership(childMember.getUserCode(), "fixture-child", TENANT, "T");
        Assertions.assertFalse(folderManager.checkWebAccessFolderPower(childMember, root, "R"));
        Assertions.assertFalse(folderManager.checkWebAccessFolderPower(childMember, root, "W"));
        membership(childMember.getUserCode(), UNIT, "fixture-other-tenant", "T");
        Assertions.assertFalse(folderManager.checkWebAccessFolderPower(childMember, root, "R"));
        Assertions.assertFalse(folderManager.checkWebAccessFolderPower(childMember, root, "W"));
        jdbc.update("update F_USER_INFO set USER_STATUS='F' where USER_CODE=?", USER);
        Assertions.assertFalse(folderManager.checkWebAccessFolderPower(actor, root, "R"));
        Assertions.assertFalse(folderManager.checkWebAccessFolderPower(actor, root, "W"));
        jdbc.update("update F_USER_INFO set USER_STATUS='T' where USER_CODE=?", USER);
        jdbc.update("update F_UNIT_INFO set UNIT_STATUS='F' where UNIT_CODE=?", UNIT);
        Assertions.assertFalse(folderManager.checkWebAccessFolderPower(actor, root, "R"));
        Assertions.assertFalse(folderManager.checkWebAccessFolderPower(actor, root, "W"));
    }

    @Test
    void aDifferentlyKeyedInstitutionLibraryRequiresDataCorrectionWithoutChangingExistingSettings() {
        library("fixture-existing", TENANT, UNIT, "U", false, true);
        jdbc.update("update F_FILE_LIBRARY_INFO set OWN_USER='fixture-other-owner',LIBRARY_NAME='Existing manual library',CREATOR='fixture-original' where LIBRARY_ID='fixture-existing'");
        jdbc.update("update F_FILE_FOLDER_INFO set READ_POWER='U',WRITE_POWER='O',FOLDER_NAME='manual-root' where FOLDER_ID='fixture-existing'");
        Map<String, Object> libraryBefore = jdbc.queryForMap("select * from F_FILE_LIBRARY_INFO where LIBRARY_ID='fixture-existing'");
        Map<String, Object> rootBefore = jdbc.queryForMap("select * from F_FILE_FOLDER_INFO where FOLDER_ID='fixture-existing'");

        Assertions.assertThrows(ObjectException.class, this::ensure);
        Assertions.assertEquals(libraryBefore, jdbc.queryForMap("select * from F_FILE_LIBRARY_INFO where LIBRARY_ID='fixture-existing'"));
        Assertions.assertEquals(rootBefore, jdbc.queryForMap("select * from F_FILE_FOLDER_INFO where FOLDER_ID='fixture-existing'"));
        assertCounts(1, 1);
    }

    @Test
    void canonicalInstitutionLibraryReusePreservesExistingNamesOwnersAndDirectoryPermissions() {
        library(UNIT, TENANT, UNIT, "U", false, true);
        jdbc.update("update F_FILE_LIBRARY_INFO set OWN_USER='fixture-other-owner',LIBRARY_NAME='Manual library' where LIBRARY_ID=?", UNIT);
        jdbc.update("update F_FILE_FOLDER_INFO set READ_POWER='U',WRITE_POWER='O',FOLDER_NAME='manual-root' where FOLDER_ID=?", UNIT);
        Map<String, Object> beforeLibrary = jdbc.queryForMap("select * from F_FILE_LIBRARY_INFO");
        Map<String, Object> beforeRoot = jdbc.queryForMap("select * from F_FILE_FOLDER_INFO");
        Assertions.assertFalse(ensure().getBooleanValue("created"));
        Assertions.assertEquals(beforeLibrary, jdbc.queryForMap("select * from F_FILE_LIBRARY_INFO"));
        Assertions.assertEquals(beforeRoot, jdbc.queryForMap("select * from F_FILE_FOLDER_INFO"));
        assertCounts(1, 1);
    }

    @Test
    void duplicateMatchingLibrariesAreAConflictAndNeitherIsChosen() {
        library("fixture-existing-a", TENANT, UNIT, "U", false, true);
        library("fixture-existing-b", TENANT, UNIT, "U", false, true);
        reject();
        assertCounts(2, 2);
    }

    @Test
    void aDeletedMatchingLibraryIsNotResurrectedOrReplaced() {
        library(UNIT, TENANT, UNIT, "U", true, true);
        reject();
        Assertions.assertTrue(libraries.getObjectById(UNIT).getIsDeleted());
        assertCounts(1, 1);
    }

    @Test
    void existingLibraryWithMissingRootIsNotRepairedByAnOrdinaryOpen() {
        library(UNIT, TENANT, UNIT, "U", false, false);
        reject();
        assertCounts(1, 0);
    }

    @Test
    void anExistingLibraryCannotReuseARootThatBelongsToAnotherLibrary() {
        library(UNIT, TENANT, UNIT, "U", false, true);
        jdbc.update("update F_FILE_FOLDER_INFO set LIBRARY_ID='fixture-other-library' where FOLDER_ID=?", UNIT);
        reject();
        Assertions.assertEquals("fixture-other-library", folders.getObjectById(UNIT).getLibraryId());
        assertCounts(1, 1);
    }

    @Test
    void missingDirectMembershipCannotBeReplacedByAdministratorAuthority() {
        jdbc.update("delete from F_USER_UNIT");
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            security.when(() -> SecurityMetadata.isTenantAdmin(TENANT, USER)).thenReturn(true);
            reject();
        }
        assertCounts(0, 0);
    }

    @Test
    void aParentOrChildRelationshipDoesNotConstituteDirectEmployment() {
        jdbc.update("delete from F_USER_UNIT");
        institution("fixture-child", TENANT, "T", UNIT);
        membership(USER, "fixture-child", TENANT, "T");
        reject();
        jdbc.update("delete from F_USER_UNIT");
        institution("fixture-parent", TENANT, "T", null);
        jdbc.update("update F_UNIT_INFO set PARENT_UNIT='fixture-parent',UNIT_PATH='/fixture-parent/fixture-unit' where UNIT_CODE=?", UNIT);
        membership(USER, "fixture-parent", TENANT, "T");
        reject();
        assertCounts(0, 0);
    }

    @Test
    void anotherTenantsMembershipAndAnothersUsersMembershipCannotAuthorizeCreation() {
        jdbc.update("delete from F_USER_UNIT");
        membership(USER, UNIT, "fixture-other-tenant", "T");
        user("fixture-other-member", "T");
        membership("fixture-other-member", UNIT, TENANT, "T");
        reject();
        assertCounts(0, 0);
    }

    @Test
    void unitTenantMustBeTheApplicationsTenantEvenWhenTheUserHasAMembershipThere() {
        jdbc.update("update F_UNIT_INFO set TOP_UNIT='fixture-other-tenant' where UNIT_CODE=?", UNIT);
        jdbc.update("update F_USER_UNIT set TOP_UNIT='fixture-other-tenant' where UNIT_CODE=?", UNIT);
        reject();
        assertCounts(0, 0);
    }

    @ParameterizedTest
    @ValueSource(strings = {"F", "A"})
    void anInactiveOrNewInstitutionCannotInitializeALibrary(String status) {
        jdbc.update("update F_UNIT_INFO set UNIT_STATUS=? where UNIT_CODE=?", status, UNIT);
        reject();
        assertCounts(0, 0);
    }

    @Test
    void anInactiveApplicationOrUserCannotCreate() {
        jdbc.update("update F_APPLICATION_INFO set APP_STATUS='F' where APPLICATION_ID=?", APP);
        reject();
        jdbc.update("update F_APPLICATION_INFO set APP_STATUS='T' where APPLICATION_ID=?", APP);
        jdbc.update("update F_USER_INFO set USER_STATUS='F' where USER_CODE=?", USER);
        reject();
        assertCounts(0, 0);
    }

    @Test
    void multiplePostsIncludingAWorkRelationRemainOneDirectInstitution() {
        membership(USER, UNIT, TENANT, "F");
        Assertions.assertTrue(ensure().getBooleanValue("created"));
        Assertions.assertFalse(ensure().getBooleanValue("created"));
        assertCounts(1, 1);
    }

    @Test
    void aGlobalLibraryIdWithDifferentTenantTypeOrOwnerIsNeverOverwritten() {
        library(UNIT, "fixture-other-tenant", "fixture-other-unit", "P", false, true);
        Map<String, Object> before = jdbc.queryForMap("select * from F_FILE_LIBRARY_INFO where LIBRARY_ID=?", UNIT);
        reject();
        Assertions.assertEquals(before, jdbc.queryForMap("select * from F_FILE_LIBRARY_INFO where LIBRARY_ID=?", UNIT));
        assertCounts(1, 1);
    }

    @Test
    void anOrphanRootIdIsAConflictRatherThanAnInvitationToOverwrite() {
        jdbc.update("insert into F_FILE_FOLDER_INFO(FOLDER_ID,LIBRARY_ID,FOLDER_NAME,PARENT_FOLDER,READ_POWER,WRITE_POWER) values(?,?,'orphan','/','T','W')", UNIT, "fixture-other-library");
        reject();
        Assertions.assertEquals("fixture-other-library", folders.getObjectById(UNIT).getLibraryId());
        assertCounts(0, 1);
    }

    @Test
    void anApplicationIdCollisionCannotBecomeAnOrganizationLibrary() {
        application(UNIT, TENANT);
        reject();
        Assertions.assertEquals(2, jdbc.queryForObject("select count(*) from F_APPLICATION_INFO", Integer.class));
        assertCounts(0, 0);
    }

    @Test
    void aTenantIdCollisionCannotBecomeAnOrganizationLibrary() {
        jdbc.update("insert into F_TENANT_INFO(TOP_UNIT,TENANT_NAME,TENANT_STATUS) values(?,'Other synthetic tenant','T')", UNIT);
        reject();
        Assertions.assertEquals(2, jdbc.queryForObject("select count(*) from F_TENANT_INFO", Integer.class));
        assertCounts(0, 0);
    }

    @Test
    void rootCreationFailureRollsBackTheLibraryAndRetryCanSucceed() {
        Mockito.doThrow(new IllegalStateException("synthetic root save failure"))
                .when(folders).saveNewObject(Mockito.any(FileFolderInfo.class));
        Assertions.assertThrows(IllegalStateException.class, this::ensure);
        assertCounts(0, 0);
        Mockito.doCallRealMethod().when(folders).saveNewObject(Mockito.any(FileFolderInfo.class));
        Assertions.assertTrue(ensure().getBooleanValue("created"));
        assertCounts(1, 1);
    }

    private JSONObject ensure() {
        return manager.ensureOrganizationLibrary(APP, UNIT, actor);
    }

    private void reject() {
        Assertions.assertThrows(ObjectException.class, this::ensure);
    }

    private FileLibraryInfo library(JSONObject result) {
        return result.getObject("libraryInfo", FileLibraryInfo.class);
    }

    private FileFolderInfo root(JSONObject result) {
        return result.getObject("rootFolder", FileFolderInfo.class);
    }

    private void assertCounts(int libraryCount, int rootCount) {
        Assertions.assertEquals(libraryCount, jdbc.queryForObject("select count(*) from F_FILE_LIBRARY_INFO", Integer.class));
        Assertions.assertEquals(rootCount, jdbc.queryForObject("select count(*) from F_FILE_FOLDER_INFO", Integer.class));
    }

    private void application(String id, String tenant) {
        jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,APP_NAME,TOP_UNIT,APP_STATUS) values(?,? ,?,'T')", id, "Synthetic app", tenant);
    }

    private void institution(String code, String tenant, String status, String parent) {
        jdbc.update("insert into F_UNIT_INFO(UNIT_CODE,TOP_UNIT,UNIT_NAME,UNIT_STATUS,PARENT_UNIT,UNIT_PATH) values(?,?,?,?,?,?)",
                code, tenant, "Synthetic institution", status, parent, parent == null ? "/" + code : "/" + parent + "/" + code);
    }

    private UserInfo user(String code, String status) {
        jdbc.update("insert into F_USER_INFO(USER_CODE,USER_NAME,USER_STATUS) values(?,? ,?)", code, "Synthetic user", status);
        var result = new UserInfo();
        result.setUserCode(code);
        result.setUserStatus(status);
        return result;
    }

    private void membership(String userCode, String unitCode, String tenant, String type) {
        jdbc.update("insert into F_USER_UNIT(USER_UNIT_ID,USER_CODE,UNIT_CODE,TOP_UNIT,REL_TYPE) values(?,?,?,?,?)",
                UUID.randomUUID().toString(), userCode, unitCode, tenant, type);
    }

    private void library(String id, String tenant, String ownUnit, String type, boolean deleted, boolean root) {
        jdbc.update("insert into F_FILE_LIBRARY_INFO(LIBRARY_ID,LIBRARY_NAME,LIBRARY_TYPE,TOP_UNIT,OWN_UNIT,IS_DELETED) values(?,?,?,?,?,?)",
                id, "Synthetic existing library", type, tenant, ownUnit, deleted);
        if (root) jdbc.update("insert into F_FILE_FOLDER_INFO(FOLDER_ID,LIBRARY_ID,FOLDER_NAME,PARENT_FOLDER,READ_POWER,WRITE_POWER) values(?,?,'root','/','D','D')", id, id);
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
