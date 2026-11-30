package net.locode.platform.file.utils;

import com.alibaba.fastjson2.JSONArray;
import com.centit.support.common.ObjectException;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserInfo;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** An authorized, immutable selection of directory contents used for both cache identity and ZIP output. */
public final class DirectoryZipArchive {
    private static final Object[] CACHE_LOCKS = new Object[64];
    static {
        for (int i = 0; i < CACHE_LOCKS.length; i++) CACHE_LOCKS[i] = new Object();
    }

    private record Entry(String path, FileInfo file, FileStoreInfo store) {
    }

    private final List<Entry> entries = new ArrayList<>();
    private final Set<String> paths = new HashSet<>();
    private final FileFolderManager fileFolderManager;
    private final FileManager files;
    private final FileStore storage;
    private final UserInfo user;
    private final boolean latestOnly;
    private final String libraryId;
    private final String topUnit;
    private final Set<String> visitedFolders = new HashSet<>();
    private final String entityTag;

    public DirectoryZipArchive(FileFolderInfo root, FileFolderManager fileFolderManager, FileManager files,
                               FileStore storage, UserInfo user, boolean latestOnly) {
        this(root, fileFolderManager, files, storage, user, latestOnly, null);
    }

    public DirectoryZipArchive(FileFolderInfo root, FileFolderManager fileFolderManager, FileManager files,
                               FileStore storage, UserInfo user, boolean latestOnly, String topUnit) {
        this.fileFolderManager = fileFolderManager;
        this.files = files;
        this.storage = storage;
        this.user = user;
        this.latestOnly = latestOnly;
        this.libraryId = root.getLibraryId();
        this.topUnit = topUnit;
        collect(root, "");
        JSONArray manifest = new JSONArray();
        manifest.add(latestOnly);
        for (Entry entry : entries) {
            JSONArray fact = new JSONArray();
            fact.add(entry.path());
            fact.add(entry.file() == null ? null : entry.file().getFileId());
            fact.add(entry.store() == null ? null : entry.store().getFileMd5());
            fact.add(entry.store() == null ? null : entry.store().getFileSize());
            manifest.add(fact);
        }
        entityTag = UploadDownloadUtils.entityTag(manifest.toJSONString());
    }

    public String entityTag() {
        return entityTag;
    }

