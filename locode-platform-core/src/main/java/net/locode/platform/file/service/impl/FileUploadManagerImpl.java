package net.locode.platform.file.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileMD5Maker;
import com.centit.support.image.SvgUtils;
import com.centit.support.office.PdfUtil;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.service.FileUploadManager;
import net.locode.platform.file.utils.FileLibraryPaths;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.compress.archivers.zip.ZipArchiveEntry;
import org.apache.commons.compress.archivers.zip.ZipFile;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.zip.CRC32;
import java.util.zip.CheckedInputStream;

/** 普通上传、秒传及 ZIP 批量上传的内容处理与持久化。 */
@Service("fileUploadManager")
@Transactional(rollbackFor = Exception.class)
public class FileUploadManagerImpl implements FileUploadManager {
    private static final Logger logger = LoggerFactory.getLogger(FileUploadManagerImpl.class);

    @Autowired
    private FileManager fileManager;
    @Autowired
    private FileLibraryManager fileLibraryManager;
    @Autowired
    private FileStore fileStore;
    @Autowired
    private FileFolderInfoDao fileFolderInfoDao;

    @Override
    public String prepareFile(FileInfo fileInfo, Path temporaryFile, String message) throws IOException {
        FileLibraryPaths.validateSegment(fileInfo.getFileName());
        String name = fileInfo.getFileName();
        if (Strings.CI.endsWith(name, ".svg")) {
            SvgUtils.removeSvgJSAction(temporaryFile.toString(), temporaryFile.toString());
            message = I18nSupport.getMessage("info.200.file_upload_success_svg_script_removed");
        } else if (Strings.CI.endsWith(name, ".pdf") && PdfUtil.pdfContainsJSAction(temporaryFile.toString())) {
            fileInfo.setFileName(name + ".rn");
            message = I18nSupport.getMessage("info.200.file_upload_success_pdf_js_renamed", fileInfo.getFileName());
        }
        if (UploadDownloadUtils.hasSensitiveExtName(fileInfo.getFileName())) {
            fileInfo.setFileName(fileInfo.getFileName() + ".rn");
            message = I18nSupport.getMessage("info.200.file_upload_success_sensitive_name_renamed", fileInfo.getFileName());
        }
        long size = Files.size(temporaryFile);
        fileInfo.setFileSize(size);
        fileInfo.setFileMd5(FileMD5Maker.makeFileMD5(temporaryFile.toFile()));
        return message;
    }

