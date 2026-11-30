package net.locode.platform.file.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.dao.FileInfoDao;
import net.locode.platform.file.dao.FileLibraryInfoDao;
import net.locode.platform.file.controller.FileLibraryController;
import net.locode.platform.file.controller.FileController;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.controller.GroupController;
import net.locode.platform.system.dao.TenantInfoDao;
import net.locode.platform.system.dao.UnitInfoDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.dao.WorkGroupDao;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.UnitInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import net.locode.platform.system.po.WorkGroup;
import net.locode.platform.system.service.WorkGroupManager;
import net.locode.platform.system.service.impl.WorkGroupManagerImpl;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.mockito.MockedStatic;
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
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

/** Only isolated synthetic H2 state; actual DAO locks and service transactions. */
class FileLibraryLifecycleTest {
    private static final String APP = "fixture-group-app";
    private static final String TENANT = "fixture-group-tenant";
    private JdbcTemplate jdbc;
    private FileLibraryManager manager;
    private FileFolderManager folderManager;
    private FileLibraryManagerImpl target;
    private WorkGroupManager sharedGroups;
    private WorkGroupManagerImpl sharedGroupTarget;
    private WorkGroupDao groups;
    private UserUnitDao memberships;
    private UserInfo creator;
    private UserInfo other;
    private UserInfo third;

