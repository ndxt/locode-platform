package net.locode.platform.template.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.application.utils.GitConfigValidator;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.template.po.ApplicationTemplate;
import net.locode.platform.template.service.TemplateSnapshotManager;
import org.apache.commons.lang3.StringUtils;
import org.eclipse.jgit.lib.Constants;
import org.eclipse.jgit.lib.Ref;
import org.eclipse.jgit.lib.Repository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.channels.OverlappingFileLockException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Consumer;

@Service("templateSnapshotManager")
public class TemplateSnapshotManagerImpl implements TemplateSnapshotManager {
    private static final Logger logger = LoggerFactory.getLogger(TemplateSnapshotManagerImpl.class);
    private static final String RELEASE_REF = Constants.R_HEADS + GitConfigValidator.RELEASE_BRANCH;
    private static final String README = "readme.md";
    private static final String SNAPSHOT_METADATA = ".snapshot.json";
    private static final long LOCK_TIMEOUT_NANOS = TimeUnit.SECONDS.toNanos(30);
    private static final Map<Path, ReentrantLock> LOCKS = new ConcurrentHashMap<>();

    @Autowired private ApplicationProperties properties;
    @Autowired private TemplateGitReader git;
    @Autowired private TemplateReleaseProof releases;

    @Override
    public String eligibleRepository(ApplicationInfo source) {
        return releases.eligibleRepository(source);
    }

    @Override
    public Snapshot synchronize(ApplicationTemplate template, Consumer<Snapshot> onPublished) {
        return locked(template.getTemplateId(), active -> {
            ApplicationInfo source = releases.source(template);
            if (ApplicationTemplate.STATUS_APPROVED.equals(template.getTemplateStatus())
                    && Files.exists(active, LinkOption.NOFOLLOW_LINKS)
                    && !TemplateReleaseProof.matchesArchiveSource(source, checkedArchive(active).manifest()))
                throw TemplateSnapshotFiles.error("source");
            String sourceTenant = source.getTopUnit(), projectIdentity = source.getProjectIdentity();
            String url = template.getGitUrl(), token = template.getGitAccessToken();
            Map<String, Ref> remote = git.remoteRefs(url, token);
            String releaseCommit = TemplateGitReader.objectId(remote.get(RELEASE_REF));
            ApplicationVersion version = releases.release(source, releaseCommit, remote);
            String infoBranch = template.getGitInfoBranch();
            String infoRef = infoRef(infoBranch);
            String infoCommit = TemplateGitReader.objectId(remote.get(infoRef));
            if (infoCommit == null) {
                throw Constants.HEAD.equals(infoRef) ? TemplateSnapshotFiles.error("default_branch_missing")
                    : TemplateSnapshotFiles.error("info_branch_missing", infoBranch);
            }
            String tagRef = TemplateReleaseProof.tagRef(version);
            Map<String, String> expectedRefs = new LinkedHashMap<>();
            expectedRefs.put(RELEASE_REF, releaseCommit);
            expectedRefs.put(infoRef, infoCommit);
            expectedRefs.put(tagRef, version.getTagObjectId());

            Files.createDirectories(active.getParent());
            Path work = Files.createTempDirectory(active.getParent(), ".template-sync-");
            try {
                Path next = Files.createDirectory(work.resolve("next"));
                git.materialize(url, token, expectedRefs, RELEASE_REF, infoRef, tagRef, work.resolve("git"),
                        next.resolve("source"), next.resolve("info"));
                ProjectArchivePackage archive = readSource(next.resolve("source"));
                String readme = readme(next.resolve("info"));
                ApplicationInfo current = releases.source(template);
                if (!Objects.equals(sourceTenant, current.getTopUnit())
                        || !Objects.equals(projectIdentity, current.getProjectIdentity()))
                    throw TemplateSnapshotFiles.error("source");
                releases.verifyArchive(current, version, archive);
                Snapshot snapshot = new Snapshot(version.getAppVersionId(), releaseCommit, infoCommit,
                        version.getContentDigest(), DatetimeOpt.currentUtilDate());
                Files.write(next.resolve(SNAPSHOT_METADATA), JSON.toJSONBytes(JSONObject.of(
                        "applicationVersionId", snapshot.applicationVersionId(),
                        "versionLabel", version.getVersionLabel(),
                        "tagName", version.getTagName(),
                        "releaseCommitId", releaseCommit,
                        "infoCommitId", infoCommit, "contentDigest", snapshot.contentDigest(),
                        "synchronizedAt", snapshot.synchronizedAt().getTime(), "readme", readme)));
                publish(active, next, work, () -> onPublished.accept(snapshot));
                return snapshot;
            } finally {
                cleanup(work);
            }
        });
    }

