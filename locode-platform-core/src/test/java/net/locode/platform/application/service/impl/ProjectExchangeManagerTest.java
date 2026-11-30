package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ProjectReleaseManager;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Native selection and ZIP freeze are real; DAO and fixed-release lookup are read-only seams. */
class ProjectExchangeManagerTest {
    private ProjectExchangeManagerImpl manager;
    private ProjectSnapshotManagerImpl snapshots;
    private ProjectReleaseManager releases;
    private ApplicationInfo app;
    private UserInfo user;

    @BeforeEach
    void setup() {
        app = new ApplicationInfo(); app.setApplicationId("app"); app.setTopUnit("tenant"); app.setAppStatus("T");
        app.setProjectIdentity("ABCDEFGHIJKLMNOPQRSTUV"); app.setProjectRevision(3L);
        user = new UserInfo(); user.setUserCode("developer");
        ApplicationInfoDao applications = Mockito.mock(ApplicationInfoDao.class);
        Mockito.when(applications.getObjectById("app")).thenReturn(app);
        snapshots = Mockito.spy(new ProjectSnapshotManagerImpl()); releases = Mockito.mock(ProjectReleaseManager.class);
        Mockito.doAnswer(call -> snapshots.assemble(ProjectSnapshotManagerTest.mixed(), call.getArgument(1), user.getUserCode()))
                .when(snapshots).capture(Mockito.eq("app"), Mockito.any(), Mockito.same(user));
        manager = new ProjectExchangeManagerImpl();
        ReflectionTestUtils.setField(manager, "applications", applications);
        ReflectionTestUtils.setField(manager, "snapshots", snapshots); ReflectionTestUtils.setField(manager, "releases", releases);
    }

    @Test
    void rolePreviewExposesOnlyRealRoleNamesAndDoesNotInferNamesFromCodesOrGrants() {
        LoadedProject source = ProjectSnapshotManagerTest.mixed();
        List<SnapshotDefinition> definitions = new ArrayList<>(source.definitions());
        SnapshotDefinition role = definitions.stream().filter(value -> "role".equals(value.kind())
                && value.sourceKey().keySet().equals(java.util.Set.of("roleCode"))).findFirst().orElseThrow();
        role.body().put("roleName", "Application reviewers");
        SnapshotDefinition grant = definitions.stream().filter(value -> "role".equals(value.kind())
                && value.sourceKey().containsKey("optApiId")).findFirst().orElseThrow();
        grant.body().put("roleName", "This grant must never supply a role name");
        definitions.add(new SnapshotDefinition("role", JSONObject.of("roleCode", "unnamed"), "CURRENT", null, null, "PROJECT",
                JSONObject.of("roleCode", "unnamed", "roleType", "S", "applicationId", "app")));
        ProjectArchivePackage archive = snapshots.assemble(new LoadedProject(source.application(), source.workspace(), definitions, source.diagnostics()),
                new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "source");
        JSONObject manifestBefore = archive.manifest();
        JSONObject preview = ProjectExchangeManagerImpl.preview(archive);
        List<JSONObject> rows = preview.getJSONArray("objects").stream().map(JSONObject.class::cast)
                .filter(value -> "role".equals(value.getJSONObject("objectKey").getString("kind"))).toList();
        JSONObject named = rows.stream().filter(value -> value.getJSONObject("sourceKey").equals(role.sourceKey())).findFirst().orElseThrow();
        JSONObject unnamed = rows.stream().filter(value -> "unnamed".equals(value.getJSONObject("sourceKey").getString("roleCode"))).findFirst().orElseThrow();
        JSONObject power = rows.stream().filter(value -> value.getJSONObject("sourceKey").containsKey("optApiId")).findFirst().orElseThrow();
        Assertions.assertEquals("Application reviewers", named.getString("roleName"));
        Assertions.assertFalse(unnamed.containsKey("roleName"));
        Assertions.assertFalse(power.containsKey("roleName"));
        Assertions.assertEquals(manifestBefore, archive.manifest(), "Preview metadata must not mutate the frozen package");
    }

