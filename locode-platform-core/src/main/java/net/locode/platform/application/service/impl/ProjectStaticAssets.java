package net.locode.platform.application.service.impl;

import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.utils.ProjectArchiveIO;
import net.locode.platform.application.utils.ProjectArchiveLayout;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.service.FileUploadManager;
import net.locode.platform.file.utils.DirectoryZipArchive;
import net.locode.platform.file.utils.FileLibraryPaths;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeMap;

/** Connects the project archive's binary static paths to the project's native file library. */
@Component
class ProjectStaticAssets {
    private static final String DIRECTORY = "static";

    @Autowired private FileLibraryManager libraries;
    @Autowired private FileFolderManager folders;
    @Autowired private FileFolderInfoDao folderDao;
    @Autowired private FileManager files;
    @Autowired private FileStore storage;
    @Autowired private FileUploadManager uploads;

    Map<String, byte[]> capture(ApplicationInfo application, UserInfo user) {
        FileLibraryInfo library = projectLibrary(application);
        if (library == null) return Map.of();
        FileFolderInfo folder = staticFolder(library);
        if (folder == null) return Map.of();
        DirectoryZipArchive selected = new DirectoryZipArchive(folder, folders, files, storage, user,
                true, library.getTopUnit());
        try {
            ProjectArchiveIO.Limits limits = ProjectArchiveIO.DEFAULT_LIMITS;
            Map<String, byte[]> result = new LinkedHashMap<>();
            selected.readFiles(limits.maxFileBytes(), limits.maxTotalBytes()).forEach(
                    (path, content) -> result.put(ProjectArchiveLayout.STATIC_PREFIX + path, content));
            return result;
        } catch (IOException failure) {
            throw ioFailure(failure);
        }
    }

    int importFiles(ApplicationInfo application, ProjectArchivePackage archive, UserInfo user) {
        Map<String, byte[]> relativeFiles = new TreeMap<>();
        for (String path : archive.filePaths()) {
            if (ProjectArchiveLayout.isStaticFile(path)) {
                relativeFiles.put(path.substring(ProjectArchiveLayout.STATIC_PREFIX.length()), archive.file(path));
            }
        }
        if (relativeFiles.isEmpty()) return 0;
        FileLibraryInfo library = projectLibrary(application);
        if (library == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.file_library_not_found"));
        }
        FileFolderInfo target = ensureStaticFolder(library, user);
        try {
            return uploads.importFiles(relativeFiles, target.getFolderId(), user, library.getLibraryId(), library.getTopUnit());
        } catch (IOException failure) {
            throw ioFailure(failure);
        }
    }

    private FileLibraryInfo projectLibrary(ApplicationInfo application) {
        FileLibraryInfo library = libraries.getFileLibraryInfoById(application.getApplicationId());
        if (library != null && (Boolean.TRUE.equals(library.getIsDeleted()) || !"I".equals(library.getLibraryType())
                || !Strings.CS.equals(library.getLibraryId(), application.getApplicationId())
                || StringUtils.isBlank(application.getTopUnit())
                || !Strings.CS.equals(library.getTopUnit(), application.getTopUnit()))) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_library_access_denied"));
        }
        return library;
    }

    private FileFolderInfo staticFolder(FileLibraryInfo library) {
        FileFolderInfo folder = folders.getFileFolderByPath(library, DIRECTORY);
        if (folder != null) assertStaticFolder(library, folder);
        return folder;
    }

    private FileFolderInfo ensureStaticFolder(FileLibraryInfo library, UserInfo user) {
        FileFolderInfo target = staticFolder(library);
        if (target != null) return lockStaticFolder(library, target);
        FileFolderInfo root = folderDao.getFolderByIdForUpdate(library.getLibraryId());
        if (root == null || !Strings.CS.equals(library.getLibraryId(), root.getLibraryId()) || !"/".equals(root.getParentFolder())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_library_root_missing"));
        }
        target = staticFolder(library);
        if (target != null) return lockStaticFolder(library, target);
        if (!folders.checkWebAccessFolderPower(user, root, "W")) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_folder_create_denied"));
        }
        if (folders.getLastVersionFileByName(root.getFolderId(), DIRECTORY) != null) {
            throw FileLibraryPaths.invalidPath(DIRECTORY);
        }
        target = newStaticFolder(library.getLibraryId(), user.getUserCode());
        folders.saveFileFolderInfo(target);
        return target;
    }

    private FileFolderInfo lockStaticFolder(FileLibraryInfo library, FileFolderInfo folder) {
        FileFolderInfo locked = folderDao.getFolderByIdForUpdate(folder.getFolderId());
        assertStaticFolder(library, locked);
        return locked;
    }

    private static void assertStaticFolder(FileLibraryInfo library, FileFolderInfo folder) {
        if (folder == null || !library.getLibraryId().equals(folder.getLibraryId())
                || !library.getLibraryId().equals(folder.getParentFolder()) || !DIRECTORY.equals(folder.getFolderName())) {
            throw FileLibraryPaths.invalidPath(DIRECTORY);
        }
    }

    static FileFolderInfo newStaticFolder(String libraryId, String userCode) {
        FileFolderInfo folder = new FileFolderInfo();
        folder.setFolderId(UuidOpt.getUuidAsString22());
        folder.setLibraryId(libraryId);
        folder.setParentFolder(libraryId);
        folder.setFolderName(DIRECTORY);
        folder.setReadPower("A");
        folder.setWritePower("W");
        folder.setCreator(userCode);
        folder.setLastUpdator(userCode);
        return folder;
    }

    private static ObjectException ioFailure(IOException error) {
        ObjectException failure = new ObjectException(I18nSupport.getMessage("error.500.file_copy_failed", DIRECTORY));
        failure.initCause(error);
        return failure;
    }
}
