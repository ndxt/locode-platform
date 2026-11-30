package net.locode.platform.template.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.application.service.ProjectExchangeManager;
import net.locode.platform.application.utils.GitConfigCrypto;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.UserInfoManager;
import net.locode.platform.template.dao.ApplicationTemplateDao;
import net.locode.platform.template.po.ApplicationTemplate;
import net.locode.platform.template.service.TemplateSnapshotManager;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

class ApplicationTemplateManagerTest {
    private static final String ID = "T".repeat(22);
    private static final String SOURCE_ID = "source-app";
    private static final String TARGET_ID = "target-app";
    private static final String REPOSITORY = "https://git.example.test/group/app.git";
    private static final String SYSTEM = ConstValueRepo.SYSTEM_TENANT_TOP_UNIT;

    private final ApplicationTemplateDao templates = Mockito.mock(ApplicationTemplateDao.class);
    private final ApplicationInfoDao apps = Mockito.mock(ApplicationInfoDao.class);
    private final TemplateSnapshotManager snapshots = Mockito.mock(TemplateSnapshotManager.class);
    private final ProjectExchangeManager exchange = Mockito.mock(ProjectExchangeManager.class);
    private final GitConfigCrypto crypto = Mockito.mock(GitConfigCrypto.class);
    private final UserInfoManager users = Mockito.mock(UserInfoManager.class);
    private final ApplicationTemplateManagerImpl manager = new ApplicationTemplateManagerImpl();
    private final UserInfo developer = user("developer");
    private final UserInfo administrator = user("administrator");
    private final ApplicationInfo source = app(SOURCE_ID, "source-tenant", "S".repeat(22));
    private final ApplicationInfo target = app(TARGET_ID, "target-tenant", "P".repeat(22));

    @BeforeEach
    void injectServices() {
        PlatformTransactionManager transactions = Mockito.mock(PlatformTransactionManager.class);
        Mockito.when(transactions.getTransaction(Mockito.any())).thenAnswer(call -> new SimpleTransactionStatus());
        ReflectionTestUtils.setField(manager, "templates", templates);
        ReflectionTestUtils.setField(manager, "applications", apps);
        ReflectionTestUtils.setField(manager, "snapshots", snapshots);
        ReflectionTestUtils.setField(manager, "exchange", exchange);
        ReflectionTestUtils.setField(manager, "crypto", crypto);
        ReflectionTestUtils.setField(manager, "users", users);
        ReflectionTestUtils.setField(manager, "transactions", transactions);
        Mockito.when(apps.getObjectById(SOURCE_ID)).thenReturn(source);
        Mockito.when(apps.getApplicationForUpdate(SOURCE_ID)).thenReturn(source);
        Mockito.when(apps.getObjectById(TARGET_ID)).thenReturn(target);
        Mockito.when(snapshots.eligibleRepository(source)).thenReturn(REPOSITORY);
    }

    @Test
    void guestCanReadApprovedDocumentationAndNoPrivateApplicationFields() {
        ApplicationTemplate approved = template("T");
        approved.setCreator(developer.getUserCode());
        approved.setLastUpdator(developer.getUserCode());
        approved.setReviewer(administrator.getUserCode());
        ApplicationTemplate pending = template("A");
        Mockito.when(templates.listTemplates(true)).thenReturn(List.of(approved, pending));
        byte[] readme = "# Template".getBytes(StandardCharsets.UTF_8);
        Mockito.when(snapshots.readInfo(ID, "readme.md")).thenReturn(readme);
        stub(approved);

        var listed = manager.browse("交易");
        Assertions.assertEquals(1, listed.size());
        Assertions.assertFalse(listed.getJSONObject(0).containsKey("creatorName"));
        Assertions.assertFalse(listed.getJSONObject(0).containsKey("lastUpdator"));
        Assertions.assertFalse(listed.getJSONObject(0).containsKey("lastUpdatorName"));
        Assertions.assertFalse(listed.getJSONObject(0).containsKey("reviewerName"));
        Assertions.assertTrue(manager.browse("交易系统").isEmpty());
        JSONObject guest = manager.detail(ID, null);
        Assertions.assertFalse(guest.containsKey("gitAccessToken"));
        Assertions.assertFalse(guest.containsKey("gitUrl"));
        Assertions.assertFalse(guest.containsKey("reviewComments"));
        Assertions.assertFalse(guest.containsKey("relTopUnit"));
        Assertions.assertFalse(guest.containsKey("creator"));
        Assertions.assertFalse(guest.containsKey("lastUpdator"));
        Assertions.assertFalse(guest.containsKey("lastUpdatorName"));
        Assertions.assertFalse(guest.containsKey("reviewer"));
        Assertions.assertFalse(guest.containsKey("creatorName"));
        Assertions.assertFalse(guest.containsKey("reviewerName"));
        Assertions.assertArrayEquals(readme, manager.readInfo(ID, "readme.md", null));

        stub(pending);
        Assertions.assertThrows(ObjectException.class, () -> manager.detail(ID, null));
        Assertions.assertThrows(ObjectException.class, () -> manager.readInfo(ID, "readme.md", null));
        Assertions.assertThrows(ObjectException.class, () -> manager.prepareImport(ID, TARGET_ID, null));
        Mockito.verifyNoInteractions(users);
    }