    @Test
    void databaseMappingPreviewShowsFrozenIdentityWithoutConnectionPropertiesOrChangingArchive() throws Exception {
        LoadedProject source = ProjectSnapshotManagerTest.mixed();
        SnapshotDefinition service = source.definitions().stream().filter(value -> "service".equals(value.kind())).findFirst().orElseThrow();
        service.body().put("serviceName", "Source database");
        service.body().put("serviceType", "D");
        service.body().put("serviceProperties", JSONObject.of("password", "not-for-preview"));
        ProjectArchivePackage archive = snapshots.assemble(source, new ProjectSnapshotRequest(
                ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "source");
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject uploaded = manager.upload("app", ProjectArchiveIO.writeZip(archive), user);
            JSONObject row = uploaded.getJSONArray("objects").stream().map(JSONObject.class::cast)
                    .filter(value -> "service".equals(value.getJSONObject("objectKey").getString("kind"))).findFirst().orElseThrow();
            Assertions.assertEquals("Source database", row.getString("serviceName"));
            Assertions.assertEquals("D", row.getString("serviceType"));
            Assertions.assertFalse(row.containsKey("serviceProperties"));
            Assertions.assertFalse(row.containsKey("password"));
            Assertions.assertFalse(row.toJSONString().contains("not-for-preview"));
            Assertions.assertEquals(1, uploaded.getIntValue("databaseCount"));
            Assertions.assertEquals(1, uploaded.getJSONObject("counts").getIntValue("databases"));
            Assertions.assertEquals("service", uploaded.getJSONArray("databases").getJSONObject(0).getString("serviceId"));
            Assertions.assertFalse(uploaded.getJSONArray("databases").toJSONString().contains("not-for-preview"));
            Assertions.assertEquals(archive.manifest(), manager.uploadedArchive("app", uploaded.getString("uploadId"), user).manifest());
        }
    }

