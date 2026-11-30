package net.locode.platform.file.utils;

import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import org.apache.commons.lang3.Strings;

/** Shared workgroup role policy for file access and project-import attachment proofs. */
public final class FileLibraryGroupRoles {
    private FileLibraryGroupRoles() {
    }

    public static boolean allowsAccess(FileLibraryInfo library, String role) {
        return library != null && Strings.CS.equalsAny(library.getLibraryType(), "I", "G")
                && Strings.CS.equalsAny(role, ConstValueRepo.GROUP_ROLE_MANAGER, ConstValueRepo.GROUP_ROLE_MEMBER);
    }
}
