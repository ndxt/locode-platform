package net.locode.platform.template.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.template.po.ApplicationTemplate;
import net.locode.platform.template.service.TemplateSnapshotManager;
import org.eclipse.jgit.api.Git;
import org.eclipse.jgit.lib.Constants;
import org.eclipse.jgit.revwalk.RevCommit;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mockito;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

class TemplateSnapshotManagerTest {
    @TempDir Path workspace;

    @Test
    void snapshotsReleaseAndDefaultBranchAndRestoresThemWhenPublishingMetadataFails() throws Exception {
        Path templateRoot = workspace.resolve("templates");
        Path repo = workspace.resolve("remote");
        ProjectArchivePackage release = ProjectArchiveIO.readDirectory(Path.of(
                getClass().getResource("/project-version-v2/release-package").toURI()));
        try (Git remote = Git.init().setInitialBranch("documentation").setDirectory(repo.toFile()).call()) {
            Files.createDirectories(repo.resolve("pages"));
            Files.writeString(repo.resolve("README.md"), "# First");
            Files.writeString(repo.resolve("pages/feature.md"), "# Feature");
            commit(remote, "Template documentation");

            remote.checkout().setCreateBranch(true).setName("release").call();
            for (Map.Entry<String, byte[]> entry : ProjectArchiveIO.treeFiles(release).entrySet()) {
                Path path = repo.resolve(entry.getKey());
                Files.createDirectories(path.getParent());
                Files.write(path, entry.getValue());
            }
            Files.writeString(repo.resolve("publisher-notes.md"), "Outside the import manifest");
            RevCommit releaseCommit = commit(remote, "Formal publication");
            String releaseTag = remote.tag().setAnnotated(true).setName("V1").setMessage("Formal publication")
                    .setObjectId(releaseCommit).call().getObjectId().name();
            remote.checkout().setName("documentation").call();

            ApplicationTemplate template = new ApplicationTemplate();
            template.setTemplateId("test-template");
            template.setGitUrl(repo.toUri().toString());
            ApplicationVersion version = new ApplicationVersion();
            version.setAppVersionId("version-1");
            version.setTagName("V1");
            version.setTagObjectId(releaseTag);
            version.setContentDigest(release.manifest().getString("contentDigest"));
            ApplicationInfo source = new ApplicationInfo();
            source.setApplicationId(release.manifest().getString("sourceApplicationId"));
            source.setTopUnit(release.manifest().getString("sourceTopUnit"));
            source.setProjectIdentity(release.manifest().getString("sourceProjectIdentity"));
            TemplateReleaseProof releaseProof = Mockito.mock(TemplateReleaseProof.class);
            Mockito.when(releaseProof.source(template)).thenReturn(source);
            Mockito.when(releaseProof.release(Mockito.eq(source), Mockito.eq(releaseCommit.name()), Mockito.anyMap()))
                    .thenReturn(version);

            TemplateSnapshotManager manager = manager(templateRoot, releaseProof);
            template.setGitInfoBranch("系统管理");
            ObjectException missingBranch = Assertions.assertThrows(ObjectException.class, () ->
                    manager.synchronize(template, snapshot -> Assertions.fail("Missing documentation branch cannot be published")));
            Assertions.assertEquals(I18nSupport.getMessage("error.template_snapshot.info_branch_missing", "系统管理"),
                    missingBranch.getMessage());

            template.setGitInfoBranch(null);
            remote.getRepository().updateRef(Constants.HEAD).link("refs/heads/undeclared");
            ObjectException missingDefault = Assertions.assertThrows(ObjectException.class, () ->
                    manager.synchronize(template, snapshot -> Assertions.fail("Missing default branch cannot be published")));
            Assertions.assertEquals(I18nSupport.getMessage("error.template_snapshot.default_branch_missing"), missingDefault.getMessage());
            remote.getRepository().updateRef(Constants.HEAD).link("refs/heads/documentation");

            Assertions.assertNull(manager.readArchiveIfPresent("test-template"));
            TemplateSnapshotManager.Snapshot published = manager.synchronize(template, snapshot ->
                    Assertions.assertEquals("version-1", snapshot.applicationVersionId()));
            TemplateSnapshotManager.SnapshotSummary summary = manager.readSummaryIfPresent("test-template");
            Assertions.assertNotNull(summary);
            Assertions.assertEquals("version-1", summary.applicationVersionId());
            Assertions.assertEquals("V1", summary.tagName());
            Assertions.assertEquals(version.getContentDigest(),
                    manager.readArchiveIfPresent("test-template").manifest().getString("contentDigest"));
            Assertions.assertEquals(releaseCommit.name(), published.releaseCommitId());
            Assertions.assertEquals("# First", new String(manager.readInfo("test-template", "readme.md"), StandardCharsets.UTF_8));
            Assertions.assertEquals("# Feature", new String(manager.readInfo("test-template", "pages/feature.md"), StandardCharsets.UTF_8));
            Assertions.assertEquals(version.getContentDigest(),
                    manager.readArchive("test-template").manifest().getString("contentDigest"));
            Assertions.assertFalse(manager.readArchive("test-template").files().containsKey("publisher-notes.md"));
            Assertions.assertTrue(Files.isRegularFile(templateRoot.resolve("test-template/source/publisher-notes.md")));
            Assertions.assertFalse(Files.exists(templateRoot.resolve("test-template/.git")));
            Assertions.assertThrows(ObjectException.class, () -> manager.readInfo("test-template", "../source/manifest.json"));

            Files.writeString(repo.resolve("README.md"), "# Second");
            RevCommit newInfo = commit(remote, "New documentation");
            ApplicationInfo replacedSource = new ApplicationInfo();
            replacedSource.setApplicationId(source.getApplicationId());
            replacedSource.setTopUnit(source.getTopUnit());
            replacedSource.setProjectIdentity("z".repeat(22));
            template.setTemplateStatus(ApplicationTemplate.STATUS_APPROVED);
            Mockito.when(releaseProof.source(template)).thenReturn(replacedSource);
            Assertions.assertThrows(ObjectException.class, () -> manager.synchronize(template,
                    snapshot -> Assertions.fail("An approved snapshot cannot change source identity")));
            Mockito.when(releaseProof.source(template)).thenReturn(source, replacedSource);
            Assertions.assertThrows(ObjectException.class, () -> manager.synchronize(template,
                    snapshot -> Assertions.fail("A replaced source cannot publish a snapshot")));
            Assertions.assertEquals("# First", new String(manager.readInfo("test-template", null), StandardCharsets.UTF_8));
            Mockito.when(releaseProof.source(template)).thenReturn(source);

            Assertions.assertThrows(ObjectException.class, () -> manager.synchronize(template, snapshot -> {
                throw TemplateSnapshotFiles.error("storage");
            }));
            Assertions.assertNotNull(manager.readArchiveIfPresent("test-template"));
            Assertions.assertEquals("# First", new String(manager.readInfo("test-template", null), StandardCharsets.UTF_8));
            TemplateSnapshotManager.Snapshot updated = manager.synchronize(template, snapshot ->
                    Assertions.assertEquals(newInfo.name(), snapshot.infoCommitId()));
            Assertions.assertEquals(releaseCommit.name(), updated.releaseCommitId());
            Assertions.assertEquals("# Second", new String(manager.readInfo("test-template", null), StandardCharsets.UTF_8));

            AtomicReference<TemplateSnapshotManager.Snapshot> receipt = new AtomicReference<>();
            TemplateSnapshotManager.Snapshot unchanged = manager.synchronize(template, receipt::set);
            Assertions.assertSame(unchanged, receipt.get());
            Assertions.assertEquals(updated.contentDigest(), unchanged.contentDigest());
            Assertions.assertEquals(updated.infoCommitId(), unchanged.infoCommitId());
            Assertions.assertNotNull(unchanged.synchronizedAt());

            Files.delete(templateRoot.resolve("test-template/source").resolve(ProjectArchiveIO.MANIFEST_PATH));
            Assertions.assertThrows(ObjectException.class, () -> manager.readArchiveIfPresent("test-template"));
            manager.remove("test-template");
            Assertions.assertFalse(Files.exists(templateRoot.resolve("test-template")));
            Assertions.assertNull(manager.readArchiveIfPresent("test-template"));
        }
    }

    private static TemplateSnapshotManager manager(Path root, TemplateReleaseProof releases) {
        ApplicationProperties properties = new ApplicationProperties();
        ApplicationProperties.AppConfig config = new ApplicationProperties.AppConfig();
        config.setTemplateDir(root.toString());
        properties.setApp(config);
        TemplateSnapshotManagerImpl manager = new TemplateSnapshotManagerImpl();
        ReflectionTestUtils.setField(manager, "properties", properties);
        ReflectionTestUtils.setField(manager, "git", new TemplateGitReader());
        ReflectionTestUtils.setField(manager, "releases", releases);
        return manager;
    }

    private static RevCommit commit(Git git, String description) throws Exception {
        git.add().addFilepattern(".").call();
        return git.commit().setAuthor("Template test", "template@example.org").setCommitter("Template test", "template@example.org")
                .setMessage(description).call();
    }
}