    @Override
    public void savePreparedFile(FileLibraryInfo library, FileInfo fileInfo, Path temporaryFile) throws IOException {
        FileStoreInfo store = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());
        boolean existing = store != null && fileStore.checkFile(store);
        if (!existing) {
            store = fileStore.saveFile(fileInfo.getFileMd5(), temporaryFile.toString(), false);
            // Content storage is outside the DB transaction. Never delete a shared MD5 on rollback.
            // Keep an explicit diagnostic for an unreferenced object requiring storage reconciliation.
            String md5 = fileInfo.getFileMd5();
            if (TransactionSynchronizationManager.isSynchronizationActive()) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override
                    public void afterCompletion(int status) {
                        if (status != STATUS_COMMITTED) {
                            logger.warn("Upload metadata rolled back; retained content {} for storage reconciliation", md5);
                        }
                    }
                });
            }
        }
        saveUploadedFileInfo(library, fileInfo);
        if (existing) fileManager.increaseFileStoreReference(store);
        else fileManager.saveFileStoreInfo(store);
    }

    @Override
    public String saveExistingFile(FileLibraryInfo library, FileInfo fileInfo, FileStoreInfo store) {
        FileLibraryPaths.validateSegment(fileInfo.getFileName());
        fileInfo.setFileSize(store.getFileSize());
        String message = I18nSupport.getMessage("info.200.file_instant_upload_success");
        if (UploadDownloadUtils.hasSensitiveExtName(fileInfo.getFileName())) {
            fileInfo.setFileName(fileInfo.getFileName() + ".rn");
            message = I18nSupport.getMessage("info.200.file_instant_upload_success_sensitive_name_renamed",
                    fileInfo.getFileName());
        }
        saveUploadedFileInfo(library, fileInfo);
        fileManager.increaseFileStoreReference(store);
        return message;
    }

    private void saveUploadedFileInfo(FileLibraryInfo library, FileInfo fileInfo) {
        if (fileLibraryManager.isStandaloneFileLibrary(library)) {
            // A new upload must not rewrite an attachment already bound to a business record.
            fileManager.saveNewFileInfo(fileInfo);
        } else {
            fileManager.saveFileInfo(fileInfo);
        }
    }

    @Override
    public JSONObject uploadedFileInfo(FileInfo fileInfo) {
        FileLibraryPaths.validateSegment(fileInfo.getFileName());
        FileFolderInfo folder = fileLibraryManager.getFileFolderInfoById(fileInfo.getFolderId());
        if (folder == null || !Strings.CS.equals(folder.getLibraryId(), fileInfo.getLibraryId())) {
            throw FileLibraryPaths.invalidPath(fileInfo.getFolderId());
        }
        String folderPath = fileLibraryManager.getFileFolderPath(folder);
        JSONObject result = new JSONObject();
        result.put("fileId", fileInfo.getFileId());
        result.put("fileMd5", fileInfo.getFileMd5());
        result.put("fileSize", fileInfo.getFileSize());
        result.put("fileName", fileInfo.getFileName());
        result.put("path", folderPath.isEmpty() ? fileInfo.getFileName() : folderPath + "/" + fileInfo.getFileName());
        return result;
    }

    private record StagedFile(String path, FileInfo info, Path content) { }
    private record ArchivePlan(List<StagedFile> files, Set<String> directories) { }

    @Override
    public JSONObject importZip(MultipartFile archive, String folderId, UserInfo user,
                                String libraryId, String applicationId, String topUnit) throws IOException {
        FileFolderInfo target = fileLibraryManager.getFileFolderInfoById(folderId);
        if (target == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.file_folder_not_found"));
        }
        FileLibraryInfo library = fileLibraryManager.getFileLibraryInfoById(target.getLibraryId());
        assertTarget(library, target, user, libraryId, applicationId, topUnit);
        if (!fileLibraryManager.checkTenantFileSpace(library.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.tenant_file_space_not_enough", library.getTopUnit()));
        }
        Path tempRoot = Path.of(SystemTempFileUtils.getTempDirectory());
        Files.createDirectories(tempRoot);
        Path workspace = Files.createTempDirectory(tempRoot, "file-zip-");
        try {
            Path compressed = workspace.resolve("archive.zip");
            try (InputStream input = archive.getInputStream(); OutputStream output = Files.newOutputStream(compressed)) {
                input.transferTo(output);
            }
            ArchivePlan plan = stageArchive(compressed, workspace, library, user);
            // Re-read and lock the destination before metadata writes. Recheck authorization under that lock.
            FileFolderInfo locked = fileFolderInfoDao.getFolderByIdForUpdate(folderId);
            if (locked == null || !Strings.CS.equals(locked.getLibraryId(), target.getLibraryId())) {
                throw invalidZip(folderId);
            }
            library = fileLibraryManager.getFileLibraryInfoById(locked.getLibraryId());
            assertTarget(library, locked, user, libraryId, applicationId, topUnit);
            Map<String, FileFolderInfo> folders = preflightDirectories(plan, locked, library, user);
            int created = createDirectories(folders, library, user);
            JSONArray files = new JSONArray();
            for (StagedFile staged : plan.files()) {
                staged.info().setFolderId(folders.get(parentPath(staged.path())).getFolderId());
                // Keep ordinary-library content deduplication and standalone-library attachment identity rules.
                savePreparedFile(library, staged.info(), staged.content());
                files.add(uploadedFileInfo(staged.info()));
            }
            JSONObject result = new JSONObject();
            result.put("folderId", folderId);
            result.put("importedFileCount", files.size());
            result.put("createdFolderCount", created);
            result.put("files", files);
            return result;
        } finally {
            try (var paths = Files.walk(workspace)) {
                for (Path path : paths.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(path);
            }
        }
    }

    private void assertTarget(FileLibraryInfo library, FileFolderInfo target, UserInfo user,
                              String libraryId, String applicationId, String topUnit) {
        if (library == null || Boolean.TRUE.equals(library.getIsDeleted()) || user == null
                || !matches(libraryId, library.getLibraryId()) || !matches(applicationId, library.getLibraryId())
                || !matches(topUnit, library.getTopUnit())
                || !fileLibraryManager.checkWebAccessFolderPower(user, target, "W")) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.file_upload_denied"));
        }
        fileLibraryManager.getFileFolderPath(target);
    }

    private boolean matches(String supplied, String actual) {
        return StringUtils.isBlank(supplied) || Strings.CS.equals(supplied, actual);
    }

    private ArchivePlan stageArchive(Path compressed, Path workspace, FileLibraryInfo library, UserInfo user)
            throws IOException {
        List<StagedFile> files = new ArrayList<>();
        Set<String> directories = new TreeSet<>(Comparator.comparingInt((String value) -> value.split("/").length)
                .thenComparing(Comparator.naturalOrder()));
        Set<String> entryPaths = new HashSet<>();
        Set<String> finalFiles = new HashSet<>();
        try (ZipFile zip = ZipFile.builder().setPath(compressed).setCharset(StandardCharsets.UTF_8).get()) {
            Enumeration<ZipArchiveEntry> entries = zip.getEntries();
            int count = 0;
            while (entries.hasMoreElements()) {
                ZipArchiveEntry entry = entries.nextElement();
                if (++count > FileLibraryPaths.ZIP_MAX_ENTRIES || !zip.canReadEntryData(entry)
                        || entry.getGeneralPurposeBit().usesEncryption() || entry.isUnixSymlink()) {
                    throw invalidZip(entry.getName());
                }
                int kind = entry.getUnixMode() & 0170000;
                if (kind != 0 && kind != (entry.isDirectory() ? 0040000 : 0100000)) throw invalidZip(entry.getName());
                String path = entryPath(entry);
                if (!entryPaths.add(path)) throw invalidZip(path);
                String parent = entry.isDirectory() ? path : parentPath(path);
                addDirectories(directories, parent);
                if (entry.isDirectory()) {
                    if (entry.getSize() > 0) throw invalidZip(path);
                    continue;
                }
                if (entry.getSize() < 0 || entry.getCompressedSize() < 0 || entry.getCrc() < 0) throw invalidZip(path);
                Path content = Files.createTempFile(workspace, "entry-", ".tmp");
                CRC32 crc = new CRC32();
                long size;
                try (InputStream input = new CheckedInputStream(zip.getInputStream(entry), crc);
                     OutputStream output = Files.newOutputStream(content)) {
                    size = input.transferTo(output);
                }
                if (size != entry.getSize() || crc.getValue() != entry.getCrc()) throw invalidZip(path);
                FileInfo file = new FileInfo();
                file.setFileName(path.substring(parent.isEmpty() ? 0 : parent.length() + 1));
                file.setLibraryId(library.getLibraryId());
                file.setTopUnit(library.getTopUnit());
                file.setApplicationId(library.getLibraryId());
                file.setFileOwner(user.getUserCode());
                file.setCreator(user.getUserCode());
                file.setCreateTime(DatetimeOpt.currentUtilDate());
                prepareFile(file, content, I18nSupport.getMessage("info.200.file_upload_success"));
                String finalPath = parent.isEmpty() ? file.getFileName() : parent + "/" + file.getFileName();
                if (!finalFiles.add(finalPath)) throw invalidZip(finalPath);
                files.add(new StagedFile(finalPath, file, content));
            }
        } catch (IllegalArgumentException e) {
            throw invalidZip(compressed.getFileName().toString());
        } catch (IOException e) {
            ObjectException invalid = invalidZip(compressed.getFileName().toString());
            invalid.initCause(e);
            throw invalid;
        }
        for (String path : finalFiles) {
            if (directories.contains(path)) throw invalidZip(path);
        }
        if ((long) directories.size() + files.size() > FileLibraryPaths.ZIP_MAX_ENTRIES) throw invalidZip("");
        return new ArchivePlan(files, directories);
    }

    private String entryPath(ZipArchiveEntry entry) {
        String path = entry.getName();
        // Commons Compress normalizes FAT backslashes before exposing getName(). Inspect the original name too.
        byte[] rawName = entry.getRawName();
        if (rawName != null) {
            String rawPath = new String(rawName, StandardCharsets.UTF_8);
            if (rawPath.startsWith("/") || rawPath.indexOf('\\') >= 0 || rawPath.indexOf('\ufffd') >= 0) {
                throw invalidZip(rawPath);
            }
        }
        if (path == null || path.startsWith("/") || path.indexOf('\\') >= 0 || path.indexOf('\ufffd') >= 0) {
            throw invalidZip(path);
        }
        if (entry.isDirectory()) path = path.substring(0, path.length() - 1);
        String[] segments = path.split("/", -1);
        if (segments.length > FileLibraryPaths.ZIP_MAX_DEPTH) throw invalidZip(path);
        for (String segment : segments) FileLibraryPaths.validateSegment(segment);
        return path;
    }

    private void addDirectories(Set<String> directories, String path) {
        while (!path.isEmpty()) {
            directories.add(path);
            path = parentPath(path);
        }
    }

    private Map<String, FileFolderInfo> preflightDirectories(ArchivePlan plan, FileFolderInfo target,
                                                            FileLibraryInfo library, UserInfo user) {
        Map<String, FileFolderInfo> folders = new LinkedHashMap<>();
        folders.put("", target);
        boolean mayCreate = !fileLibraryManager.isStandaloneFileLibrary(library)
                || fileLibraryManager.checkWebManageLibraryPower(user, library);
        for (String path : plan.directories()) {
            FileFolderInfo parent = folders.get(parentPath(path));
            FileFolderInfo existing = parent == null ? null : fileFolderInfoDao.getObjectByProperties(
                    CollectionsOpt.createHashMap("libraryId", library.getLibraryId(), "parentFolder", parent.getFolderId(),
                            "folderName", path.substring(path.lastIndexOf('/') + 1)));
            if (existing != null && (!Strings.CS.equals(existing.getLibraryId(), library.getLibraryId())
                    || !fileLibraryManager.checkWebAccessFolderPower(user, existing, "W"))) {
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                        I18nSupport.getMessage("error.403.file_upload_denied"));
            }
            if (existing == null && !mayCreate) {
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                        I18nSupport.getMessage("error.403.file_folder_create_denied"));
            }
            if (existing == null && parent != null && fileLibraryManager.getLastVersionFileByName(
                    parent.getFolderId(), path.substring(path.lastIndexOf('/') + 1)) != null) {
                throw invalidZip(path);
            }
            folders.put(path, existing);
        }
        for (StagedFile file : plan.files()) {
            FileFolderInfo parent = folders.get(parentPath(file.path()));
            if (parent != null && fileFolderInfoDao.getObjectByProperties(CollectionsOpt.createHashMap(
                    "libraryId", library.getLibraryId(), "parentFolder", parent.getFolderId(),
                    "folderName", file.info().getFileName())) != null) {
                throw invalidZip(file.path());
            }
        }
        return folders;
    }

    private int createDirectories(Map<String, FileFolderInfo> folders, FileLibraryInfo library, UserInfo user) {
        int created = 0;
        for (Map.Entry<String, FileFolderInfo> entry : folders.entrySet()) {
            if (entry.getValue() != null) continue;
            FileFolderInfo parent = folders.get(parentPath(entry.getKey()));
            FileFolderInfo folder = new FileFolderInfo();
            folder.setFolderId(UuidOpt.getUuidAsString22());
            folder.setFolderName(entry.getKey().substring(entry.getKey().lastIndexOf('/') + 1));
            folder.setParentFolder(parent.getFolderId());
            folder.setLibraryId(library.getLibraryId());
            folder.setReadPower(parent.getReadPower());
            folder.setWritePower(parent.getWritePower());
            folder.setCreator(user.getUserCode());
            folder.setLastUpdator(user.getUserCode());
            fileLibraryManager.saveFileFolderInfo(folder);
            entry.setValue(folder);
            created++;
        }
        return created;
    }

    private static String parentPath(String path) {
        int slash = path.lastIndexOf('/');
        return slash < 0 ? "" : path.substring(0, slash);
    }

    private static ObjectException invalidZip(String entry) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.file_zip_invalid", entry));
    }
}
