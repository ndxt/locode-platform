package net.locode.platform.application.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.service.ProjectVersionArtifactManager;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveSupport;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.*;
import java.util.Arrays;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;
import java.util.concurrent.TimeUnit;

@Service("projectVersionArtifactManager")
public class ProjectVersionArtifactManagerImpl implements ProjectVersionArtifactManager {
    private static final String KEY = "operations/[A-Za-z0-9_-]{22}/(snapshot|release|restore-source|restore-release|restore|protection|import)\\.zip";
    private static final Map<Path, ReentrantLock> LOCKS = new ConcurrentHashMap<>();
    private final ApplicationProperties properties;

    @Autowired
    public ProjectVersionArtifactManagerImpl(ApplicationProperties properties) { this.properties = properties; }

    @Override
    public String write(String operationId, String kind, ProjectArchivePackage archive) throws IOException {
        String key = "operations/" + operationId + "/" + kind + ".zip";
        Path target = resolve(key);
        ProjectArchiveIO.validate(archive);
        ReentrantLock lock = LOCKS.computeIfAbsent(target, ignored -> new ReentrantLock(true));
        acquire(lock);
        try {
            if (Files.exists(target, LinkOption.NOFOLLOW_LINKS)) {
                ProjectArchivePackage existing = read(key, archive.manifest().getString("contentDigest"));
                if (!Arrays.equals(ProjectArchiveSupport.canonicalBytes(existing.manifest()),
                        ProjectArchiveSupport.canonicalBytes(archive.manifest()))) throw error("conflict");
                return key;
            }
            byte[] bytes = ProjectArchiveIO.writeZip(archive);
            rejectLinks(repoRoot(), target);
            Files.createDirectories(target.getParent());
            Path temporary = Files.createTempFile(target.getParent(), ".freeze-", ".tmp");
            try {
                Files.write(temporary, bytes);
                Files.move(temporary, target, StandardCopyOption.ATOMIC_MOVE);
            } finally { Files.deleteIfExists(temporary); }
            return key;
        } catch (IOException error) { throw error("storage"); }
        finally { lock.unlock(); }
    }

    /** The owning session verifies source identity and frozen manifest facts before this repair. */
    @Override
    public void restoreSameArchive(String key, String digest, ProjectArchivePackage archive) throws IOException {
        ProjectArchiveIO.validate(archive);
        if (digest == null || !digest.matches("[0-9a-f]{64}") || !digest.equals(archive.manifest().getString("contentDigest"))) throw error("conflict");
        Path target = resolve(key);
        ReentrantLock lock = LOCKS.computeIfAbsent(target, ignored -> new ReentrantLock(true)); acquire(lock);
        try {
            if (Files.exists(target, LinkOption.NOFOLLOW_LINKS)) {
                ProjectArchivePackage existing = null;
                try {
                    existing = read(key, digest);
                } catch (ObjectException invalidExisting) {
                    // A corrupt file may be repaired only with the owner's independently checked source.
                    if (Files.isDirectory(target, LinkOption.NOFOLLOW_LINKS) || Files.isSymbolicLink(target)) throw error("invalid");
                }
                if (existing != null) {
                    if (!Arrays.equals(ProjectArchiveSupport.canonicalBytes(existing.manifest()), ProjectArchiveSupport.canonicalBytes(archive.manifest()))) throw error("conflict");
                    return;
                }
            }
            byte[] bytes = ProjectArchiveIO.writeZip(archive);
            rejectLinks(repoRoot(), target); Files.createDirectories(target.getParent());
            Path temporary = Files.createTempFile(target.getParent(), ".restore-", ".tmp");
            try {
                Files.write(temporary, bytes);
                Files.move(temporary, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } finally { Files.deleteIfExists(temporary); }
        } catch (IOException failure) { throw error("storage"); }
        finally { lock.unlock(); }
    }

    private static void acquire(ReentrantLock lock) {
        try {
            if (!lock.tryLock(30, TimeUnit.SECONDS)) throw error("busy");
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt(); throw error("busy");
        }
    }

    @Override
    public ProjectArchivePackage read(String key, String digest) throws IOException {
        if (digest == null || !digest.matches("[0-9a-f]{64}")) throw error("invalid");
        Path path = resolve(key);
        try {
            if (!Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) throw error("missing");
            int maximum = Math.toIntExact(ProjectArchiveIO.DEFAULT_LIMITS.maxZipBytes());
            if (Files.size(path) > maximum) throw error("invalid");
            byte[] bytes;
            try (InputStream input = Files.newInputStream(path, StandardOpenOption.READ, LinkOption.NOFOLLOW_LINKS)) { bytes = input.readNBytes(maximum + 1); }
            if (bytes.length > maximum) throw error("invalid");
            ProjectArchivePackage archive = ProjectArchiveIO.readZip(bytes);
            if (!digest.equals(archive.manifest().getString("contentDigest"))) throw error("conflict");
            return archive;
        } catch (IOException error) { throw error("storage"); }
    }

    private Path resolve(String key) {
        if (key == null || !key.matches(KEY)) throw error("invalid");
        Path anchor = repoRoot();
        Path root = anchor.resolve("project-version-artifacts");
        Path path = root.resolve(key).normalize();
        if (!path.startsWith(root)) throw error("invalid");
        rejectLinks(anchor, path);
        return path;
    }

    /**
     * 配置的存储根目录（绝对化、规范化，不解析符号链接）。
     * 存储位置本身允许位于符号链接之下（由配置方负责），只有其内部的数据树
     * 不允许通过符号链接逃逸。
     */
    private Path repoRoot() {
        if (properties.getApp() == null || StringUtils.isBlank(properties.getApp().getRepoDir())) throw error("storage");
        return Path.of(properties.getApp().getRepoDir()).toAbsolutePath().normalize();
    }

    /**
     * 拒绝锚点（配置的存储根目录）之下数据树中的符号链接，防止链接逃逸到根目录之外。
     * 锚点自身及其祖先不参与校验：存储位置本身可以经过符号链接到达
     * （如 macOS 的 java.io.tmpdir 位于 /var 链接之下），那属于配置方的职责。
     *
     * @param anchor 配置的存储根目录
     * @param path 待校验的路径（应位于 anchor 之下）
     */
    private static void rejectLinks(Path anchor, Path path) {
        for (Path current = path; current != null && current.startsWith(anchor) && !current.equals(anchor); current = current.getParent())
            if (Files.isSymbolicLink(current)) throw error("invalid");
    }

    private static ObjectException error(String suffix) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.project_artifact." + suffix));
    }
}