    @Test
    void applicationUsesTrustedProjectTenantAndEncryptedIndependentCredential() {
        try (MockedStatic<SecurityMetadata> permissions = Mockito.mockStatic(SecurityMetadata.class)) {
            Mockito.when(crypto.encrypt("read-only-token")).thenReturn("encrypted");
            JSONObject status = manager.application(SOURCE_ID, developer);
            Assertions.assertTrue(status.getBooleanValue("eligible"));
            Assertions.assertEquals(source.getAppName(), status.getString("applicationName"));
            JSONObject reply = manager.apply(SOURCE_ID, JSONObject.of("gitAccessToken", "read-only-token"), developer);
            Assertions.assertEquals("A", reply.getString("templateStatus"));
            Assertions.assertEquals("F", reply.getString("templateType"));
            Assertions.assertEquals(source.getAppName(), reply.getString("templateName"));
            Assertions.assertEquals(developer.getUserCode(), reply.getString("creator"));
            Assertions.assertEquals(developer.getUserCode(), reply.getString("lastUpdator"));
            Assertions.assertFalse(reply.containsKey("relTopUnit"));
            Assertions.assertTrue(reply.getBooleanValue("hasCredential"));
            Assertions.assertFalse(reply.containsKey("gitAccessToken"));
            Mockito.verify(templates).saveNewObject(Mockito.argThat(row -> SOURCE_ID.equals(row.getRelApplicationId())
                    && REPOSITORY.equals(row.getGitUrl())
                    && "encrypted".equals(row.getGitAccessToken())));
            Mockito.verify(apps).getApplicationForUpdate(SOURCE_ID);
            permissions.verify(() -> SecurityMetadata.assertAdminOrDeveloper(source.getTopUnit(), SOURCE_ID, developer.getUserCode()),
                    Mockito.times(2));
            Assertions.assertThrows(ObjectException.class, () -> manager.apply(SOURCE_ID,
                    JSONObject.of("gitUrl", "https://another.example.test/repo.git"), developer));
            Assertions.assertThrows(ObjectException.class, () -> manager.apply(SOURCE_ID,
                    JSONObject.of("topUnit", SYSTEM), developer));
        }
    }

    @Test
    void sourceTenantAdministratorWithoutProjectRoleCanReadAndSubmitTheApplication() {
        try (MockedStatic<SecurityMetadata> permissions = Mockito.mockStatic(SecurityMetadata.class)) {
            permissions.when(() -> SecurityMetadata.assertAdminOrDeveloper(source.getTopUnit(), SOURCE_ID, administrator.getUserCode()))
                    .thenCallRealMethod();
            permissions.when(() -> SecurityMetadata.isTenantAdmin(source.getTopUnit(), administrator.getUserCode()))
                    .thenReturn(true);
            Assertions.assertTrue(manager.application(SOURCE_ID, administrator).getBooleanValue("eligible"));
            Assertions.assertEquals("A", manager.apply(SOURCE_ID, new JSONObject(), administrator).getString("templateStatus"));
            permissions.verify(() -> SecurityMetadata.isTenantAdmin(source.getTopUnit(), administrator.getUserCode()), Mockito.times(2));
            Mockito.verify(templates).saveNewObject(Mockito.argThat(row -> administrator.getUserCode().equals(row.getCreator())));
        }
    }

