package net.locode.platform.application.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import jakarta.persistence.Column;
import jakarta.persistence.Id;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.application.dao.ApplicationVersionDao;
import net.locode.platform.application.dao.ApplicationVersionOperationDao;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.application.po.ApplicationVersionOperation;
import net.locode.platform.application.service.ApplicationVersionOperationManager;
import net.locode.platform.application.service.GitRepoManager;
import net.locode.platform.application.service.ProjectSnapshotManager;
import net.locode.platform.application.service.ProjectVersionArtifactManager;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.system.po.UserInfo;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.io.IOException;
import java.lang.reflect.Field;
import java.util.*;
import java.util.concurrent.Callable;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/** Real platform/journal/version SQL and transaction boundaries; Git transport is the external seam. */
class ProjectReleaseManagerH2Test {
    private static final String IDENTITY = "ABCDEFGHIJKLMNOPQRSTUV", REPOSITORY = "b".repeat(64), COMMIT = "c".repeat(40), TAG = "d".repeat(40);

    @Test void previewFreezesFormalContentForDownloadAndRejectsConfirmationAfterAChange() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Environment env = environment();
            JSONObject preview = env.manager.plan("app", env.user);

            Assertions.assertTrue(Collections.disjoint(preview.keySet(), Set.of("versionLabel", "note", "tagName")));
            Assertions.assertEquals(JSONObject.of("objects", 1, "files", 2), preview.getJSONObject("counts"));
            Assertions.assertEquals(env.archive.manifest().getString("contentDigest"), preview.getString("contentDigest"));
            Mockito.verify(env.git, Mockito.never()).readTag(Mockito.any(), Mockito.anyString());
            String planId = preview.getString("planId");
            Map<String, byte[]> changed = new LinkedHashMap<>(env.archive.files());
            changed.put(".locode/application.json", ProjectArchiveSupport.canonicalBytes(JSONObject.of(
                    "applicationId", "app", "appSetUp", JSONObject.of("pageCode", "new-home"))));
            Mockito.when(env.snapshots.capture(Mockito.anyString(), Mockito.any(), Mockito.any()))
                    .thenReturn(ProjectArchiveIO.prepare(new ProjectArchivePackage(env.archive.manifest(), changed)));
            ProjectArchivePackage zip = ProjectArchiveIO.readZip(env.manager.downloadPlan("app", planId, env.user));
            Assertions.assertEquals(preview.getString("contentDigest"), zip.manifest().getString("contentDigest"));
            Assertions.assertEquals("RELEASE", zip.manifest().getString("snapshotType"));
            Assertions.assertEquals(preview.getJSONObject("counts").getIntValue("objects"), zip.manifest().getJSONArray("objects").size());
            Assertions.assertEquals(preview.getJSONObject("counts").getIntValue("files"), zip.files().size());
            Mockito.verify(env.snapshots).capture("app", new ProjectSnapshotRequest(ProjectSnapshotRequest.SnapshotType.RELEASE,
                    ProjectSnapshotRequest.SelectionMode.ALL, List.of(), List.of()), env.user);
            Mockito.verifyNoMoreInteractions(env.snapshots);
            UserInfo colleague = new UserInfo(); colleague.setUserCode("another-developer");
            Assertions.assertThrows(ObjectException.class, () -> env.manager.downloadPlan("app", planId, colleague));
            Assertions.assertThrows(ObjectException.class, () -> env.manager.downloadPlan("app", "unknown", env.user));
            Assertions.assertEquals("RELEASE_PLAN_STALE", Assertions.assertThrows(ObjectException.class,
                    () -> env.manager.execute("app", command(preview, "1.0.0"), env.user)).getObjectData());
            Mockito.verifyNoInteractions(env.artifacts);
            Assertions.assertEquals(0, env.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION", Integer.class));
            Assertions.assertEquals(0, env.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class));
        }
    }

    @Test void unavailableRemoteAllowsFrozenDownloadAndRequiresANewPlanBeforePublishing() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Environment env = environment();
            Mockito.doThrow(new IOException("unreachable")).doReturn(JSONObject.of("releaseHead", null))
                    .when(env.git).getRemoteStatus(Mockito.any());
            JSONObject preview = env.manager.plan("app", env.user);
            Assertions.assertFalse(preview.getBooleanValue("canExecute"));
            Assertions.assertEquals("GIT_BASELINE_UNAVAILABLE", preview.getJSONArray("diagnostics").getJSONObject(0).getString("code"));
            ProjectArchivePackage zip = ProjectArchiveIO.readZip(env.manager.downloadPlan("app", preview.getString("planId"), env.user));
            Assertions.assertEquals(preview.getString("contentDigest"), zip.manifest().getString("contentDigest"));
            Assertions.assertThrows(ObjectException.class, () -> env.manager.execute("app", command(preview, "1"), env.user));
            Assertions.assertEquals(0, env.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class));
            Mockito.doThrow(new IOException("initial fetch unreachable")).doReturn(JSONObject.of("head", null))
                    .when(env.git).getRepositoryStatus(Mockito.any(), Mockito.anyString());
            JSONObject firstFetch = env.manager.plan("app", env.user);
            Assertions.assertFalse(firstFetch.getBooleanValue("canExecute"));
            Assertions.assertEquals(preview.get("counts"), firstFetch.get("counts"));
            Assertions.assertTrue(env.manager.plan("app", env.user).getBooleanValue("canExecute"));
        }
    }

    @Test void releaseStoresPublishedContentWithoutRepeatingEditorValueChecks() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Environment env = environment();
            JSONObject manifest = env.archive.manifest();
            manifest.getJSONObject("coverage").getJSONArray("diagnostics").add(JSONObject.of(
                    "code", "snapshot.dependency_missing", "severity", "ERROR",
                    "message", "Editor or runtime owns parameter validation",
                    "referencePath", "$.schemaProps.gatewayEditorDocument.nodes[24].config.databaseId"));
            JSONObject applicationKey = manifest.getJSONArray("objects").getJSONObject(0).getJSONObject("objectKey");
            manifest.getJSONArray("dependencies").add(JSONObject.of("fromObjectKey", applicationKey,
                    "toObjectKey", JSONObject.of("kind", "service", "portableKey", "runtime-service"),
                    "referencePath", "$.appSetUp.runtimeService", "dependencyType", "RESOURCE", "required", true));
            Map<String, byte[]> files = new LinkedHashMap<>(env.archive.files());
            JSONObject body = JSONObject.parseObject(new String(files.get(".locode/application.json"), java.nio.charset.StandardCharsets.UTF_8));
            JSONObject setup = JSONObject.of("loginPage", "original-runtime-value", "extension",
                    JSONObject.of("__type__", "variable-template", "value", "currentProject.settings"));
            body.put("appSetUp", setup); files.put(".locode/application.json", ProjectArchiveSupport.canonicalBytes(body));
            ProjectArchivePackage raw = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
            Mockito.when(env.snapshots.capture(Mockito.anyString(), Mockito.any(), Mockito.any())).thenReturn(raw);
            JSONObject plan = env.manager.plan("app", env.user);
            Assertions.assertTrue(plan.getBooleanValue("canExecute"));
            Assertions.assertTrue(plan.getJSONArray("diagnostics").isEmpty());
            JSONObject receipt = env.manager.execute("app", command(plan, "0.01"), env.user);
            Assertions.assertEquals("SUCCEEDED", receipt.getString("state"));
            ApplicationVersion version = env.versions.findByOperation(receipt.getString("operationId"), false);
            Assertions.assertEquals("V0.01", version.getTagName());
            ProjectArchivePackage historical = env.manager.getReleasedArchive("app", version.getAppVersionId(), env.user);
            JSONObject saved = JSONObject.parseObject(new String(historical.files().get(".locode/application.json"), java.nio.charset.StandardCharsets.UTF_8));
            Assertions.assertEquals(setup, saved.getJSONObject("appSetUp"));
            Assertions.assertArrayEquals(raw.files().get(".locode/application.json"), historical.files().get(".locode/application.json"));
        }
    }

    @Test void releaseFinalizesVersionAndReceiptAndRedeliveryNeverResamples() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Environment env = environment(); JSONObject command = env.command("1.0.0");
            JSONObject receipt = env.manager.execute("app", command, env.user);
            Assertions.assertEquals("SUCCEEDED", receipt.getString("state"));
            ApplicationVersionOperation operation = env.operations.getObjectById(receipt.getString("operationId"));
            ApplicationVersion version = env.versions.findByOperation(operation.getOperationId(), false);
            Assertions.assertEquals("RELEASED", version.getReleaseState()); Assertions.assertNotNull(version.getReleaseTime());
            Assertions.assertEquals(COMMIT, version.getGitCommitId()); Assertions.assertEquals(TAG, version.getTagObjectId());
            Assertions.assertEquals(version.getAppVersionId(), operation.getResultJson().getString("versionId"));
            Assertions.assertTrue(operation.getResultJson().getBooleanValue("remoteVerified"));
            Assertions.assertEquals("Release 1.0.0", version.getNoteInfo());
            Assertions.assertEquals(command, receipt.getJSONObject("tracking").getJSONObject("command"));
            ApplicationVersionOperationManager journal = (ApplicationVersionOperationManager) ReflectionTestUtils.getField(env.manager, "operationManager");
            Assertions.assertEquals("EXISTING", journal.resolveUnaccepted("app", receipt.getJSONObject("tracking"), env.user).getString("resolution"));
            env.jdbc.update("update F_APPLICATION_INFO set PROJECT_REVISION=4,GENERATION=8 where APPLICATION_ID='app'");
            Mockito.when(env.snapshots.capture(Mockito.anyString(), Mockito.any(), Mockito.any())).thenThrow(new AssertionError("Redelivery must not capture DB"));
            ((Map<?, ?>) ReflectionTestUtils.getField(env.manager, "plans")).clear();
            Assertions.assertEquals(receipt, env.manager.execute("app", command, env.user));
            Assertions.assertEquals(1, env.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION", Integer.class));
            Assertions.assertEquals(1, env.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class));
            for (String field : List.of("versionLabel", "note")) {
                JSONObject different = new JSONObject(command); different.put(field, "changed");
                Assertions.assertThrows(ObjectException.class, () -> env.manager.execute("app", different, env.user));
                Assertions.assertThrows(ObjectException.class, () -> journal.resolveUnaccepted("app", JSONObject.of("kind", "release", "command", different), env.user));
            }
            Mockito.verify(env.git, Mockito.times(1)).createSnapshotCommit(Mockito.any(), Mockito.anyMap(), Mockito.anyString(), Mockito.isNull(), Mockito.anyString(), Mockito.anyString());
        }
    }

    @Test void disabledRemoteCompletesLocalReleaseAndHistoricalReadSurvivesAnotherRemoteConfiguration() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Environment env = environment();
            env.jdbc.update("update F_APPLICATION_INFO set GIT_CONFIG=? where APPLICATION_ID='app'", GitConfigValidator.defaults(IDENTITY).toJSONString());
            Mockito.doThrow(new AssertionError("Local release must not read a remote")).when(env.git).getRemoteStatus(Mockito.any());
            JSONObject receipt = env.manager.execute("app", env.command("local-1"), env.user);
            Assertions.assertEquals("SUCCEEDED", receipt.getString("state"));
            ApplicationVersionOperation operation = env.operations.getObjectById(receipt.getString("operationId"));
            ApplicationVersion version = env.versions.findByOperation(operation.getOperationId(), false);
            Assertions.assertEquals("RELEASED", version.getReleaseState());
            Assertions.assertEquals("LOCAL_ONLY", operation.getResultJson().getString("syncStatus"));
            Assertions.assertEquals(Boolean.FALSE, operation.getResultJson().get("remoteVerified"));
            Assertions.assertEquals(COMMIT, version.getGitCommitId()); Assertions.assertEquals(TAG, version.getTagObjectId());
            Assertions.assertFalse(operation.getFrozenInputJson().getJSONObject("repository").getBooleanValue("enabled"));
            JSONObject remote = GitConfigValidator.defaults(IDENTITY); remote.put("enabled", true);
            remote.put("repositoryUrl", "https://git.example/unavailable/new.git");
            env.jdbc.update("update F_APPLICATION_INFO set GIT_CONFIG=?,GIT_CONFIG_REVISION=2 where APPLICATION_ID='app'", remote.toJSONString());
            Mockito.when(env.git.repositoryKey(Mockito.any())).thenAnswer(call -> ((ApplicationInfo) call.getArgument(0)).getGitConfig().getBooleanValue("enabled") ? "e".repeat(64) : REPOSITORY);
            Assertions.assertEquals(version.getContentDigest(), env.manager.getReleasedArchive("app", version.getAppVersionId(), env.user).manifest().getString("contentDigest"));
            Mockito.verify(env.git, Mockito.never()).getRemoteStatus(Mockito.any());
            Mockito.verify(env.git, Mockito.never()).getRemoteTagStatus(Mockito.any(), Mockito.anyString());
            Mockito.verify(env.git, Mockito.never()).pushBranch(Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.any());
            Mockito.verify(env.git, Mockito.never()).pushTag(Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString());
        }
    }

    @Test void completedLocalTagCanRepairFinalDatabaseReceiptAfterBranchAdvancesWithoutGitReplay() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Environment env = environment();
            env.jdbc.update("update F_APPLICATION_INFO set GIT_CONFIG=? where APPLICATION_ID='app'", GitConfigValidator.defaults(IDENTITY).toJSONString());
            ApplicationVersionDao flaky = Mockito.spy(env.versions); AtomicBoolean failFinal = new AtomicBoolean(true);
            Mockito.doAnswer(call -> {
                ApplicationVersion value = call.getArgument(0);
                if ("RELEASED".equals(value.getReleaseState()) && failFinal.getAndSet(false)) throw new IllegalStateException("Synthetic final DB failure");
                return call.callRealMethod();
            }).when(flaky).compareAndSet(Mockito.any(), Mockito.anyString());
            ReflectionTestUtils.setField(env.manager, "versionDao", flaky);
            JSONObject receipt = env.manager.execute("app", env.command("local-repair"), env.user);
            String id = receipt.getString("operationId");
            Assertions.assertEquals("NEEDS_REVIEW", receipt.getString("state")); Assertions.assertEquals("TAG_CREATED", receipt.getString("phase"));
            Mockito.when(env.git.getRepositoryStatus(Mockito.any(), Mockito.anyString())).thenReturn(JSONObject.of("head", "e".repeat(40)));
            Mockito.when(env.snapshots.capture(Mockito.anyString(), Mockito.any(), Mockito.any())).thenThrow(new AssertionError("Receipt repair must not recapture"));
            Mockito.clearInvocations(env.git);
            Assertions.assertEquals("SUCCEEDED", env.manager.retry("app", id, env.user).getString("state"));
            Assertions.assertEquals("RELEASED", env.versions.findByOperation(id, false).getReleaseState());
            Assertions.assertEquals("LOCAL_ONLY", env.operations.getObjectById(id).getResultJson().getString("syncStatus"));
            Mockito.verify(env.git, Mockito.never()).createSnapshotCommit(Mockito.any(), Mockito.anyMap(), Mockito.anyString(), Mockito.any(), Mockito.anyString(), Mockito.anyString());
            Mockito.verify(env.git, Mockito.never()).createAnnotatedTag(Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString());
            Mockito.verify(env.git, Mockito.never()).pushBranch(Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.any());
        }
    }

    @Test void identicalLocalTagNamesInDifferentProjectsDoNotCompeteForTheEmptyRemoteIdentity() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Environment env = environment();
            env.jdbc.update("update F_APPLICATION_INFO set GIT_CONFIG=? where APPLICATION_ID='app'", GitConfigValidator.defaults(IDENTITY).toJSONString());
            JSONObject first = env.manager.execute("app", env.command("local-shared-tag"), env.user);
            String other = "other", identity = "Z".repeat(22), otherCommit = "e".repeat(40), otherTagId = "f".repeat(40);
            env.jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION,GIT_CONFIG_REVISION,GIT_CONFIG) values (?,?,?,?,?,?,?,?)",
                    other, "tenant", "T", identity, 3L, 7L, 1L, GitConfigValidator.defaults(identity).toJSONString());
            Map<String, byte[]> files = new LinkedHashMap<>(env.archive.files()); JSONObject application = com.alibaba.fastjson2.JSON.parseObject(files.get(".locode/application.json"));
            application.put("applicationId", other); files.put(".locode/application.json", ProjectArchiveSupport.canonicalBytes(application));
            JSONObject manifest = env.archive.manifest(); manifest.put("sourceApplicationId", other); manifest.put("sourceProjectIdentity", identity);
            JSONObject key = JSONObject.of("kind", "application", "portableKey", other), object = manifest.getJSONArray("objects").getJSONObject(0);
            object.put("objectKey", key); object.put("sourceKey", JSONObject.of("applicationId", other)); manifest.getJSONObject("coverage").put("included", JSONArray.of(key));
            ProjectArchivePackage archive = ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
            Mockito.when(env.snapshots.capture(Mockito.eq(other), Mockito.any(), Mockito.any())).thenReturn(archive);
            AtomicReference<String> head = new AtomicReference<>(); AtomicReference<JSONObject> tag = new AtomicReference<>();
            AtomicReference<Map<String, byte[]>> tree = new AtomicReference<>();
            Mockito.doAnswer(call -> JSONObject.of("head", head.get())).when(env.git).getRepositoryStatus(Mockito.argThat(app -> app != null && other.equals(app.getApplicationId())), Mockito.anyString());
            Mockito.doAnswer(call -> {
                tree.set(call.getArgument(1)); head.set(otherCommit); return JSONObject.of("commitId", otherCommit);
            }).when(env.git).createSnapshotCommit(Mockito.argThat(app -> app != null && other.equals(app.getApplicationId())), Mockito.anyMap(), Mockito.anyString(), Mockito.any(), Mockito.anyString(), Mockito.anyString());
            Mockito.doAnswer(call -> tree.get()).when(env.git).readCommit(Mockito.argThat(app -> app != null && other.equals(app.getApplicationId())), Mockito.eq(otherCommit));
            Mockito.doAnswer(call -> tag.get()).when(env.git).readTag(Mockito.argThat(app -> app != null && other.equals(app.getApplicationId())), Mockito.anyString());
            Mockito.doAnswer(call -> {
                tag.set(JSONObject.of("tagName", call.getArgument(1), "commitId", otherCommit, "tagObjectId", otherTagId, "operationId", call.getArgument(3))); return tag.get();
            }).when(env.git).createAnnotatedTag(Mockito.argThat(app -> app != null && other.equals(app.getApplicationId())), Mockito.anyString(), Mockito.eq(otherCommit), Mockito.anyString(), Mockito.anyString());
            JSONObject command = command(env.manager.plan(other, env.user), "local-shared-tag");
            JSONObject second = env.manager.execute(other, command, env.user);
            Assertions.assertEquals("SUCCEEDED", first.getString("state")); Assertions.assertEquals("SUCCEEDED", second.getString("state"));
            Assertions.assertEquals(2, env.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION where TAG_NAME='Vlocal-shared-tag' and RELEASE_STATE='RELEASED'", Integer.class));
            Assertions.assertEquals(REPOSITORY, env.versions.findByOperation(first.getString("operationId"), false).getRepositoryKey());
            Assertions.assertEquals(REPOSITORY, env.versions.findByOperation(second.getString("operationId"), false).getRepositoryKey());
        }
    }

    @Test void tagPushFailureKeepsLocalEvidenceAndRetryUsesOnlyFrozenPackage() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Environment env = environment(); env.failTag.set(true);
            JSONObject receipt = env.manager.execute("app", env.command("2.0.0"), env.user);
            Assertions.assertEquals("NEEDS_REVIEW", receipt.getString("state")); Assertions.assertEquals("BRANCH_PUSHED", receipt.getString("phase"));
            ApplicationVersionOperation original = env.operations.getObjectById(receipt.getString("operationId"));
            Assertions.assertEquals(COMMIT, original.getCheckpointJson().getString("commitId"));
            Assertions.assertEquals(TAG, original.getCheckpointJson().getString("tagObjectId"));
            Assertions.assertEquals("SYNC_PENDING", env.versions.findByOperation(original.getOperationId(), false).getReleaseState());
            Mockito.when(env.snapshots.capture(Mockito.anyString(), Mockito.any(), Mockito.any())).thenThrow(new AssertionError("Retry must not capture DB"));
            ((Map<?, ?>) ReflectionTestUtils.getField(env.manager, "plans")).clear();
            JSONObject complete = env.manager.retry("app", original.getOperationId(), env.user);
            Assertions.assertEquals("SUCCEEDED", complete.getString("state"));
            Assertions.assertEquals("RELEASED", env.versions.findByOperation(original.getOperationId(), false).getReleaseState());
            Mockito.verify(env.snapshots, Mockito.times(2)).capture(Mockito.eq("app"), Mockito.argThat(request -> request.snapshotType() == ProjectSnapshotRequest.SnapshotType.RELEASE), Mockito.same(env.user));
            Mockito.verify(env.git, Mockito.times(1)).createAnnotatedTag(Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString());
            Mockito.verify(env.artifacts, Mockito.times(1)).read(original.getArtifactKey(), original.getContentDigest());
        }
    }

    @Test void stoppingIncompleteReleasePreservesReservationAndTagWithoutMarkingVersionReleased() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Environment env = environment(); env.failTag.set(true);
            JSONObject pending = env.manager.execute("app", env.command("stopped-release"), env.user);
            String id = pending.getString("operationId");
            ApplicationVersion before = env.versions.findByOperation(id, false);
            Assertions.assertEquals("SYNC_PENDING", before.getReleaseState());
            Assertions.assertEquals("BRANCH_PUSHED", pending.getString("phase"));
            Mockito.clearInvocations(env.git);
            ApplicationVersionOperationManager journal = (ApplicationVersionOperationManager) ReflectionTestUtils.getField(env.manager, "operationManager");
            JSONObject stopped = journal.abandonGitSync("app", id, JSONObject.of("expectedState", "NEEDS_REVIEW",
                    "expectedPhase", "BRANCH_PUSHED", "confirmStopGitSync", true), env.user);
            Assertions.assertEquals("ABANDONED", stopped.getString("state"));
            Assertions.assertFalse(stopped.getBooleanValue("dbApplied"));
            Assertions.assertEquals("GIT_SYNC_ABANDONED", stopped.getString("syncStatus"));
            Assertions.assertEquals(COMMIT, stopped.getJSONObject("checkpoint").getString("commitId"));
            Assertions.assertEquals(TAG, stopped.getJSONObject("checkpoint").getString("tagObjectId"));
            ApplicationVersion after = env.versions.findByOperation(id, false);
            Assertions.assertEquals(before.getReleaseState(), after.getReleaseState());
            Assertions.assertEquals(before.getVersionLabel(), after.getVersionLabel());
            Assertions.assertEquals(before.getGitCommitId(), after.getGitCommitId());
            Assertions.assertEquals(before.getTagName(), after.getTagName());
            Assertions.assertEquals(before.getTagObjectId(), after.getTagObjectId());
            Assertions.assertNull(after.getReleaseTime());
            Assertions.assertThrows(com.centit.support.common.ObjectException.class, () -> env.manager.getReleasedArchive("app", after.getAppVersionId(), env.user));
            Assertions.assertEquals(stopped, env.manager.retry("app", id, env.user));
            Mockito.verifyNoInteractions(env.git);
        }
    }

    @Test void changedConfigurationBlocksRetryBeforeReadingOrWritingArtifacts() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Environment env = environment(); env.failTag.set(true);
            JSONObject receipt = env.manager.execute("app", env.command("3.0.0"), env.user);
            env.jdbc.update("update F_APPLICATION_INFO set GIT_CONFIG_REVISION=2 where APPLICATION_ID='app'");
            Assertions.assertThrows(com.centit.support.common.ObjectException.class, () -> env.manager.retry("app", receipt.getString("operationId"), env.user));
            Mockito.verify(env.artifacts, Mockito.never()).read(Mockito.anyString(), Mockito.anyString());
            Assertions.assertEquals("NEEDS_REVIEW", env.operations.getObjectById(receipt.getString("operationId")).getOperationState());
        }
    }

    @Test void anotherAuthorizedDeveloperDownloadsFixedHistoricalRepositoryWithoutCredentials() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Environment env = environment(); JSONObject receipt = env.manager.execute("app", env.command("4.0.0"), env.user);
            ApplicationVersion version = env.versions.findByOperation(receipt.getString("operationId"), false);
            JSONObject newConfig = GitConfigValidator.defaults(IDENTITY); newConfig.put("enabled", true); newConfig.put("repositoryUrl", "https://git.example/other/repository.git");
            env.jdbc.update("update F_APPLICATION_INFO set GIT_CONFIG=?,GIT_CONFIG_REVISION=2 where APPLICATION_ID='app'", newConfig.toJSONString());
            Mockito.when(env.git.repositoryKey(Mockito.any())).thenAnswer(invocation -> ((ApplicationInfo) invocation.getArgument(0)).getGitConfig().getString("repositoryUrl").contains("/other/") ? "e".repeat(64) : REPOSITORY);
            UserInfo developer = new UserInfo(); developer.setUserCode("other-developer");
            Mockito.clearInvocations(env.git);
            ProjectArchivePackage historical = env.manager.getReleasedArchive("app", version.getAppVersionId(), developer);
            Assertions.assertEquals(version.getContentDigest(), historical.manifest().getString("contentDigest"));
            Mockito.verify(env.git).readCommit(Mockito.argThat(app -> "https://git.example/group/repository.git".equals(app.getGitConfig().getString("repositoryUrl"))
                && !app.getGitConfig().containsKey("tokenCiphertext")), Mockito.eq(COMMIT));
            Mockito.verify(env.git, Mockito.never()).getRemoteStatus(Mockito.any());
        }
    }

    @Test void matchingHistoricalRemoteBorrowsCurrentCredentialOnlyInMemory() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Environment env = environment();
            JSONObject receipt = env.manager.execute("app", env.command("credential-read"), env.user);
            ApplicationVersion version = env.versions.findByOperation(receipt.getString("operationId"), false);
            JSONObject current = GitConfigValidator.defaults(IDENTITY);
            current.put("enabled", true); current.put("repositoryUrl", "https://git.example/group/repository.git");
            current.put("tokenCiphertext", "synthetic-encrypted-credential"); current.put("encryptionVersion", "test-transport-only");
            env.jdbc.update("update F_APPLICATION_INFO set GIT_CONFIG=?,GIT_CONFIG_REVISION=2 where APPLICATION_ID='app'", current.toJSONString());
            Mockito.clearInvocations(env.git);

            env.manager.getReleasedArchive("app", version.getAppVersionId(), env.user);

            Mockito.verify(env.git).readCommit(Mockito.argThat(app -> "synthetic-encrypted-credential".equals(app.getGitConfig().getString("tokenCiphertext"))
                    && "test-transport-only".equals(app.getGitConfig().getString("encryptionVersion"))), Mockito.eq(COMMIT));
            JSONObject frozen = env.operations.getObjectById(receipt.getString("operationId")).getFrozenInputJson().getJSONObject("repository");
            Assertions.assertFalse(frozen.containsKey("tokenCiphertext"));
            Assertions.assertFalse(frozen.containsKey("encryptionVersion"));
            Mockito.verify(env.git, Mockito.never()).getRemoteStatus(Mockito.any());
        }
    }

    @Test void reservedLabelsAndInvalidFormalArchivesDoNotCreateOperations() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Environment env = environment(); env.manager.execute("app", env.command("5.0.0"), env.user);
            JSONObject plan = env.manager.plan("app", env.user);
            JSONObject command = command(plan, "5.0.0"); command.put("idempotencyKey", "check-duplicate");
            for (Object label : Arrays.asList(null, "", "bad tag", "5.0.0")) {
                command.put("versionLabel", label);
                Assertions.assertEquals("RELEASE_VERSION_REJECTED", Assertions.assertThrows(ObjectException.class,
                        () -> env.manager.execute("app", command, env.user)).getObjectData());
            }
            command.put("versionLabel", "5.0.1"); command.put("note", "x".repeat(2001));
            Assertions.assertThrows(ObjectException.class, () -> env.manager.execute("app", command, env.user));
            command.put("note", null);
            Mockito.doReturn(JSONObject.of("tagName", "V5.0.1")).when(env.git).readTag(Mockito.any(), Mockito.eq("V5.0.1"));
            Assertions.assertEquals("RELEASE_VERSION_REJECTED", Assertions.assertThrows(ObjectException.class,
                    () -> env.manager.execute("app", command, env.user)).getObjectData());
            JSONObject draft = env.archive.manifest(); draft.put("snapshotType", "DRAFT");
            Mockito.when(env.snapshots.capture(Mockito.anyString(), Mockito.any(), Mockito.any())).thenReturn(ProjectArchiveIO.prepare(new ProjectArchivePackage(draft, env.archive.files())));
            Assertions.assertThrows(ObjectException.class, () -> env.manager.plan("app", env.user));
            Assertions.assertEquals(1, env.jdbc.queryForObject("select count(*) from F_APPLICATION_VERSION_OPERATION", Integer.class));
        }
    }

    @Test void equalFormalBusinessContentReusesCommitDespiteNewCaptureEnvelopeAndCreatesNewTag() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Environment env = environment(); JSONObject first = env.manager.execute("app", env.command("7.0.0"), env.user);
            JSONObject newEnvelope = env.archive.manifest(); newEnvelope.put("createdAt", "2030-01-01T00:00:00Z"); newEnvelope.put("createdBy", "new-capture-author");
            Mockito.when(env.snapshots.capture(Mockito.anyString(), Mockito.any(), Mockito.any())).thenReturn(ProjectArchiveIO.prepare(new ProjectArchivePackage(newEnvelope, env.archive.files())));
            JSONObject second = env.manager.execute("app", env.command("7.0.1"), env.user);
            Assertions.assertEquals("SUCCEEDED", second.getString("state"));
            ApplicationVersionOperation original = env.operations.getObjectById(first.getString("operationId")), later = env.operations.getObjectById(second.getString("operationId"));
            Assertions.assertNotEquals(original.getOperationId(), later.getOperationId());
            Assertions.assertEquals(COMMIT, later.getResultJson().getString("commitId")); Assertions.assertTrue(later.getResultJson().getBooleanValue("noChange"));
            Assertions.assertNotEquals(original.getResultJson().getString("tagName"), later.getResultJson().getString("tagName"));
            Mockito.verify(env.git, Mockito.times(1)).createSnapshotCommit(Mockito.any(), Mockito.anyMap(), Mockito.anyString(), Mockito.isNull(), Mockito.anyString(), Mockito.anyString());
            Mockito.verify(env.git, Mockito.times(2)).createAnnotatedTag(Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString());
        }
    }

    @Test void remoteVerifiedFinalDbFailureCanFinalizeAfterBranchMovesButChangedRemoteTagBlocksIt() throws Exception {
        try (var security = Mockito.mockStatic(SecurityMetadata.class)) {
            Environment env = environment(); ApplicationVersionDao flaky = Mockito.spy(env.versions); AtomicBoolean failFinal = new AtomicBoolean(true);
            Mockito.doAnswer(invocation -> {
                ApplicationVersion value = invocation.getArgument(0);
                if ("RELEASED".equals(value.getReleaseState()) && failFinal.getAndSet(false)) throw new IllegalStateException("Synthetic final DB failure");
                return invocation.callRealMethod();
            }).when(flaky).compareAndSet(Mockito.any(), Mockito.anyString());
            ReflectionTestUtils.setField(env.manager, "versionDao", flaky);
            JSONObject receipt = env.manager.execute("app", env.command("8.0.0"), env.user);
            String id = receipt.getString("operationId");
            Assertions.assertEquals("NEEDS_REVIEW", receipt.getString("state")); Assertions.assertEquals("REMOTE_VERIFIED", receipt.getString("phase"));
            Assertions.assertEquals("SYNC_PENDING", env.versions.findByOperation(id, false).getReleaseState());
            Mockito.when(env.git.getRepositoryStatus(Mockito.any(), Mockito.anyString())).thenReturn(JSONObject.of("head", "e".repeat(40)));
            Mockito.when(env.snapshots.capture(Mockito.anyString(), Mockito.any(), Mockito.any())).thenThrow(new AssertionError("Final DB repair must not capture"));
            Mockito.when(env.git.getRemoteTagStatus(Mockito.any(), Mockito.anyString())).thenReturn(JSONObject.of("tagObjectId", "f".repeat(40), "commitId", COMMIT));
            Assertions.assertThrows(com.centit.support.common.ObjectException.class, () -> env.manager.retry("app", id, env.user));
            Assertions.assertEquals("NEEDS_REVIEW", env.operations.getObjectById(id).getOperationState());
            Mockito.when(env.git.getRemoteTagStatus(Mockito.any(), Mockito.anyString())).thenReturn(JSONObject.of("tagObjectId", TAG, "commitId", COMMIT));
            Mockito.clearInvocations(env.git);
            Assertions.assertEquals("SUCCEEDED", env.manager.retry("app", id, env.user).getString("state"));
            Assertions.assertEquals("RELEASED", env.versions.findByOperation(id, false).getReleaseState());
            Mockito.verify(env.git, Mockito.never()).pushBranch(Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.any());
            Mockito.verify(env.git, Mockito.never()).pushTag(Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString());
        }
    }

    private Environment environment() throws Exception {
        DriverManagerDataSource data = new DriverManagerDataSource("jdbc:h2:mem:release_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1", "sa", "");
        JdbcTemplate jdbc = new JdbcTemplate(data);
        for (Class<?> type : List.of(ApplicationInfo.class, ApplicationVersionOperation.class, ApplicationVersion.class)) schema(jdbc, type);
        jdbc.execute("create unique index uk_operation_idempotency on F_APPLICATION_VERSION_OPERATION(TOP_UNIT,APPLICATION_ID,IDEMPOTENCY_KEY)");
        jdbc.execute("create unique index uk_version_label on F_APPLICATION_VERSION(TOP_UNIT,APPLICATION_ID,VERSION_LABEL)");
        jdbc.execute("create unique index uk_version_operation on F_APPLICATION_VERSION(OPERATION_ID)");
        jdbc.execute("create unique index uk_version_tag on F_APPLICATION_VERSION(PROJECT_IDENTITY,TAG_NAME)");
        JSONObject config = GitConfigValidator.defaults(IDENTITY); config.put("enabled", true); config.put("repositoryUrl", "https://git.example/group/repository.git");
        jdbc.update("insert into F_APPLICATION_INFO(APPLICATION_ID,TOP_UNIT,APP_STATUS,PROJECT_IDENTITY,PROJECT_REVISION,GENERATION,GIT_CONFIG_REVISION,GIT_CONFIG) values (?,?,?,?,?,?,?,?)",
                "app", "tenant", "T", IDENTITY, 3L, 7L, 1L, config.toJSONString());
        ApplicationInfoDao apps = new ApplicationInfoDao(); apps.setDataSource(data);
        ApplicationVersionOperationDao operations = new ApplicationVersionOperationDao(); operations.setDataSource(data);
        ApplicationVersionDao versions = new ApplicationVersionDao(); versions.setDataSource(data);
        DataSourceTransactionManager transactions = new DataSourceTransactionManager(data);
        ApplicationVersionOperationManagerImpl journal = new ApplicationVersionOperationManagerImpl();
        ReflectionTestUtils.setField(journal, "applicationInfoDao", apps); ReflectionTestUtils.setField(journal, "operationDao", operations);
        ProxyFactory proxy = new ProxyFactory(journal); proxy.setInterfaces(ApplicationVersionOperationManager.class);
        proxy.addAdvice(new TransactionInterceptor(transactions, new AnnotationTransactionAttributeSource()));
        ApplicationVersionOperationManager operationManager = (ApplicationVersionOperationManager) proxy.getProxy();
        ProjectSnapshotManager snapshots = Mockito.mock(ProjectSnapshotManager.class); ProjectArchivePackage archive = archive();
        Mockito.when(snapshots.capture(Mockito.anyString(), Mockito.any(), Mockito.any())).thenReturn(archive);
        GitRepoManager git = Mockito.mock(GitRepoManager.class);
        ProjectVersionArtifactManager artifacts = Mockito.mock(ProjectVersionArtifactManager.class);
        Mockito.when(artifacts.write(Mockito.anyString(), Mockito.eq("release"), Mockito.any())).thenAnswer(invocation -> "operations/" + invocation.getArgument(0) + "/release.zip");
        Mockito.when(artifacts.read(Mockito.anyString(), Mockito.eq(archive.manifest().getString("contentDigest")))).thenReturn(archive);
        AtomicReference<String> local = new AtomicReference<>(), remote = new AtomicReference<>();
        AtomicReference<JSONObject> tag = new AtomicReference<>(); AtomicBoolean failTag = new AtomicBoolean();
        AtomicReference<Map<String, byte[]>> tree = new AtomicReference<>();
        Mockito.when(git.repositoryKey(Mockito.any())).thenReturn(REPOSITORY);
        Mockito.when(git.withRepositoryLock(Mockito.any(), Mockito.any())).thenAnswer(invocation -> ((Callable<?>) invocation.getArgument(1)).call());
        Mockito.when(git.getRepositoryStatus(Mockito.any(), Mockito.anyString())).thenAnswer(invocation -> JSONObject.of("head", local.get()));
        Mockito.when(git.getRemoteStatus(Mockito.any())).thenAnswer(invocation -> JSONObject.of("enabled", true, "releaseHead", remote.get()));
        Mockito.when(git.createSnapshotCommit(Mockito.any(), Mockito.anyMap(), Mockito.anyString(), Mockito.any(), Mockito.anyString(), Mockito.anyString())).thenAnswer(invocation -> {
            tree.set(invocation.getArgument(1)); local.set(COMMIT); return JSONObject.of("commitId", COMMIT);
        });
        Mockito.when(git.readCommit(Mockito.any(), Mockito.eq(COMMIT))).thenAnswer(invocation -> tree.get());
        Mockito.when(git.readTag(Mockito.any(), Mockito.anyString())).thenAnswer(invocation -> tag.get() != null && invocation.getArgument(1).equals(tag.get().getString("tagName")) ? tag.get() : null);
        Mockito.when(git.getRemoteTagStatus(Mockito.any(), Mockito.anyString())).thenAnswer(invocation -> tag.get());
        Mockito.when(git.createAnnotatedTag(Mockito.any(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString(), Mockito.anyString())).thenAnswer(invocation -> {
            JSONObject evidence = JSONObject.of("tagName", invocation.getArgument(1), "commitId", COMMIT, "tagObjectId", TAG, "operationId", invocation.getArgument(3));
            tag.set(evidence); return evidence;
        });
        Mockito.when(git.pushBranch(Mockito.any(), Mockito.anyString(), Mockito.eq(COMMIT), Mockito.any())).thenAnswer(invocation -> { remote.set(COMMIT); return JSONObject.of("remoteVerified", true); });
        Mockito.when(git.pushTag(Mockito.any(), Mockito.anyString(), Mockito.eq(TAG), Mockito.eq(COMMIT))).thenAnswer(invocation -> {
            if (failTag.getAndSet(false)) throw new IOException("Synthetic remote interruption");
            return JSONObject.of("remoteVerified", true, "remoteTagObjectId", TAG, "remoteCommitId", COMMIT);
        });
        ProjectReleaseManagerImpl manager = new ProjectReleaseManagerImpl();
        ReflectionTestUtils.setField(manager, "applicationInfoDao", apps); ReflectionTestUtils.setField(manager, "versionDao", versions); ReflectionTestUtils.setField(manager, "operationDao", operations);
        ReflectionTestUtils.setField(manager, "operationManager", operationManager); ReflectionTestUtils.setField(manager, "snapshotManager", snapshots);
        ReflectionTestUtils.setField(manager, "gitRepoManager", git); ReflectionTestUtils.setField(manager, "artifactManager", artifacts); ReflectionTestUtils.setField(manager, "transactionManager", transactions);
        UserInfo user = new UserInfo(); user.setUserCode("creator");
        return new Environment(jdbc, operations, versions, manager, snapshots, git, artifacts, user, archive, failTag);
    }
    private record Environment(JdbcTemplate jdbc, ApplicationVersionOperationDao operations, ApplicationVersionDao versions,
        ProjectReleaseManagerImpl manager, ProjectSnapshotManager snapshots, GitRepoManager git, ProjectVersionArtifactManager artifacts,
        UserInfo user, ProjectArchivePackage archive, AtomicBoolean failTag) {
        JSONObject command(String label) throws Exception {
            return ProjectReleaseManagerH2Test.command(manager.plan("app", user), label);
        }
    }
    private static JSONObject command(JSONObject plan, String label) {
        return JSONObject.of("planId", plan.get("planId"), "fingerprint", plan.get("fingerprint"), "idempotencyKey", "release-" + label,
                "expectedRevision", plan.get("expectedRevision"), "expectedGeneration", plan.get("expectedGeneration"),
                "expectedHead", plan.get("expectedHead"), "configRevision", plan.get("configRevision"), "versionLabel", label, "note", "Release " + label);
    }
    private ProjectArchivePackage archive() {
        Map<String, byte[]> files = new LinkedHashMap<>(); files.put(".locode/application.json", ProjectArchiveSupport.canonicalBytes(JSONObject.of("applicationId", "app", "appSetUp", new JSONObject())));
        files.put(".locode/workspace-nodes.json", ProjectArchiveSupport.canonicalBytes(new JSONArray()));
        JSONObject key = JSONObject.of("kind", "application", "portableKey", "app");
        JSONArray index = new JSONArray(); files.forEach((path, bytes) -> index.add(JSONObject.of("path", path, "bytes", bytes.length, "mediaType", "JSON", "sha256", ProjectArchiveSupport.sha256(bytes))));
        JSONObject manifest = JSONObject.of("formatVersion", 2, "sourceProjectIdentity", IDENTITY, "sourceApplicationId", "app", "sourceTopUnit", "tenant",
                "snapshotType", "RELEASE", "packageScope", "FULL", "selection", JSONObject.of("mode", "ALL", "requestedNodeIds", new JSONArray(), "requestedObjectKeys", new JSONArray(),
                    "requiredObjectKeys", new JSONArray(), "contextNodeIds", new JSONArray()), "captureRevision", "3", "files", index,
                "objects", JSONArray.of(JSONObject.of("objectKey", key, "scope", "PROJECT", "sourceKey", JSONObject.of("applicationId", "app"),
                    "definitions", JSONArray.of(JSONObject.of("state", "CURRENT", "version", null, "locations", JSONArray.of(JSONObject.of("path", ".locode/application.json", "role", "BODY")))))),
                "dependencies", new JSONArray(), "coverage", JSONObject.of("included", JSONArray.of(key), "excluded", new JSONArray(), "diagnostics", new JSONArray()),
                "createdAt", "2026-10-02T00:00:00Z", "createdBy", "creator");
        return ProjectArchiveIO.prepare(new ProjectArchivePackage(manifest, files));
    }
    private void schema(JdbcTemplate jdbc, Class<?> type) {
        List<String> columns = new ArrayList<>();
        for (Field field : type.getDeclaredFields()) {
            Column column = field.getAnnotation(Column.class); if (column == null) continue;
            String sqlType = field.getType() == JSONObject.class ? "clob" : field.getType() == java.util.Date.class ? "timestamp"
                : field.getType() == Long.class ? "bigint" : field.getType() == Integer.class ? "int" : "varchar(2000)";
            columns.add(column.name() + " " + sqlType + (field.isAnnotationPresent(Id.class) ? " primary key" : ""));
        }
        jdbc.execute("create table " + type.getAnnotation(jakarta.persistence.Table.class).name() + " (" + String.join(",", columns) + ")");
    }
}