    @Override
    public SnapshotSummary readSummaryIfPresent(String templateId) {
        if (templateId == null || !templateId.matches("[A-Za-z0-9_-]{1,32}")
                || properties == null || properties.getApp() == null
                || StringUtils.isBlank(properties.getApp().getTemplateDir())) {
            return null;
        }
        try {
            Path active = TemplateSnapshotFiles.resolve(root(), templateId);
            Path metadataFile = TemplateSnapshotFiles.resolve(active, SNAPSHOT_METADATA);
            if (!Files.isRegularFile(metadataFile, LinkOption.NOFOLLOW_LINKS)) return null;
            JSONObject data = metadata(active);
            String versionId = StringUtils.trimToNull(data.getString("applicationVersionId"));
            if (versionId == null) return null;
            Long syncMillis = data.getLong("synchronizedAt");
            return new SnapshotSummary(versionId, StringUtils.trimToNull(data.getString("versionLabel")),
                    StringUtils.trimToNull(data.getString("tagName")),
                    syncMillis == null ? null : new Date(syncMillis));
        } catch (IOException | RuntimeException unavailable) {
            return null;
        }
    }

    @Override
    public ApplicationVersion latestRelease(ApplicationInfo source) {
        return source == null ? null : releases.latestVerifiedRelease(source);
    }

    @Override
    public String versionLabel(String applicationVersionId) {
        return releases.versionLabel(applicationVersionId);
    }

    @Override
    public ProjectArchivePackage readArchiveIfPresent(String templateId) {
        return locked(templateId, active -> Files.exists(active, LinkOption.NOFOLLOW_LINKS) ? checkedArchive(active) : null);
    }

    @Override
    public ProjectArchivePackage readArchive(String templateId) {
        return locked(templateId, TemplateSnapshotManagerImpl::checkedArchive);
    }

    @Override
    public byte[] readInfo(String templateId, String relativePath) {
        return locked(templateId, active -> {
            JSONObject metadata = metadata(active);
            String path = StringUtils.defaultIfBlank(relativePath, README);
            if (README.equalsIgnoreCase(path)) path = metadata.getString("readme");
            Path info = TemplateSnapshotFiles.resolve(active, "info");
            return TemplateSnapshotFiles.read(TemplateSnapshotFiles.resolve(info, path),
                    TemplateSnapshotFiles.LIMITS.maxFileBytes());
        });
    }

    @Override
    public void remove(String templateId) {
        locked(templateId, active -> {
            TemplateSnapshotFiles.deleteTree(active);
            TemplateSnapshotFiles.deleteTree(previous(active));
            return null;
        });
    }

    private static String infoRef(String branch) {
        if (StringUtils.isBlank(branch)) return Constants.HEAD;
        String ref = Constants.R_HEADS + branch;
        if (branch.startsWith("refs/") || !Repository.isValidRefName(ref))
            throw TemplateSnapshotFiles.error("info_branch");
        return ref;
    }