    @BeforeEach
    void setUp() {
        var source = new DriverManagerDataSource("jdbc:h2:mem:workgroup_library_" + UUID.randomUUID()
                + ";MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=30000", "sa", "");
        jdbc = new JdbcTemplate(source);
        for (Class<?> type : List.of(ApplicationInfo.class, TenantInfo.class, UnitInfo.class, UserInfo.class,
                UserUnit.class, WorkGroup.class, FileLibraryInfo.class, FileFolderInfo.class, FileInfo.class)) createTable(type);
        var applications = new ApplicationInfoDao(); applications.setDataSource(source);
        var tenants = new TenantInfoDao(); tenants.setDataSource(source);
        var users = new UserInfoDao(); users.setDataSource(source);
        var units = new UnitInfoDao(); units.setDataSource(source);
        var jobs = new UserUnitDao(); jobs.setDataSource(source);
        memberships = jobs;
        groups = Mockito.spy(new WorkGroupDao()); groups.setDataSource(source);
        var libraries = new FileLibraryInfoDao(); libraries.setDataSource(source);
        var folders = new FileFolderInfoDao(); folders.setDataSource(source);
        var files = new FileInfoDao(); files.setDataSource(source);
        sharedGroupTarget = Mockito.spy(new WorkGroupManagerImpl());
        ReflectionTestUtils.setField(sharedGroupTarget, "workGroupDao", groups);
        ReflectionTestUtils.setField(sharedGroupTarget, "fileLibraryInfoDao", libraries);
        ReflectionTestUtils.setField(sharedGroupTarget, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(sharedGroupTarget, "tenantInfoDao", tenants);
        ReflectionTestUtils.setField(sharedGroupTarget, "userUnitDao", jobs);
        sharedGroups = proxy(sharedGroupTarget, source, WorkGroupManager.class);
        target = Mockito.spy(new FileLibraryManagerImpl());
        var folderTarget = new FileFolderManagerImpl();
        ReflectionTestUtils.setField(folderTarget, "fileLibraryInfoDao", libraries);
        ReflectionTestUtils.setField(folderTarget, "fileFolderInfoDao", folders);
        ReflectionTestUtils.setField(folderTarget, "fileInfoDao", files);
        ReflectionTestUtils.setField(folderTarget, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(folderTarget, "tenantInfoDao", tenants);
        ReflectionTestUtils.setField(folderTarget, "userUnitDao", jobs);
        ReflectionTestUtils.setField(folderTarget, "fileManager", Mockito.mock(FileManager.class));
        folderManager = proxy(folderTarget, source, FileFolderManager.class);
        ReflectionTestUtils.setField(target, "applicationInfoDao", applications);
        ReflectionTestUtils.setField(target, "tenantInfoDao", tenants);
        ReflectionTestUtils.setField(target, "userInfoDao", users);
        ReflectionTestUtils.setField(target, "unitInfoDao", units);
        ReflectionTestUtils.setField(target, "userUnitDao", jobs);
        ReflectionTestUtils.setField(target, "workGroupDao", groups);
        ReflectionTestUtils.setField(target, "workGroupManager", sharedGroups);
        ReflectionTestUtils.setField(target, "fileLibraryInfoDao", libraries);
        ReflectionTestUtils.setField(target, "fileFolderInfoDao", folders);
        ReflectionTestUtils.setField(target, "fileInfoDao", files);
        ReflectionTestUtils.setField(target, "fileFolderManager", folderManager);
        manager = proxy(target, source, FileLibraryManager.class);
        jdbc.update("insert into F_TENANT_INFO(TOP_UNIT,TENANT_NAME,TENANT_STATUS) values(?,?,'T')", TENANT, "Synthetic tenant");
        jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,APP_NAME,TOP_UNIT,APP_STATUS) values(?,?,?,'T')", APP, "Synthetic app", TENANT);
        jdbc.update("insert into F_UNIT_INFO(UNIT_CODE,TOP_UNIT,UNIT_NAME,UNIT_STATUS) values('fixture-group-unit',?,'Synthetic institution','T')", TENANT);
        creator = user("fixture-group-creator", TENANT, "T");
        other = user("fixture-group-member", TENANT, "T");
        third = user("fixture-group-third", TENANT, "T");
    }

    @AfterEach
    void close() { jdbc.execute("shutdown"); }

    @Test
    void creationCommitsLibraryRootAndExactManagerMembershipTogether() {
        JSONObject result = manager.createLibrary(APP, "Synthetic library", creator);
        FileLibraryInfo library = result.getObject("libraryInfo", FileLibraryInfo.class);
        FileFolderInfo root = result.getObject("rootFolder", FileFolderInfo.class);
        Assertions.assertEquals("G", library.getLibraryType());
        Assertions.assertEquals(TENANT, library.getTopUnit());
        Assertions.assertNull(library.getOwnUser());
        Assertions.assertEquals(library.getLibraryId(), root.getFolderId());
        Assertions.assertEquals("W", root.getReadPower());
        Assertions.assertEquals("W", root.getWritePower());
        Assertions.assertEquals("manager", groups.getMember(library.getLibraryId(), creator.getUserCode()).getRoleCode());
        Assertions.assertEquals("manager", result.getString("currentRole"));
        Assertions.assertEquals(1, count("F_FILE_LIBRARY_INFO"));
        Assertions.assertEquals(1, count("F_FILE_FOLDER_INFO"));
        Assertions.assertEquals(1, count("F_WORK_GROUP"));
    }

    @Test
    void fourLibraryTypesUseNativeIdsWithoutInventingPersonalOrInstitutionGroups() {
        String personal = manager.ensurePersonalLibrary(APP, creator).getObject("libraryInfo", FileLibraryInfo.class).getLibraryId();
        String organization = manager.ensureOrganizationLibrary(APP, "fixture-group-unit", creator)
                .getObject("libraryInfo", FileLibraryInfo.class).getLibraryId();
        FileLibraryInfo application = new FileLibraryInfo();
        application.setLibraryId(APP); application.setLibraryType("I"); application.setTopUnit(TENANT);
        manager.createFileLibraryInfo(application);
        groups.saveNewObject(membership(APP, creator.getUserCode(), "manager"));
        String group = create();
        Assertions.assertEquals(creator.getUserCode(), personal);
        Assertions.assertEquals("fixture-group-unit", organization);
        Assertions.assertNull(groups.getMember(personal, creator.getUserCode()));
        Assertions.assertNull(groups.getMember(organization, creator.getUserCode()));
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            mockCachedAuthorization(security);
            Set<String> expected = Set.of(personal, organization, APP, group);
            Assertions.assertEquals(expected, Set.copyOf(manager.listAccessibleLibraries(APP, creator, null)
                    .stream().map(FileLibraryInfo::getLibraryId).toList()));
            for (String type : List.of("P", "U", "I", "G")) {
                var matching = manager.listAccessibleLibraries(APP, creator, type);
                Assertions.assertEquals(1, matching.size(), type);
                FileLibraryInfo library = matching.get(0);
                Assertions.assertEquals(type, library.getLibraryType());
                JSONObject detail = manager.getLibrary(APP, library.getLibraryId(), creator);
                Assertions.assertEquals(library.getLibraryId(), detail.getObject("libraryInfo", FileLibraryInfo.class).getLibraryId());
                Assertions.assertEquals(library.getLibraryId(), detail.getObject("rootFolder", FileFolderInfo.class).getFolderId());
            }
        }
        Assertions.assertEquals(2, count("F_WORK_GROUP"));
    }