    private void collect(FileFolderInfo folder, String base) {
        if (!libraryId.equals(folder.getLibraryId()) || !visitedFolders.add(folder.getFolderId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.file_path_invalid", base));
        }
        if (!fileFolderManager.checkWebAccessFolderPower(user, folder, "R")) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.file_download_folder_denied"));
        }
        List<FileFolderInfo> children = fileFolderManager.listSubFoldersByFolderId(folder.getFolderId());
        children = children == null ? new ArrayList<>() : new ArrayList<>(children);
        children.sort(Comparator.comparing(FileFolderInfo::getFolderName)
                .thenComparing(FileFolderInfo::getFolderId));
        // Reserve directory paths first, so all-record suffixes cannot collide with a subdirectory.
        for (FileFolderInfo child : children) {
            FileLibraryPaths.validateSegment(child.getFolderName());
            reserve(base + child.getFolderName());
        }
        if (!base.isEmpty()) addEntry(new Entry(base, null, null));
        List<FileInfo> members = fileFolderManager.listFilesByFolderId(folder.getFolderId());
        members = members == null ? new ArrayList<>() : new ArrayList<>(members);
        members.sort(FileVersionOrder.LATEST_FIRST);
        Set<String> seenNames = new HashSet<>();
        // Original names are also reserved, preventing a generated historical suffix stealing a real filename.
        Set<String> originalNames = new HashSet<>();
        for (FileInfo member : members) {
            if (topUnit != null && (!topUnit.equals(member.getTopUnit()) || !libraryId.equals(member.getLibraryId()))) {
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                        I18nSupport.getMessage("error.403.file_access_denied"));
            }
            FileLibraryPaths.validateSegment(member.getFileName());
            originalNames.add(member.getFileName());
        }
        for (FileInfo member : members) {
            boolean duplicate = !seenNames.add(member.getFileName());
            if (latestOnly && duplicate) continue;
            // A false return means authorized access without a download log (e.g. public static files).
            // Authorization failures are exceptions, unlike the directory permission predicate.
            fileFolderManager.checkWebAccessFilePower(user, member);
            FileStoreInfo store = files.getFileStoreInfoById(member.getFileMd5());
            if (store == null || store.getFileSize() == null || store.getFileSize() < 0
                    || !storage.checkFile(store)) {
                throw new ObjectException(UploadDownloadUtils.ERROR_FILE_NOT_EXIST,
                        I18nSupport.getMessage("error.604.file_info_not_found"));
            }
            String name = member.getFileName();
            if (duplicate || paths.contains(base + name)) {
                if (latestOnly) {
                    throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.file_path_invalid", base + name));
                }
                int suffix = 1;
                do {
                    name = historicalName(member.getFileName(), suffix++);
                } while (originalNames.contains(name) || paths.contains(base + name));
            }
            reserve(base + name);
            addEntry(new Entry(base + name, member, store));
        }
        for (FileFolderInfo child : children) collect(child, base + child.getFolderName() + "/");
    }

    private static String historicalName(String name, int suffix) {
        int extension = name.lastIndexOf('.');
        if (extension <= 0) return name + "(" + suffix + ")";
        return name.substring(0, extension) + "(" + suffix + ")" + name.substring(extension);
    }

    private void reserve(String path) {
        if (!paths.add(path)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.file_path_invalid", path));
        }
    }

    private void addEntry(Entry entry) {
        if (entries.size() >= FileLibraryPaths.ZIP_MAX_ENTRIES
                || entry.path().split("/").length > FileLibraryPaths.ZIP_MAX_DEPTH) {
            throw invalidArchive(entry.path());
        }
        entries.add(entry);
    }

    private static ObjectException invalidArchive(String path) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.file_zip_invalid", path));
    }

    /** Read the same authorized files as raw bytes for a bounded project snapshot. */
    public Map<String, byte[]> readFiles(long maxFileBytes, long maxTotalBytes) throws IOException {
        long total = 0;
        for (Entry entry : entries) {
            if (entry.store() == null) continue;
            long size = entry.store().getFileSize();
            if (size > Math.min(maxFileBytes, Integer.MAX_VALUE) || size > maxTotalBytes - total) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.project_archive.limits", entry.path()));
            }
            total += size;
        }
        Map<String, byte[]> contents = new TreeMap<>();
        for (Entry entry : entries) {
            if (entry.store() == null) continue;
            int size = entry.store().getFileSize().intValue();
            try (InputStream input = storage.loadFileStream(entry.store())) {
                byte[] bytes = input.readNBytes(size);
                if (bytes.length != size || input.read() != -1) throw contentReadFailure();
                contents.put(entry.path(), bytes);
            }
        }
        return contents;
    }

    public Path materialize() throws IOException {
        Path directory = Path.of(SystemTempFileUtils.getTempDirectory(), "directory-zip");
        Files.createDirectories(directory);
        String key = entityTag.substring(1, entityTag.length() - 1);
        Path complete = directory.resolve(key + ".zip");
        synchronized (CACHE_LOCKS[Math.floorMod(key.hashCode(), CACHE_LOCKS.length)]) {
            if (Files.isRegularFile(complete)) {
                return complete;
            }
            Path pending = Files.createTempFile(directory, key + "-", ".part");
            try {
                try (OutputStream output = Files.newOutputStream(pending);
                     ZipOutputStream zip = new ZipOutputStream(output, StandardCharsets.UTF_8)) {
                    for (Entry entry : entries) {
                        ZipEntry zipped = new ZipEntry(entry.path());
                        zipped.setTime(0);
                        zip.putNextEntry(zipped);
                        if (entry.file() != null) {
                            try (InputStream content = storage.loadFileStream(entry.store())) {
                                long copied = content.transferTo(zip);
                                if (copied != entry.store().getFileSize()) {
                                    throw contentReadFailure();
                                }
                            }
                        }
                        zip.closeEntry();
                    }
                }
                Files.move(pending, complete, StandardCopyOption.ATOMIC_MOVE);
                return complete;
            } finally {
                Files.deleteIfExists(pending);
            }
        }
    }

    private static IOException contentReadFailure() {
        return new IOException(I18nSupport.getMessage("error.500.file_compress_error"));
    }
}
