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
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.Arrays;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;

@Service("projectVersionArtifactManager")
public class ProjectVersionArtifactManagerImpl implements ProjectVersionArtifactManager {
    private static final String KEY = "operations/[A-Za-z0-9_-]{22}/(snapshot|release|restore-source|restore|protection|import)\\.zip";
    private static final Set<String> VERSION_KINDS = Set.of("snapshot", "release", "restore-source", "restore", "protection");
    private static final Map<Path, ReentrantLock> LOCKS = new ConcurrentHashMap<>();
    private final ApplicationProperties properties;

    @Autowired
    public ProjectVersionArtifactManagerImpl(ApplicationProperties properties) { this.properties = properties; }

    @Override
    public String write(String operationId, String kind, ProjectArchivePackage archive) throws IOException {
        String key = "operations/" + operationId + "/" + kind + ".zip";
        Path target = resolve(key);
        boolean versionStorage = VERSION_KINDS.contains(kind);
        if (versionStorage) ProjectArchiveIO.validateVersionArchive(archive); else ProjectArchiveIO.validate(archive);
        ReentrantLock lock = LOCKS.computeIfAbsent(target, ignored -> new ReentrantLock(true));
        lock.lock();
        try {
            if (Files.exists(target, LinkOption.NOFOLLOW_LINKS)) {
                ProjectArchivePackage existing = read(key, archive.manifest().getString("contentDigest"));
                if (!Arrays.equals(ProjectArchiveSupport.canonicalBytes(existing.manifest()),
                        ProjectArchiveSupport.canonicalBytes(archive.manifest()))) throw error("conflict");
                return key;
            }
            byte[] bytes = versionStorage ? ProjectArchiveIO.writeVersionZip(archive) : ProjectArchiveIO.writeZip(archive);
            if (bytes.length > ProjectArchiveIO.DEFAULT_LIMITS.maxZipBytes()) throw error("invalid");
            rejectLinks(target);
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
            String kind = key.substring(key.lastIndexOf('/') + 1, key.length() - ".zip".length());
            ProjectArchivePackage archive = VERSION_KINDS.contains(kind) ? ProjectArchiveIO.readVersionZip(bytes) : ProjectArchiveIO.readZip(bytes);
            if (!digest.equals(archive.manifest().getString("contentDigest"))) throw error("conflict");
            return archive;
        } catch (IOException error) { throw error("storage"); }
    }

    private Path resolve(String key) {
        if (key == null || !key.matches(KEY)) throw error("invalid");
        if (properties.getApp() == null || StringUtils.isBlank(properties.getApp().getRepoDir())) throw error("storage");
        Path root = Path.of(properties.getApp().getRepoDir()).toAbsolutePath().normalize().resolve("project-version-artifacts");
        Path path = root.resolve(key).normalize();
        if (!path.startsWith(root)) throw error("invalid");
        rejectLinks(path);
        return path;
    }

    private static void rejectLinks(Path path) {
        for (Path current = path; current != null; current = current.getParent()) {
            if (Files.isSymbolicLink(current)) throw error("invalid");
        }
    }

    private static ObjectException error(String suffix) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.project_artifact." + suffix));
    }
}