    @Test
    void queriesReuseTheOwnersGlobalPersonalLibraryWithoutLeakingOtherTenantsOrNonmemberGroups() {
        String personal = manager.ensurePersonalLibrary(APP, creator).getObject("libraryInfo", FileLibraryInfo.class).getLibraryId();
        String ownGroup = create();
        jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,APP_NAME,TOP_UNIT,APP_STATUS) values('fixture-other-app','Other app','fixture-other-tenant','T')");
        jdbc.update("insert into F_UNIT_INFO(UNIT_CODE,TOP_UNIT,UNIT_NAME,UNIT_STATUS) values('fixture-other-unit','fixture-other-tenant','Other unit','T')");
        jdbc.update("insert into F_USER_UNIT(USER_UNIT_ID,USER_CODE,UNIT_CODE,TOP_UNIT) values(?,?,'fixture-other-unit','fixture-other-tenant')",
                UUID.randomUUID().toString(), creator.getUserCode());
        FileLibraryInfo nonmemberGroup = new FileLibraryInfo();
        nonmemberGroup.setLibraryId("fixture-nonmember-group"); nonmemberGroup.setLibraryType("G");
        nonmemberGroup.setTopUnit("fixture-other-tenant");
        manager.createFileLibraryInfo(nonmemberGroup);
        WorkGroup member = membership(nonmemberGroup.getLibraryId(), other.getUserCode(), "manager");
        member.setTopUnit("fixture-other-tenant"); groups.saveNewObject(member);
        manager.ensurePersonalLibrary(APP, other);
        try (MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            mockCachedAuthorization(security);
            var own = manager.listAccessibleLibraries(APP, creator, null).stream().map(FileLibraryInfo::getLibraryId).toList();
            Assertions.assertEquals(Set.of(personal, ownGroup), Set.copyOf(own));
            var remote = manager.listAccessibleLibraries("fixture-other-app", creator, null);
            Assertions.assertEquals(List.of(personal), remote.stream().map(FileLibraryInfo::getLibraryId).toList());
            Assertions.assertEquals(TENANT, manager.getLibrary("fixture-other-app", personal, creator)
                    .getObject("libraryInfo", FileLibraryInfo.class).getTopUnit());
            Assertions.assertThrows(ObjectException.class,
                    () -> manager.getLibrary("fixture-other-app", nonmemberGroup.getLibraryId(), creator));
            Assertions.assertThrows(ObjectException.class, () -> manager.getLibrary("fixture-other-app", ownGroup, creator));
            Assertions.assertThrows(ObjectException.class, () -> manager.getLibrary(APP, other.getUserCode(), creator));
        }
        Assertions.assertEquals(4, count("F_FILE_LIBRARY_INFO"));
        Assertions.assertEquals(4, count("F_FILE_FOLDER_INFO"));
    }

    @Test
    void projectDetailKeepsItsExistingRootStaticDirectoryAndStoredResourcesVisible() {
        FileLibraryInfo application = new FileLibraryInfo();
        application.setLibraryId(APP); application.setLibraryType("I"); application.setTopUnit(TENANT);
        manager.createFileLibraryInfo(application);
        groups.saveNewObject(membership(APP, creator.getUserCode(), "member"));
        FileFolderInfo assets = new FileFolderInfo();
        assets.setFolderId("fixture-static"); assets.setLibraryId(APP);
        assets.setParentFolder(APP); assets.setFolderName("static");
        assets.setReadPower("A"); assets.setWritePower("W");
        folderManager.saveFileFolderInfo(assets);
        jdbc.update("insert into F_FILE_INFO(FILE_ID,LIBRARY_ID,APPLICATION_ID,FOLDER_ID,TOP_UNIT,FILE_NAME,FILE_STATE) values('fixture-logo',?,?,?,?,'logo.png','N')",
                APP, APP, assets.getFolderId(), TENANT);
        FileLibraryController libraries = new FileLibraryController();
        ReflectionTestUtils.setField(libraries, "fileLibraryManager", manager);
        FileController files = new FileController();
        ReflectionTestUtils.setField(files, "fileLibraryManager", manager);
        ReflectionTestUtils.setField(files, "fileFolderManager", folderManager);
        HttpServletRequest request = Mockito.mock(HttpServletRequest.class);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(creator);
            mockCachedAuthorization(security);
            JSONObject detail = libraries.getLibrary(APP, APP, request);
            Assertions.assertEquals(APP, detail.getObject("libraryInfo", FileLibraryInfo.class).getLibraryId());
            Assertions.assertEquals(APP, detail.getObject("rootFolder", FileFolderInfo.class).getFolderId());
            Assertions.assertEquals(List.of("fixture-static"), files.listSubFolders(APP, request)
                    .stream().map(FileFolderInfo::getFolderId).toList());
            Assertions.assertEquals(List.of("fixture-logo"), files.listFolderFiles(assets.getFolderId(), request)
                    .stream().map(FileInfo::getFileId).toList());
            Assertions.assertEquals("static", folderManager.getFileFolderPath(assets));
        }
        Assertions.assertEquals(1, count("F_FILE_LIBRARY_INFO"));
        Assertions.assertEquals(2, count("F_FILE_FOLDER_INFO"));
        Assertions.assertEquals(1, count("F_FILE_INFO"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"P", "U", "I"})
    void nativeLibrariesCannotBeRenamedOrDeletedThroughHttpEvenByATenantAdministrator(String type) {
        String id = nativeLibrary(type);
        FileLibraryController controller = new FileLibraryController();
        ReflectionTestUtils.setField(controller, "fileLibraryManager", manager);
        HttpServletRequest request = Mockito.mock(HttpServletRequest.class);
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<SecurityMetadata> security = Mockito.mockStatic(SecurityMetadata.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(creator);
            security.when(() -> SecurityMetadata.isTenantAdmin(TENANT, creator.getUserCode())).thenReturn(true);
            Assertions.assertThrows(ObjectException.class,
                    () -> controller.renameLibrary(APP, id, JSONObject.of("libraryName", "Forbidden"), request));
            Assertions.assertThrows(ObjectException.class, () -> controller.deleteLibrary(APP, id, request));
        }
        Assertions.assertEquals(1, count("F_FILE_LIBRARY_INFO"));
        Assertions.assertEquals(1, count("F_FILE_FOLDER_INFO"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"P", "U", "I"})
    void nativeSubjectChangesUpdateOnlyTheirLibraryMetadataAndKeepStoredFiles(String type) {
        String id = nativeLibrary(type);
        jdbc.update("insert into F_FILE_INFO(FILE_ID,LIBRARY_ID,FOLDER_ID,TOP_UNIT,FILE_NAME,FILE_STATE) values('fixture-existing-file',?,?,?,'existing.txt','N')",
                id, id, TENANT);
        var beforeRoot = jdbc.queryForMap("select * from F_FILE_FOLDER_INFO");
        manager.synchronizeNativeLibrary(id, type, "Renamed native subject", false, creator.getUserCode());
        Assertions.assertEquals("Renamed native subject", manager.getFileLibraryInfoById(id).getLibraryName());
        Assertions.assertEquals(beforeRoot, jdbc.queryForMap("select * from F_FILE_FOLDER_INFO"));
        manager.synchronizeNativeLibrary(id, type, null, true, creator.getUserCode());
        Assertions.assertTrue(manager.getFileLibraryInfoById(id).getIsDeleted());
        manager.synchronizeNativeLibrary("fixture-missing-library", type, "Missing", false, creator.getUserCode());
        Assertions.assertEquals(1, count("F_FILE_LIBRARY_INFO"));
        Assertions.assertEquals(1, count("F_FILE_FOLDER_INFO"));
        Assertions.assertEquals(1, count("F_FILE_INFO"));
    }

    @Test
    void membershipFailureRollsBackLibraryAndRoot() {
        Mockito.doThrow(new IllegalStateException("synthetic member persistence failure"))
                .when(groups).saveNewObject(Mockito.any(WorkGroup.class));
        Assertions.assertThrows(IllegalStateException.class, () -> manager.createLibrary(APP, "Synthetic library", creator));
        Assertions.assertEquals(0, count("F_FILE_LIBRARY_INFO"));
        Assertions.assertEquals(0, count("F_FILE_FOLDER_INFO"));
        Assertions.assertEquals(0, count("F_WORK_GROUP"));
    }

    @Test
    void ordinaryMemberCanAddAndViewButCannotRemoveOrDelete() {
        String id = create();
        invite(id, other.getUserCode(), creator);
        JSONObject detail = invite(id, third.getUserCode(), other);
        Assertions.assertEquals("member", groups.getMember(id, third.getUserCode()).getRoleCode());
        Assertions.assertEquals("member", detail.getString("currentRole"));
        Assertions.assertTrue(detail.getBooleanValue("canAddMember"));
        Assertions.assertFalse(detail.getBooleanValue("canRemoveMember"));
        Assertions.assertFalse(detail.getBooleanValue("canDeleteLibrary"));
        Assertions.assertEquals(3, manager.getLibrary(APP, id, other).getJSONArray("members").size());
        Assertions.assertThrows(ObjectException.class, () -> sharedGroups.deleteGroupMember(id, third.getUserCode(), other));
        Assertions.assertThrows(ObjectException.class, () -> manager.deleteLibrary(APP, id, other));
        Assertions.assertEquals(3, count("F_WORK_GROUP"));
    }

    @Test
    void libraryLifecycleAndGenericMembershipUseTheSameManagerPermissions() {
        FileLibraryController nativeController = new FileLibraryController();
        ReflectionTestUtils.setField(nativeController, "fileLibraryManager", manager);
        GroupController genericController = new GroupController();
        ReflectionTestUtils.setField(genericController, "workGroupManager", sharedGroups);
        HttpServletRequest request = Mockito.mock(HttpServletRequest.class);
        WorkGroup invitation = membership(null, third.getUserCode(), "member");
        try (MockedStatic<SessionDataUtils> session = Mockito.mockStatic(SessionDataUtils.class);
             MockedStatic<OperationLogCenter> logs = Mockito.mockStatic(OperationLogCenter.class)) {
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(creator);
            String id = nativeController.createLibrary(APP, JSONObject.of("libraryName", "Lifecycle library"), request)
                    .getObject("libraryInfo", FileLibraryInfo.class).getLibraryId();
            genericController.createGroupMember(membership(id, other.getUserCode(), "member"), request);
            Assertions.assertEquals("member", groups.getMember(id, other.getUserCode()).getRoleCode());
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(other);
            invitation.setGroupId(id);
            genericController.createGroupMember(invitation, request);
            Assertions.assertEquals("member", groups.getMember(id, third.getUserCode()).getRoleCode());
            Mockito.verify(sharedGroupTarget).createGroupMember(Mockito.any(WorkGroup.class), Mockito.eq(creator));
            Mockito.verify(sharedGroupTarget).createGroupMember(invitation, other);
            Assertions.assertThrows(ObjectException.class,
                    () -> nativeController.renameLibrary(APP, id, JSONObject.of("libraryName", "Forbidden"), request));
            Assertions.assertThrows(ObjectException.class,
                    () -> genericController.deleteGroupMember(id, third.getUserCode(), request));
            WorkGroup promotion = membership(id, third.getUserCode(), "manager");
            Assertions.assertThrows(ObjectException.class,
                    () -> genericController.updateGroupMember(promotion, request));
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(creator);
            genericController.leaderHandOver(promotion, request);
            Assertions.assertEquals("member", groups.getMember(id, creator.getUserCode()).getRoleCode());
            Assertions.assertEquals("manager", groups.getMember(id, third.getUserCode()).getRoleCode());
            Assertions.assertFalse(nativeController.getLibrary(APP, id, request).getBooleanValue("canRemoveMember"));
            session.when(() -> SessionDataUtils.assertGetSessionUser(request)).thenReturn(third);
            genericController.deleteGroupMember(id, other.getUserCode(), request);
            Assertions.assertNull(groups.getMember(id, other.getUserCode()));
            Assertions.assertThrows(ObjectException.class,
                    () -> genericController.deleteGroupMember(id, third.getUserCode(), request));
            nativeController.renameLibrary(APP, id, JSONObject.of("libraryName", "Renamed library"), request);
            Assertions.assertEquals("Renamed library", manager.getLibrary(APP, id, third)
                    .getObject("libraryInfo", FileLibraryInfo.class).getLibraryName());
            nativeController.deleteLibrary(APP, id, request);
            Assertions.assertEquals(0, count("F_FILE_LIBRARY_INFO"));
            Assertions.assertEquals(0, count("F_WORK_GROUP"));
        }
    }

    @Test
    void repeatedAddNeverDowngradesManagerOrDuplicatesMember() {
        String id = create();
        invite(id, creator.getUserCode(), creator);
        invite(id, other.getUserCode(), creator);
        invite(id, other.getUserCode(), other);
        Assertions.assertEquals("manager", groups.getMember(id, creator.getUserCode()).getRoleCode());
        Assertions.assertEquals("member", groups.getMember(id, other.getUserCode()).getRoleCode());
        Assertions.assertEquals(2, count("F_WORK_GROUP"));
    }

    @Test
    void libraryDetailsUseCurrentMembershipRatherThanAnEarlierManagerSnapshot() {
        String id = create();
        invite(id, other.getUserCode(), creator);
        WorkGroup staleManager = groups.getMember(id, creator.getUserCode());
        jdbc.update("update F_WORK_GROUP set ROLE_CODE='manager' where GROUP_ID=? and USER_CODE=?", id, other.getUserCode());
        jdbc.update("update F_WORK_GROUP set ROLE_CODE='member' where GROUP_ID=? and USER_CODE=?", id, creator.getUserCode());
        Mockito.doReturn(staleManager).when(groups).getMember(id, creator.getUserCode());
        Mockito.clearInvocations(groups, sharedGroupTarget);
        sharedGroups.createGroupMember(membership(id, third.getUserCode(), "member"), creator);
        JSONObject detail = manager.getLibrary(APP, id, creator);
        Assertions.assertEquals("member", detail.getString("currentRole"));
        Assertions.assertFalse(detail.getBooleanValue("canRemoveMember"));
        Assertions.assertFalse(detail.getBooleanValue("canDeleteLibrary"));
        Assertions.assertEquals(3, detail.getJSONArray("members").size());
        Mockito.verify(sharedGroupTarget).listAccessibleMembers(id, creator, null);
        Mockito.verify(groups, Mockito.never()).getMember(id, creator.getUserCode());
    }

    @Test
    void concurrentAddUsesLibraryRowLockAndCreatesOnlyOneMembership() throws Exception {
        String id = create();
        var executor = Executors.newFixedThreadPool(10);
        CountDownLatch ready = new CountDownLatch(10), start = new CountDownLatch(1);
        List<Future<JSONObject>> futures = new ArrayList<>();
        try {
            for (int i = 0; i < 10; i++) futures.add(executor.submit(() -> {
                ready.countDown(); Assertions.assertTrue(start.await(10, TimeUnit.SECONDS));
                return invite(id, other.getUserCode(), creator);
            }));
            Assertions.assertTrue(ready.await(10, TimeUnit.SECONDS)); start.countDown();
            for (Future<JSONObject> request : futures) Assertions.assertEquals(2, request.get(40, TimeUnit.SECONDS).getJSONArray("members").size());
            Assertions.assertEquals(2, count("F_WORK_GROUP"));
            Assertions.assertEquals("manager", groups.getMember(id, creator.getUserCode()).getRoleCode());
        } finally { start.countDown(); executor.shutdownNow(); Assertions.assertTrue(executor.awaitTermination(10, TimeUnit.SECONDS)); }
    }

    @Test
    void onlyExactManagerCanRemoveAndLastManagerIsProtected() {
        String id = create();
        invite(id, other.getUserCode(), creator);
        jdbc.update("update F_WORK_GROUP set ROLE_CODE='developer' where GROUP_ID=? and USER_CODE=?", id, other.getUserCode());
        Assertions.assertThrows(ObjectException.class, () -> manager.deleteLibrary(APP, id, other));
        Assertions.assertThrows(ObjectException.class, () -> sharedGroups.deleteGroupMember(id, creator.getUserCode(), creator));
        jdbc.update("update F_WORK_GROUP set ROLE_CODE='member' where GROUP_ID=? and USER_CODE=?", id, other.getUserCode());
        sharedGroups.deleteGroupMember(id, other.getUserCode(), creator);
        Assertions.assertNull(groups.getMember(id, other.getUserCode()));
        Assertions.assertEquals(1, count("F_WORK_GROUP"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"developer", "projectMember", "unknown"})
    void unsupportedRolesCannotViewInviteRemoveOrDelete(String role) {
        String id = create();
        invite(id, other.getUserCode(), creator);
        jdbc.update("update F_WORK_GROUP set ROLE_CODE=? where GROUP_ID=? and USER_CODE=?", role, id, other.getUserCode());
        Assertions.assertThrows(ObjectException.class, () -> manager.getLibrary(APP, id, other));
        Assertions.assertThrows(ObjectException.class, () -> invite(id, third.getUserCode(), other));
        Assertions.assertThrows(ObjectException.class, () -> sharedGroups.deleteGroupMember(id, creator.getUserCode(), other));
        Assertions.assertThrows(ObjectException.class, () -> manager.deleteLibrary(APP, id, other));
        Assertions.assertEquals(2, count("F_WORK_GROUP"));
    }

    @Test
    void managerDeletesOnlyThisLibraryAndItsGroupLeavingOtherGroupsUntouched() {
        String first = create();
        String second = create();
        invite(first, other.getUserCode(), creator);
        manager.deleteLibrary(APP, first, creator);
        Assertions.assertNull(groups.getMember(first, creator.getUserCode()));
        Assertions.assertNull(groups.getMember(first, other.getUserCode()));
        Assertions.assertNotNull(groups.getMember(second, creator.getUserCode()));
        Assertions.assertEquals(1, count("F_FILE_LIBRARY_INFO"));
        Assertions.assertEquals(1, count("F_FILE_FOLDER_INFO"));
        Assertions.assertEquals(1, count("F_WORK_GROUP"));
    }

    @Test
    void libraryDeletionUsesCurrentMembershipAfterTakingTheLibraryLock() {
        String id = create();
        WorkGroup staleManager = groups.getMember(id, creator.getUserCode());
        jdbc.update("update F_WORK_GROUP set ROLE_CODE='member' where GROUP_ID=? and USER_CODE=?", id, creator.getUserCode());
        Mockito.doReturn(staleManager).when(groups).getMember(id, creator.getUserCode());
        Mockito.clearInvocations(groups);
        Assertions.assertThrows(ObjectException.class, () -> manager.deleteLibrary(APP, id, creator));
        Mockito.verify(groups).listGroupMembersForUpdate(id);
        Mockito.verify(groups, Mockito.never()).getMember(id, creator.getUserCode());
        Assertions.assertEquals(1, count("F_FILE_LIBRARY_INFO"));
        Assertions.assertEquals(1, count("F_WORK_GROUP"));
    }

    @Test
    void nonmemberCannotUseOwnerOrTenantAdminAsMembershipSubstitute() {
        String id = create();
        jdbc.update("update F_FILE_LIBRARY_INFO set OWN_USER=? where LIBRARY_ID=?", other.getUserCode(), id);
        Assertions.assertThrows(ObjectException.class, () -> manager.getLibrary(APP, id, other));
        Assertions.assertThrows(ObjectException.class, () -> invite(id, third.getUserCode(), other));
        Assertions.assertThrows(ObjectException.class, () -> manager.deleteLibrary(APP, id, other));
    }

    @Test
    void crossTenantAndInactiveCandidatesCannotBeAddedAndProjectLibrariesAreRejected() {
        String id = create();
        UserInfo foreign = user("fixture-group-foreign", "fixture-foreign-tenant", "T");
        UserInfo inactive = user("fixture-group-inactive", TENANT, "F");
        Assertions.assertThrows(ObjectException.class, () -> invite(id, foreign.getUserCode(), creator));
        Assertions.assertThrows(ObjectException.class, () -> invite(id, inactive.getUserCode(), creator));
        jdbc.update("update F_FILE_LIBRARY_INFO set LIBRARY_TYPE='I' where LIBRARY_ID=?", id);
        Assertions.assertThrows(ObjectException.class, () -> manager.getLibrary(APP, id, creator));
        Assertions.assertThrows(ObjectException.class, () -> manager.deleteLibrary(APP, id, creator));
    }

    @Test
    void globalApplicationTenantRootAndOrphanGroupIdsAreNotReused() {
        jdbc.update("insert into F_FILE_FOLDER_INFO(FOLDER_ID,LIBRARY_ID,FOLDER_NAME,PARENT_FOLDER) values('fixture-root-collision','fixture-other','root','/')");
        jdbc.update("insert into F_WORK_GROUP(GROUP_ID,USER_CODE,TOP_UNIT,ROLE_CODE) values('fixture-group-collision',?,?,'member')", other.getUserCode(), TENANT);
        Mockito.doReturn(APP, TENANT, "fixture-root-collision", "fixture-group-collision", "fixture-free-id")
                .when(target).allocateLibraryId();
        Assertions.assertEquals("fixture-free-id", manager.createLibrary(APP, "Synthetic library", creator)
                .getObject("libraryInfo", FileLibraryInfo.class).getLibraryId());
        Assertions.assertEquals(2, count("F_WORK_GROUP"));
        Assertions.assertEquals(2, count("F_FILE_FOLDER_INFO"));
    }

    @Test
    void missingInactiveApplicationAndInvalidNameDoNotCreateState() {
        Assertions.assertThrows(ObjectException.class, () -> manager.createLibrary("missing-app", "Synthetic", creator));
        Assertions.assertThrows(ObjectException.class, () -> manager.createLibrary(APP, "\n", creator));
        jdbc.update("update F_APPLICATION_INFO set APP_STATUS='F' where APPLICATION_ID=?", APP);
        Assertions.assertThrows(ObjectException.class, () -> manager.createLibrary(APP, "Synthetic", creator));
        Assertions.assertEquals(0, count("F_FILE_LIBRARY_INFO"));
    }

    private String create() {
        return manager.createLibrary(APP, "Synthetic library", creator).getObject("libraryInfo", FileLibraryInfo.class).getLibraryId();
    }

    private String nativeLibrary(String type) {
        if ("P".equals(type)) {
            return manager.ensurePersonalLibrary(APP, creator).getObject("libraryInfo", FileLibraryInfo.class).getLibraryId();
        }
        if ("U".equals(type)) {
            return manager.ensureOrganizationLibrary(APP, "fixture-group-unit", creator)
                    .getObject("libraryInfo", FileLibraryInfo.class).getLibraryId();
        }
        FileLibraryInfo library = new FileLibraryInfo();
        library.setLibraryId(APP); library.setLibraryType("I"); library.setTopUnit(TENANT);
        manager.createFileLibraryInfo(library);
        return APP;
    }

    private JSONObject invite(String groupId, String userCode, UserInfo actor) {
        sharedGroups.createGroupMember(membership(groupId, userCode, "member"), actor);
        return manager.getLibrary(APP, groupId, actor);
    }

    private WorkGroup membership(String groupId, String userCode, String role) {
        WorkGroup member = new WorkGroup();
        member.setGroupId(groupId);
        member.setTopUnit(TENANT);
        member.setUserCode(userCode);
        member.setRoleCode(role);
        return member;
    }

    private void mockCachedAuthorization(MockedStatic<SecurityMetadata> security) {
        security.when(() -> SecurityMetadata.isTenantUser(Mockito.anyString(), Mockito.anyString()))
                .thenAnswer(invocation -> memberships.hasActiveTenantMembership(invocation.getArgument(0), invocation.getArgument(1)));
        security.when(() -> SecurityMetadata.assertTenantUser(Mockito.anyString(), Mockito.anyString()))
                .thenAnswer(invocation -> {
                    if (!memberships.hasActiveTenantMembership(invocation.getArgument(0), invocation.getArgument(1))) {
                        throw new ObjectException(403, "synthetic foreign tenant user");
                    }
                    return null;
                });
        security.when(() -> SecurityMetadata.getUserGroupRoleCode(Mockito.anyString(), Mockito.anyString(), Mockito.anyString()))
                .thenAnswer(invocation -> {
                    WorkGroup member = groups.getMember(invocation.getArgument(2), invocation.getArgument(1));
                    return member != null && member.getTopUnit().equals(invocation.getArgument(0)) ? member.getRoleCode() : null;
                });
    }

    private int count(String table) { return jdbc.queryForObject("select count(*) from " + table, Integer.class); }

    private UserInfo user(String code, String tenant, String status) {
        jdbc.update("insert into F_USER_INFO(USER_CODE,USER_NAME,USER_STATUS) values(?,?,?)", code, "Synthetic user", status);
        jdbc.update("insert into F_USER_UNIT(USER_UNIT_ID,USER_CODE,UNIT_CODE,TOP_UNIT) values(?,?,?,?)", UUID.randomUUID().toString(), code, "fixture-group-unit", tenant);
        UserInfo result = new UserInfo(); result.setUserCode(code); result.setUserStatus(status); return result;
    }

    private <T> T proxy(Object service, DriverManagerDataSource source, Class<T> type) {
        ProxyFactory factory = new ProxyFactory(service);
        factory.addAdvice(new TransactionInterceptor(new DataSourceTransactionManager(source), new AnnotationTransactionAttributeSource()));
        return type.cast(factory.getProxy());
    }

    private void createTable(Class<?> type) {
        List<String> columns = new ArrayList<>(), primary = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) continue;
            String sqlType = Date.class.isAssignableFrom(field.getType()) ? "timestamp"
                    : Number.class.isAssignableFrom(field.getType()) ? "bigint"
                    : field.getType() == Boolean.class || field.getType() == boolean.class ? "boolean" : "varchar(8192)";
            columns.add(column.name() + " " + sqlType);
            if (field.isAnnotationPresent(Id.class)) primary.add(column.name());
        }
        if (!primary.isEmpty()) columns.add("primary key(" + String.join(",", primary) + ")");
        jdbc.execute("create table " + type.getAnnotation(Table.class).name() + " (" + String.join(",", columns) + ")");
    }
}
