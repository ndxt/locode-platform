package net.locode.platform.file.utils;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;

/** Logical file-library names, never filesystem paths. */
public final class FileLibraryPaths {
    public static final int ZIP_MAX_ENTRIES = 10_000;
    public static final int ZIP_MAX_DEPTH = 32;

    private FileLibraryPaths() { }

    public static void validateSegment(String name) {
        if (StringUtils.isBlank(name) || ".".equals(name) || "..".equals(name)
                || name.indexOf('/') >= 0 || name.indexOf('\\') >= 0 || name.indexOf(':') >= 0
                || name.chars().anyMatch(Character::isISOControl)) {
            throw invalidPath(name);
        }
    }

    public static String normalizeFolderPath(String path) {
        if (StringUtils.isBlank(path)) return "";
        String normalized = StringUtils.strip(path, "/");
        if (normalized.isEmpty()) return "";
        for (String segment : normalized.split("/", -1)) validateSegment(segment);
        return normalized;
    }

    public static ObjectException invalidPath(String path) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.file_path_invalid", path));
    }
}