    @Test
    void exchangePreservesReadinessDiagnosticsWithoutTreatingThemAsFormatErrors() throws Exception {
        ProjectArchivePackage captured = snapshots.assemble(ProjectSnapshotManagerTest.mixed(), new ProjectSnapshotRequest(
                ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "developer");
        JSONObject manifest = captured.manifest();
        manifest.getJSONObject("coverage").getJSONArray("diagnostics").add(JSONObject.of("code", "DEVELOPMENT_NOT_READY", "severity", "ERROR", "message", "Unresolved reference"));
        ProjectArchivePackage archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, captured.files()));
        Mockito.doReturn(archive).when(snapshots).capture(Mockito.eq("app"), Mockito.any(), Mockito.same(user));
        byte[] versionZip = ProjectArchiveIO.writeZip(archive);
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject sources = manager.exportSources("app", "CURRENT", null, user);
            Assertions.assertEquals("FULL", sources.getString("packageScope"));
            Assertions.assertTrue(sources.getJSONObject("coverage").getJSONArray("diagnostics").stream().anyMatch(value -> "DEVELOPMENT_NOT_READY".equals(((JSONObject) value).getString("code")) && "ERROR".equals(((JSONObject) value).getString("severity"))));
            Assertions.assertTrue(manager.upload("app", versionZip, user).getBooleanValue("canPlan"));
            JSONObject plan = manager.exportPlan("app", current("ALL", new JSONArray()), user);
            Assertions.assertTrue(plan.getBooleanValue("canDownload"));
            ProjectArchivePackage downloaded = ProjectArchiveIO.readZip(manager.download("app", plan.getString("planId"), user));
            Assertions.assertEquals(archive.manifest(), downloaded.manifest());
        }
    }

    @Test
    void currentFullDownloadKeepsFrozenNativeBytesDespiteSubsequentEditsAndNeverUsesReleaseOrGit() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject plan = manager.exportPlan("app", current("ALL", new JSONArray()), user);
            Assertions.assertTrue(plan.getBooleanValue("canDownload")); Assertions.assertEquals("FULL", plan.getString("packageScope"));
            Mockito.doThrow(new AssertionError("Download must use the frozen archive")).when(snapshots).capture(Mockito.anyString(), Mockito.any(), Mockito.any());
            app.setProjectRevision(4L);
            ProjectArchivePackage downloaded = ProjectArchiveIO.readZip(manager.download("app", plan.getString("planId"), user));
            Assertions.assertEquals(plan.getString("contentDigest"), downloaded.manifest().getString("contentDigest"));
            Assertions.assertEquals("3", downloaded.manifest().getString("captureRevision"));
            Assertions.assertTrue(new String(downloaded.files().get("业务/类别/类别.page.json"), java.nio.charset.StandardCharsets.UTF_8).contains("\n"));
            Assertions.assertFalse(ProjectArchiveIO.decodeDefinitions(downloaded).stream()
                    .anyMatch(value -> "table".equals(value.objectKey().getString("kind")) && "DRAFT".equals(value.state())));
            Mockito.verify(snapshots).capture(Mockito.eq("app"), Mockito.argThat(request -> request.snapshotType() == ProjectSnapshotRequest.SnapshotType.CURRENT), Mockito.same(user));
            Mockito.verifyNoInteractions(releases);
        }
    }

    @Test
    void currentDirectorySelectionAddsForwardDependenciesAndOmitsFullWorkspaceAndOtherPages() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject plan = manager.exportPlan("app", current("SELECTED", JSONArray.of("category-directory")), user);
            ProjectArchivePackage archive = ProjectArchiveIO.readZip(manager.download("app", plan.getString("planId"), user));
            Assertions.assertEquals("PARTIAL", archive.manifest().getString("packageScope"));
            Assertions.assertFalse(archive.files().containsKey(".locode/workspace.json"));
            List<ProjectArchiveIO.DecodedDefinition> definitions = ProjectArchiveIO.decodeDefinitions(archive);
            Assertions.assertTrue(definitions.stream().anyMatch(value -> "api".equals(value.objectKey().getString("kind")) && "api-cycle-b".equals(value.sourceKey().getString("optApiId"))));
            Assertions.assertFalse(definitions.stream().anyMatch(value -> "page-unrelated".equals(value.sourceKey().getString("pageId"))));
        }
    }

    @Test
    void releaseDirectoryExportSelectsOnlyTheFixedVersionWithoutSamplingCurrentSource() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage release = snapshots.assemble(ProjectSnapshotManagerTest.mixed(),
                    new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.RELEASE, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "publisher");
            Mockito.when(releases.getReleasedArchive("app", "release-1", user)).thenReturn(release);
            Mockito.when(releases.get("app", "release-1", user)).thenReturn(JSONObject.of("commitId", "a".repeat(40)));
            Mockito.doThrow(new AssertionError("Fixed release export must not capture DB")).when(snapshots).capture(Mockito.anyString(), Mockito.any(), Mockito.any());
            JSONObject body = JSONObject.of("sourceType", "RELEASE", "versionId", "release-1", "selection", selection("SELECTED", JSONArray.of("category-directory")));
            JSONObject plan = manager.exportPlan("app", body, user);
            ProjectArchivePackage exported = ProjectArchiveIO.readZip(manager.download("app", plan.getString("planId"), user));
            Assertions.assertEquals("RELEASE", exported.manifest().getString("snapshotType"));
            Assertions.assertEquals("PARTIAL", exported.manifest().getString("packageScope"));
            Assertions.assertEquals("publisher", exported.manifest().getString("createdBy"));
            Assertions.assertEquals("a".repeat(40), plan.getString("sourceCommitId"));
            Assertions.assertFalse(exported.files().containsKey(".locode/workspace.json"));
            Mockito.verify(snapshots, Mockito.never()).capture(Mockito.anyString(), Mockito.any(), Mockito.any());
        }
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void zipUploadAndServerRegistrationUseTheSameTargetScopedFrozenSource(boolean serverSource) throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            ProjectArchivePackage original = snapshots.assemble(ProjectSnapshotManagerTest.mixed(),
                    new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.DRAFT, ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), "source");
            JSONObject uploaded = serverSource ? manager.registerUpload("app", original, user)
                    : manager.upload("app", ProjectArchiveIO.writeZip(original), user);
            ProjectArchivePackage frozen = manager.uploadedArchive("app", uploaded.getString("uploadId"), user);
            Assertions.assertEquals(original.manifest(), frozen.manifest());
            for (Map.Entry<String, byte[]> file : original.files().entrySet()) Assertions.assertArrayEquals(file.getValue(), frozen.files().get(file.getKey()));
            UserInfo other = new UserInfo(); other.setUserCode("other");
            Assertions.assertThrows(ObjectException.class, () -> manager.uploadedArchive("app", uploaded.getString("uploadId"), other));
            app.setProjectIdentity("ZYXWVUTSRQPONMLKJIHGFE");
            Assertions.assertThrows(ObjectException.class, () -> manager.uploadedArchive("app", uploaded.getString("uploadId"), user));
            Mockito.verifyNoInteractions(releases);
            Mockito.verify(snapshots, Mockito.never()).capture(Mockito.anyString(), Mockito.any(), Mockito.any());
        }
    }

    @Test
    void staleOrCoercedSelectionIsRejectedBeforeCapturingOrReadingRelease() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            JSONObject stale = current("ALL", new JSONArray()); stale.put("sourceRevision", "2");
            Assertions.assertThrows(ObjectException.class, () -> manager.exportPlan("app", stale, user));
            JSONObject numeric = current("ALL", new JSONArray()); numeric.put("sourceRevision", 3);
            Assertions.assertThrows(ObjectException.class, () -> manager.exportPlan("app", numeric, user));
            JSONObject version = JSONObject.of("sourceType", "RELEASE", "versionId", 123, "selection", selection("ALL", new JSONArray()));
            Assertions.assertThrows(ObjectException.class, () -> manager.exportPlan("app", version, user));
            Assertions.assertThrows(ObjectException.class, () -> manager.exportPlan("app", current("SELECTED", new JSONArray()), user));
            Mockito.verify(snapshots, Mockito.never()).capture(Mockito.anyString(), Mockito.any(), Mockito.any()); Mockito.verifyNoInteractions(releases);
        }
    }

    private static JSONObject current(String mode, JSONArray nodes) { return JSONObject.of("sourceType", "CURRENT", "sourceRevision", "3", "selection", selection(mode, nodes)); }
    private static JSONObject selection(String mode, JSONArray nodes) { return JSONObject.of("mode", mode, "nodeIds", nodes, "objectKeys", new JSONArray()); }
}
