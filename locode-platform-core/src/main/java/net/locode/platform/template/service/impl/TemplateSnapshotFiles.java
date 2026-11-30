package net.locode.platform.template.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.WorkspaceFilePaths;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.Comparator;

final class TemplateSnapshotFiles {
    static final ProjectArchiveIO.Limits LIMITS = ProjectArchiveIO.DEFAULT_LIMITS;

    private TemplateSnapshotFiles() { }

    static Path resolve(Path root, String relativePath) {
        if (relativePath == null || relativePath.isBlank() || relativePath.length() > 4096)
            throw error("path");
        for (String part : relativePath.split("/", -1)) {
            if (".".equals(part) || "..".equals(part) || ".git".equalsIgnoreCase(part)) throw error("path");
            try {
                WorkspaceFilePaths.validateName(part);
            } catch (ObjectException invalid) {
                throw error("path");
            }
        }
        Path path = root.resolve(relativePath);
        for (Path current = path; current != null && current.startsWith(root); current = current.getParent()) {
            if (Files.isSymbolicLink(current)) throw error("path");
        }
        return path;
    }

    static byte[] read(Path file, long limit) throws IOException {
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS))
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.template_snapshot.file_missing"));
        if (Files.size(file) > limit) throw error("limits");
        try (InputStream input = Files.newInputStream(file, StandardOpenOption.READ, LinkOption.NOFOLLOW_LINKS)) {
            byte[] bytes = input.readNBytes(Math.toIntExact(limit + 1));
            if (bytes.length > limit) throw error("limits");
            return bytes;
        }
    }

    static void deleteTree(Path root) throws IOException {
        if (!Files.exists(root, LinkOption.NOFOLLOW_LINKS)) return;
        try (var paths = Files.walk(root)) {
            for (Path path : paths.sorted(Comparator.reverseOrder()).toList()) Files.delete(path);
        }
    }

    static ObjectException error(String suffix, Object... arguments) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
            I18nSupport.getMessage("error.template_snapshot." + suffix, arguments));
    }
}