    private static String readme(Path info) throws IOException {
        List<String> candidates;
        try (var files = Files.list(info)) {
            candidates = files.filter(path -> Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS))
                    .map(path -> path.getFileName().toString()).filter(README::equalsIgnoreCase).toList();
        }
        if (candidates.size() != 1) throw TemplateSnapshotFiles.error("readme");
        return candidates.get(0);
    }

    private static JSONObject metadata(Path active) throws IOException {
        byte[] bytes = TemplateSnapshotFiles.read(TemplateSnapshotFiles.resolve(active, SNAPSHOT_METADATA), 8192);
        JSONObject result = parse(bytes);
        String readme = result.getString("readme"), digest = result.getString("contentDigest");
        if (!README.equalsIgnoreCase(readme) || digest == null || !digest.matches("[0-9a-f]{64}"))
            throw TemplateSnapshotFiles.error("storage");
        return result;
    }

    private static ProjectArchivePackage checkedArchive(Path active) throws IOException {
        JSONObject metadata = metadata(active);
        ProjectArchivePackage archive = readSource(active.resolve("source"));
        if (!archive.manifest().getString("contentDigest").equals(metadata.getString("contentDigest")))
            throw TemplateSnapshotFiles.error("storage");
        return archive;
    }

    private static ProjectArchivePackage readSource(Path source) throws IOException {
        var limits = TemplateSnapshotFiles.LIMITS;
        byte[] manifest = TemplateSnapshotFiles.read(TemplateSnapshotFiles.resolve(source, ProjectArchiveIO.MANIFEST_PATH),
                limits.maxFileBytes());
        if (!(parse(manifest).get("files") instanceof JSONArray inventory) || inventory.size() >= limits.maxEntries())
            throw TemplateSnapshotFiles.error("archive");
        Map<String, byte[]> managed = new LinkedHashMap<>();
        managed.put(ProjectArchiveIO.MANIFEST_PATH, manifest);
        long remaining = limits.maxTotalBytes() - manifest.length;
        for (Object value : inventory) {
            if (!(value instanceof JSONObject entry) || !(entry.get("path") instanceof String path) || managed.containsKey(path))
                throw TemplateSnapshotFiles.error("archive");
            byte[] bytes = TemplateSnapshotFiles.read(TemplateSnapshotFiles.resolve(source, path), Math.min(remaining, limits.maxFileBytes()));
            remaining -= bytes.length;
            managed.put(path, bytes);
        }
        return ProjectArchiveIO.readTree(managed);
    }

    private static JSONObject parse(byte[] bytes) {
        JSONObject parsed;
        try {
            parsed = JSON.parseObject(bytes);
        } catch (RuntimeException invalid) {
            throw TemplateSnapshotFiles.error("archive");
        }
        if (parsed == null) throw TemplateSnapshotFiles.error("archive");
        return parsed;
    }

    private static void publish(Path active, Path next, Path work, Runnable commit) throws IOException {
        Path backup = previous(active);
        boolean existing = Files.isDirectory(active, LinkOption.NOFOLLOW_LINKS);
        if (existing) Files.move(active, backup, StandardCopyOption.ATOMIC_MOVE);
        try {
            Files.move(next, active, StandardCopyOption.ATOMIC_MOVE);
            commit.run();
        } catch (IOException | RuntimeException | Error failure) {
            try {
                if (Files.exists(active, LinkOption.NOFOLLOW_LINKS))
                    Files.move(active, work.resolve("rejected"), StandardCopyOption.ATOMIC_MOVE);
                if (existing) Files.move(backup, active, StandardCopyOption.ATOMIC_MOVE);
            } catch (IOException rollbackFailure) {
                failure.addSuppressed(rollbackFailure);
                logger.error("Failed to restore the last template snapshot for {}", active.getFileName());
            }
            throw failure;
        }
        cleanup(backup);
    }

    private static void cleanup(Path path) {
        try {
            TemplateSnapshotFiles.deleteTree(path);
        } catch (IOException failure) {
            logger.warn("Failed to remove unused template storage {}", path.getFileName());
        }
    }

    private static Path previous(Path active) {
        return TemplateSnapshotFiles.resolve(active.getParent(), ".template-previous-" + active.getFileName());
    }

    private Path root() {
        if (properties.getApp() == null || StringUtils.isBlank(properties.getApp().getTemplateDir()))
            throw TemplateSnapshotFiles.error("storage");
        return Path.of(properties.getApp().getTemplateDir()).toAbsolutePath().normalize();
    }

    @FunctionalInterface
    private interface LockedWork<T> {
        T run(Path active) throws IOException;
    }

    private <T> T locked(String templateId, LockedWork<T> work) {
        if (templateId == null || !templateId.matches("[A-Za-z0-9_-]{1,32}"))
            throw TemplateSnapshotFiles.error("path");
        Path root = root();
        Path location = root.resolve(templateId);
        ReentrantLock lock = LOCKS.computeIfAbsent(location, ignored -> new ReentrantLock(true));
        long deadline = System.nanoTime() + LOCK_TIMEOUT_NANOS;
        try {
            if (!lock.tryLock(LOCK_TIMEOUT_NANOS, TimeUnit.NANOSECONDS)) throw TemplateSnapshotFiles.error("busy");
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw TemplateSnapshotFiles.error("busy");
        }
        try {
            Path lockDirectory = TemplateSnapshotFiles.resolve(root, ".template-locks");
            Files.createDirectories(lockDirectory);
            // Keep the lock file in place after removal so another process can never acquire a different inode.
            Path lockPath = TemplateSnapshotFiles.resolve(lockDirectory, templateId + ".lock");
            try (FileChannel channel = FileChannel.open(lockPath, StandardOpenOption.CREATE, StandardOpenOption.WRITE,
                    LinkOption.NOFOLLOW_LINKS);
                 FileLock ignored = acquireStorageLock(channel, deadline)) {
                Path active = TemplateSnapshotFiles.resolve(root, templateId);
                recoverPrevious(active);
                return work.run(active);
            }
        } catch (ObjectException known) {
            throw known;
        } catch (OverlappingFileLockException busy) {
            throw TemplateSnapshotFiles.error("busy");
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw TemplateSnapshotFiles.error("busy");
        } catch (IOException failure) {
            throw TemplateSnapshotFiles.error("storage");
        } finally {
            lock.unlock();
        }
    }

    private static FileLock acquireStorageLock(FileChannel channel, long deadline) throws IOException, InterruptedException {
        while (true) {
            FileLock lock = channel.tryLock();
            if (lock != null) return lock;
            long remaining = deadline - System.nanoTime();
            if (remaining <= 0) throw TemplateSnapshotFiles.error("busy");
            TimeUnit.NANOSECONDS.sleep(Math.min(remaining, TimeUnit.MILLISECONDS.toNanos(100)));
        }
    }

    private static void recoverPrevious(Path active) throws IOException {
        if (Files.exists(active, LinkOption.NOFOLLOW_LINKS) && !Files.isDirectory(active, LinkOption.NOFOLLOW_LINKS))
            throw TemplateSnapshotFiles.error("storage");
        Path backup = previous(active);
        if (!Files.exists(backup, LinkOption.NOFOLLOW_LINKS)) return;
        if (!Files.isDirectory(backup, LinkOption.NOFOLLOW_LINKS)) throw TemplateSnapshotFiles.error("storage");
        if (!Files.exists(active, LinkOption.NOFOLLOW_LINKS)) Files.move(backup, active, StandardCopyOption.ATOMIC_MOVE);
        else cleanup(backup);
    }
}