    @Test
    void administratorOfAnotherTenantCannotReadOrSubmitTheApplication() {
        try (MockedStatic<SecurityMetadata> permissions = Mockito.mockStatic(SecurityMetadata.class)) {
            permissions.when(() -> SecurityMetadata.assertAdminOrDeveloper(source.getTopUnit(), SOURCE_ID, administrator.getUserCode()))
                    .thenCallRealMethod();
            permissions.when(() -> SecurityMetadata.isTenantAdmin(SYSTEM, administrator.getUserCode())).thenReturn(true);
            ObjectException read = Assertions.assertThrows(ObjectException.class,
                    () -> manager.application(SOURCE_ID, administrator));
            ObjectException write = Assertions.assertThrows(ObjectException.class,
                    () -> manager.apply(SOURCE_ID, new JSONObject(), administrator));
            Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, read.getExceptionCode());
            Assertions.assertEquals(ResponseData.ERROR_FORBIDDEN, write.getExceptionCode());
            permissions.verify(() -> SecurityMetadata.isTenantAdmin(source.getTopUnit(), administrator.getUserCode()),
                    Mockito.times(2));
        }
        Mockito.verifyNoInteractions(templates, snapshots);
    }

    @Test
    void applicationFailureDoesNotExposeThePersistenceExceptionOrCredential() {
        Mockito.when(crypto.encrypt("read-only-token")).thenReturn("encrypted-value");
        Mockito.doThrow(new ObjectException("database failure mentioning encrypted-value"))
                .when(templates).saveNewObject(Mockito.any(ApplicationTemplate.class));

        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            ObjectException failure = Assertions.assertThrows(ObjectException.class,
                    () -> manager.apply(SOURCE_ID, JSONObject.of("gitAccessToken", "read-only-token"), developer));
            Assertions.assertFalse(ObjectException.extortExceptionOriginMessage(failure).contains("encrypted-value"));
            Assertions.assertFalse(ObjectException.extortExceptionOriginMessage(failure).contains("read-only-token"));
            Assertions.assertNull(failure.getCause());
            Assertions.assertNull(failure.getObjectData());
        }
    }

    @Test
    void rejectedTemplateRequiresCommentsAndCanResubmitUnderItsExistingId() {
        ApplicationTemplate pending = template("A");
        Date created = new Date(123456789L);
        pending.setCreateTime(created);
        pending.setCreator("original-applicant");
        pending.setLastUpdator("original-applicant");
        pending.setLastUpdateTime(new Date());
        stub(pending);
        try (MockedStatic<SecurityMetadata> permissions = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> manager.review(ID, JSONObject.of("approve", false), administrator));
            Mockito.verify(templates, Mockito.never()).updateObject(Mockito.any(ApplicationTemplate.class));
            JSONObject rejected = manager.review(ID, JSONObject.of("approve", false, "comments", "完善说明"), administrator);
            Assertions.assertEquals("F", rejected.getString("templateStatus"));
            Assertions.assertEquals("完善说明", rejected.getString("reviewComments"));
            Assertions.assertEquals(administrator.getUserCode(), rejected.getString("reviewer"));
            Assertions.assertEquals("original-applicant", rejected.getString("lastUpdator"));
            permissions.verify(() -> SecurityMetadata.assertResourceAdmin(SYSTEM, administrator.getUserCode()), Mockito.times(2));

            JSONObject submitted = manager.apply(SOURCE_ID, JSONObject.of("templateName", "Updated"), developer);
            Assertions.assertEquals(ID, submitted.getString("templateId"));
            Assertions.assertEquals("A", submitted.getString("templateStatus"));
            Assertions.assertEquals("original-applicant", submitted.getString("creator"));
            Assertions.assertEquals(created, submitted.getDate("createTime"));
            Assertions.assertEquals(developer.getUserCode(), submitted.getString("lastUpdator"));
            Assertions.assertEquals("encrypted", pending.getGitAccessToken());
            Assertions.assertNull(pending.getLastUpdateTime());
            Mockito.verify(templates).updateObjectWithNullField(pending);
            Mockito.verify(templates, Mockito.never()).saveNewObject(Mockito.any(ApplicationTemplate.class));
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"A", "T", "D"})
    void pendingApprovedAndDisabledTemplatesCannotBeResubmitted(String state) {
        ApplicationTemplate existing = template(state);
        existing.setLastUpdator("previous-applicant");
        stub(existing);
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> manager.apply(SOURCE_ID, new JSONObject(), developer));
        }
        Assertions.assertEquals(state, existing.getTemplateStatus());
        Assertions.assertEquals("previous-applicant", existing.getLastUpdator());
        Mockito.verify(templates, Mockito.never()).updateObjectWithNullField(existing);
    }

    @Test
    void pendingSyncOnlyRefreshesTimeAndSuccessfulReviewMakesTemplatePublic() {
        ApplicationTemplate pending = template("A");
        pending.setLastUpdator(developer.getUserCode());
        stub(pending);
        Date previewSync = new Date();
        successfulSync(previewSync);
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject preview = manager.synchronize(ID, administrator);
            Assertions.assertEquals("A", preview.getString("templateStatus"));
            Assertions.assertEquals(developer.getUserCode(), preview.getString("lastUpdator"));
            Assertions.assertEquals(previewSync, pending.getLastUpdateTime());
            JSONObject approved = manager.review(ID, JSONObject.of("approve", true), administrator);
            Assertions.assertEquals("T", approved.getString("templateStatus"));
            Assertions.assertEquals(administrator.getUserCode(), approved.getString("reviewer"));
            Assertions.assertEquals(developer.getUserCode(), approved.getString("lastUpdator"));
        }
        Assertions.assertEquals("T", manager.detail(ID, null).getString("templateStatus"));
    }

    @Test
    void failedApprovalKeepsPendingTemplateOutOfPublicBrowser() {
        ApplicationTemplate pending = template("A");
        stub(pending);
        Mockito.when(snapshots.synchronize(Mockito.eq(pending), Mockito.any())).thenThrow(new ObjectException("unavailable"));
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> manager.review(ID, JSONObject.of("approve", true), administrator));
        }
        Assertions.assertEquals("A", pending.getTemplateStatus());
        Assertions.assertNull(pending.getLastUpdateTime());
        Assertions.assertThrows(ObjectException.class, () -> manager.detail(ID, null));
        Mockito.verify(templates, Mockito.never()).updateObject(Mockito.any(ApplicationTemplate.class));
    }

    @Test
    void approvalDoesNotCommitIfSourceIdentityChangesDuringSnapshotPublication() {
        ApplicationTemplate pending = template("A");
        stub(pending);
        TemplateSnapshotManager.Snapshot snapshot = new TemplateSnapshotManager.Snapshot("version", "release", "info", "digest", new Date());
        Mockito.when(snapshots.synchronize(Mockito.eq(pending), Mockito.any())).thenAnswer(call -> {
            source.setProjectIdentity("R".repeat(22));
            Consumer<TemplateSnapshotManager.Snapshot> callback = call.getArgument(1);
            callback.accept(snapshot);
            return snapshot;
        });

        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> manager.review(ID, JSONObject.of("approve", true), administrator));
        }
        Assertions.assertEquals("A", pending.getTemplateStatus());
        Assertions.assertNull(pending.getLastUpdateTime());
        Mockito.verify(templates, Mockito.never()).updateObjectWithNullField(Mockito.any(ApplicationTemplate.class));
    }

    @Test
    void managementRequiresActualSystemTenantRole() {
        try (MockedStatic<SecurityMetadata> permissions = Mockito.mockStatic(SecurityMetadata.class)) {
            permissions.when(() -> SecurityMetadata.isResourceAdmin(SYSTEM, administrator.getUserCode()))
                    .thenReturn(true);
            permissions.when(() -> SecurityMetadata.assertResourceAdmin(SYSTEM, developer.getUserCode()))
                    .thenThrow(new ObjectException("denied"));
            Assertions.assertTrue(manager.access(administrator).getBooleanValue("manage"));
            Assertions.assertFalse(manager.access(developer).getBooleanValue("manage"));
            Assertions.assertFalse(manager.access(null).getBooleanValue("authenticated"));
            Assertions.assertThrows(ObjectException.class, () -> manager.listManagedTemplates(developer));
        }
        Mockito.verifyNoInteractions(templates);
    }

    @Test
    void managedTemplateMetadataOmitsSourceTenant() {
        Mockito.when(templates.listTemplates(false)).thenReturn(List.of(template("A")));
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject row = manager.listManagedTemplates(administrator).getJSONObject(0);
            Assertions.assertEquals(SOURCE_ID, row.getString("relApplicationId"));
            Assertions.assertFalse(row.containsKey("relTopUnit"));
        }
    }

    @Test
    void managedListResolvesCreatorApplicantAndReviewerNamesInOneLookup() {
        UserInfo creator = user("original-applicant");
        creator.setUserName("创建人姓名");
        developer.setUserName("申请人姓名");
        administrator.setUserName("审核人姓名");
        ApplicationTemplate rejected = template("F");
        rejected.setCreator(creator.getUserCode());
        rejected.setLastUpdator(developer.getUserCode());
        rejected.setReviewer(administrator.getUserCode());
        ApplicationTemplate pending = template("A");
        pending.setCreator(developer.getUserCode());
        pending.setLastUpdator(developer.getUserCode());
        Mockito.when(templates.listTemplates(false)).thenReturn(List.of(rejected, pending));
        Set<String> userCodes = Set.of(creator.getUserCode(), developer.getUserCode(), administrator.getUserCode());
        Mockito.when(users.listUsersByCodes(userCodes)).thenReturn(List.of(creator, developer, administrator));

        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            var rows = manager.listManagedTemplates(administrator);
            JSONObject reviewed = rows.getJSONObject(0);
            Assertions.assertEquals(creator.getUserCode(), reviewed.getString("creator"));
            Assertions.assertEquals(creator.getUserName(), reviewed.getString("creatorName"));
            Assertions.assertEquals(developer.getUserCode(), reviewed.getString("lastUpdator"));
            Assertions.assertEquals(developer.getUserName(), reviewed.getString("lastUpdatorName"));
            Assertions.assertEquals(administrator.getUserCode(), reviewed.getString("reviewer"));
            Assertions.assertEquals(administrator.getUserName(), reviewed.getString("reviewerName"));
            Assertions.assertEquals(developer.getUserName(), rows.getJSONObject(1).getString("creatorName"));
            Assertions.assertFalse(rows.getJSONObject(1).containsKey("reviewerName"));
        }
        Mockito.verify(users).listUsersByCodes(userCodes);
        Mockito.verifyNoMoreInteractions(users);
    }

    @Test
    void staleOfficialTemplateRefreshesBeforeRegisteringExistingImporterSource() {
        ApplicationTemplate approved = template("T");
        approved.setTemplateType("T");
        approved.setLastUpdateTime(new Date(System.currentTimeMillis() - TimeUnit.DAYS.toMillis(8)));
        stub(approved);
        Date refreshed = new Date();
        successfulSync(refreshed);
        ProjectArchivePackage archive = archive();
        Mockito.when(snapshots.readArchive(ID)).thenReturn(archive);
        Mockito.when(exchange.registerUpload(TARGET_ID, archive, developer)).thenReturn(JSONObject.of("uploadId", "frozen-source"));

        try (MockedStatic<SecurityMetadata> permissions = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertEquals("frozen-source", manager.prepareImport(ID, TARGET_ID, developer).getString("uploadId"));
            permissions.verify(() -> SecurityMetadata.assertAdminOrDeveloper(target.getTopUnit(), TARGET_ID, developer.getUserCode()));
        }
        Assertions.assertEquals(refreshed, approved.getLastUpdateTime());
        var ordered = Mockito.inOrder(snapshots, exchange);
        ordered.verify(snapshots).synchronize(Mockito.eq(approved), Mockito.any());
        ordered.verify(snapshots).readArchive(ID);
        ordered.verify(exchange).registerUpload(TARGET_ID, archive, developer);
    }

    @Test
    void unauthorizedTargetCannotTriggerSynchronizationOrReadSource() {
        ApplicationTemplate approved = template("T");
        approved.setTemplateType("T");
        stub(approved);
        try (MockedStatic<SecurityMetadata> permissions = Mockito.mockStatic(SecurityMetadata.class)) {
            permissions.when(() -> SecurityMetadata.assertAdminOrDeveloper(target.getTopUnit(), TARGET_ID, developer.getUserCode()))
                    .thenThrow(new ObjectException("denied"));
            Assertions.assertThrows(ObjectException.class, () -> manager.prepareImport(ID, TARGET_ID, developer));
        }
        Mockito.verifyNoInteractions(snapshots, exchange);
    }

    @Test
    void changedSourceIdentityDoesNotAllowDownloadOrImportOfThePreviousArchive() {
        ApplicationTemplate approved = template("T");
        stub(approved);
        Mockito.when(snapshots.readArchive(ID)).thenReturn(archive());
        source.setProjectIdentity("R".repeat(22));

        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            Assertions.assertThrows(ObjectException.class, () -> manager.prepareImport(ID, TARGET_ID, developer));
            Assertions.assertThrows(ObjectException.class, () -> manager.download(ID, administrator));
        }
        Mockito.verifyNoInteractions(exchange);
    }

    @Test
    void pendingTemplateDownloadsARegularImportableProjectZipAndStaysPrivate() throws Exception {
        ApplicationTemplate pending = template("A");
        stub(pending);
        Date refreshed = new Date();
        successfulSync(refreshed);
        ProjectArchivePackage archive = ProjectArchiveIO.readDirectory(Path.of(
                getClass().getClassLoader().getResource("project-version-v2/release-package").toURI()));
        JSONObject manifest = archive.manifest();
        ApplicationInfo archiveSource = app(manifest.getString("sourceApplicationId"), manifest.getString("sourceTopUnit"),
                manifest.getString("sourceProjectIdentity"));
        pending.setRelApplicationId(archiveSource.getApplicationId());
        Mockito.when(apps.getObjectById(archiveSource.getApplicationId())).thenReturn(archiveSource);
        Mockito.when(apps.getApplicationForUpdate(archiveSource.getApplicationId())).thenReturn(archiveSource);
        Mockito.when(snapshots.readArchive(ID)).thenReturn(archive);
        Mockito.when(snapshots.readArchiveIfPresent(ID)).thenReturn(archive);

        try (MockedStatic<SecurityMetadata> permissions = Mockito.mockStatic(SecurityMetadata.class)) {
            permissions.when(() -> SecurityMetadata.assertResourceAdmin(SYSTEM, developer.getUserCode()))
                    .thenThrow(new ObjectException("denied"));
            Assertions.assertThrows(ObjectException.class, () -> manager.download(ID, developer));
            Mockito.verifyNoInteractions(snapshots);
            ProjectArchivePackage downloaded = ProjectArchiveIO.readZip(manager.download(ID, administrator));
            Assertions.assertEquals(archive.manifest(), downloaded.manifest());
            Assertions.assertEquals(archive.filePaths(), downloaded.filePaths());
            Assertions.assertEquals("A", pending.getTemplateStatus());
            Assertions.assertEquals(refreshed, pending.getLastUpdateTime());
            Assertions.assertThrows(ObjectException.class, () -> manager.detail(ID, null));
            manager.download(ID, administrator);
        }

        var ordered = Mockito.inOrder(snapshots);
        ordered.verify(snapshots).synchronize(Mockito.eq(pending), Mockito.any());
        ordered.verify(snapshots).readArchive(ID);
        ordered.verify(snapshots).readArchiveIfPresent(ID);
        ordered.verifyNoMoreInteractions();
    }

    @Test
    void applySavesSuggestedTagsReviewUpdatesTypeAndTagsAndManagedListDetectsNewRelease() {
        ApplicationVersion v1 = new ApplicationVersion();
        v1.setAppVersionId("ver-1");
        v1.setVersionLabel("v1.0.0");
        v1.setTagName("V1");
        v1.setReleaseTime(new Date(1000L));
        ApplicationVersion v2 = new ApplicationVersion();
        v2.setAppVersionId("ver-2");
        v2.setVersionLabel("v1.1.0");
        v2.setTagName("V2");
        v2.setReleaseTime(new Date(2000L));
        try (MockedStatic<SecurityMetadata> ignored = Mockito.mockStatic(SecurityMetadata.class)) {
            Mockito.when(snapshots.latestRelease(source)).thenReturn(v1);
            JSONObject appStatus = manager.application(SOURCE_ID, developer);
            Assertions.assertEquals("v1.0.0", appStatus.getString("latestVersionLabel"));

            JSONObject submitted = manager.apply(SOURCE_ID,
                    JSONObject.of("templateName", "Tagged Template", "templateTags", List.of("财务", "审批")), developer);
            Assertions.assertEquals(List.of("财务", "审批"), submitted.getList("templateTags", String.class));

            ApplicationTemplate pending = template("A");
            pending.setTemplateTags("[\"财务\"]");
            stub(pending);
            successfulSync(new Date());
            JSONObject approved = manager.review(ID, JSONObject.of("approve", true,
                    "templateType", "T", "templateTags", List.of("财务", "官方推荐")), administrator);
            Assertions.assertEquals("T", approved.getString("templateType"));
            Assertions.assertEquals(List.of("财务", "官方推荐"), approved.getList("templateTags", String.class));

            ApplicationTemplate synced = template("T");
            synced.setTemplateStatus("T");
            Mockito.when(templates.listTemplates(false)).thenReturn(List.of(synced));
            Mockito.when(snapshots.readSummaryIfPresent(ID)).thenReturn(
                    new TemplateSnapshotManager.SnapshotSummary("ver-1", "v1.0.0", "V1", new Date()));
            Mockito.when(snapshots.latestRelease(source)).thenReturn(v2);

            JSONObject managedRow = manager.listManagedTemplates(administrator).getJSONObject(0);
            Assertions.assertEquals("v1.0.0", managedRow.getString("syncedVersionLabel"));
            Assertions.assertEquals("v1.1.0", managedRow.getString("latestVersionLabel"));
            Assertions.assertTrue(managedRow.getBooleanValue("hasNewVersion"));

            Mockito.when(snapshots.latestRelease(source)).thenReturn(v1);
            JSONObject upToDateRow = manager.listManagedTemplates(administrator).getJSONObject(0);
            Assertions.assertFalse(upToDateRow.getBooleanValue("hasNewVersion"));
        }
    }

    private void successfulSync(Date time) {
        TemplateSnapshotManager.Snapshot snapshot = new TemplateSnapshotManager.Snapshot("version", "release", "info", "digest", time);
        Mockito.when(snapshots.synchronize(Mockito.any(), Mockito.any())).thenAnswer(call -> {
            Consumer<TemplateSnapshotManager.Snapshot> callback = call.getArgument(1);
            callback.accept(snapshot);
            return snapshot;
        });
    }

    private void stub(ApplicationTemplate row) {
        Mockito.when(templates.getObjectById(ID)).thenReturn(row);
        Mockito.when(templates.getTemplateForUpdate(ID)).thenReturn(row);
        Mockito.when(templates.findApplicationTemplate(SOURCE_ID, true)).thenReturn(row);
    }

    private ApplicationTemplate template(String status) {
        ApplicationTemplate row = new ApplicationTemplate();
        row.setTemplateId(ID);
        row.setTemplateName("Template");
        row.setTemplateType("F");
        row.setTemplateStatus(status);
        row.setTemplateTags("[\"交易\"]");
        row.setRelApplicationId(source.getApplicationId());
        row.setGitUrl(REPOSITORY);
        row.setGitAccessToken("encrypted");
        return row;
    }

    private ProjectArchivePackage archive() {
        return new ProjectArchivePackage(JSONObject.of("sourceApplicationId", SOURCE_ID, "sourceTopUnit", source.getTopUnit(),
                "sourceProjectIdentity", source.getProjectIdentity()), Map.of());
    }

    private static ApplicationInfo app(String id, String tenant, String identity) {
        ApplicationInfo app = new ApplicationInfo();
        app.setApplicationId(id);
        app.setAppName(id);
        app.setTopUnit(tenant);
        app.setProjectIdentity(identity);
        app.setAppStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        return app;
    }

    private static UserInfo user(String code) {
        UserInfo user = new UserInfo();
        user.setUserCode(code);
        return user;
    }
}
