package net.locode.platform.file.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileIOOpt;
import com.centit.support.file.FileMD5Maker;
import com.centit.support.file.FileType;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.file.dao.*;
import net.locode.platform.file.po.FileDownloadAuth;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.utils.AbstractOfficeToPdf;
import net.locode.platform.file.utils.FileVersionOrder;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.Date;
import java.util.List;

/**
 * 文件内容（FileInfo / FileStoreInfo）管理实现。
 * 文件库与文件夹结构管理（库/文件夹 CRUD、权限校验、空间检查、按文件夹列文件等）已拆分至
 * {@link FileLibraryManagerImpl}；本类的 {@link #getLastVersionFileByPath} 通过 folder DAO
 * 解析路径取文件，不依赖 {@link net.locode.platform.file.service.FileLibraryManager}。
 */
@Service("fileManager")
@Transactional
public class FileManagerImpl implements FileManager {
    private static final String ATTACHMENT_CATALOG = "C";

    @Autowired
    private FileStore fileStore;

    @Autowired
    private FileInfoDao fileInfoDao;

    @Autowired
    private FileStoreInfoDao fileStoreInfoDao;

    @Autowired
    private FileFolderInfoDao fileFolderInfoDao;

    @Autowired
    private FileDownloadAuthDao fileDownloadAuthDao;

    private static final org.slf4j.Logger logger = org.slf4j.LoggerFactory.getLogger(FileManagerImpl.class);

    @Override
    public JSONObject loadFileContent(String topUnit, String fileId) {
        FileInfo fileInfo = fileInfoDao.getObjectById(fileId);
        if (fileInfo == null) return null;
        if (!Strings.CS.equals(topUnit, fileInfo.getTopUnit())) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    I18nSupport.getMessage("error.403.file_not_belong_to_tenant", fileId));
        }
        FileStoreInfo fileStoreInfo = fileStoreInfoDao.getObjectById(fileInfo.getFileMd5());
        if (fileStoreInfo == null) return null;
        try {
            JSONObject jsonObject = JSONObject.from(fileInfo);
            jsonObject.put(ConstantValue.FILE_CONTENT, fileStore.loadFileStream(fileStoreInfo));
            return jsonObject;
        } catch (IOException e) {
            logger.error("loadFileContent {} error:{}", fileId, e.getMessage(), e);
        }
        return null;
    }

    @Override
    public JSONObject loadPreviewFileContent(String topUnit, String fileId) {
        FileInfo fileInfo = fileInfoDao.getObjectById(fileId);
        if (fileInfo == null) return null;
        if (!Strings.CS.equals(topUnit, fileInfo.getTopUnit())) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    I18nSupport.getMessage("error.403.file_not_belong_to_tenant", fileId));
        }
        FileStoreInfo fileStoreInfo = null;
        if (AbstractOfficeToPdf.canTransToPdf(fileInfo.getFileType()) &&
                StringUtils.isBlank(fileInfo.getPreviewFileMd5())) {
            try {
                fileStoreInfo = makePreviewFile(fileInfo);
                fileInfo.setFileName(FileType.truncateFileExtName(fileInfo.getFileName()) + ".pdf");
            } catch (IOException e) {
                logger.error("makePreviewFile {} error:{}", fileId, e.getMessage(), e);
            }
        }
        if (fileStoreInfo == null && StringUtils.isNotBlank(fileInfo.getPreviewFileMd5())) {
            fileStoreInfo = fileStoreInfoDao.getObjectById(fileInfo.getPreviewFileMd5());
            fileInfo.setFileName(FileType.truncateFileExtName(fileInfo.getFileName())
                    + "." + fileInfo.getPreviewType());
        }
        if (fileStoreInfo == null) {
            fileStoreInfo = fileStoreInfoDao.getObjectById(fileInfo.getFileMd5());
        }
        if (fileStoreInfo == null) return null;
        try {
            JSONObject jsonObject = JSONObject.from(fileInfo);
            jsonObject.put(ConstantValue.FILE_CONTENT, fileStore.loadFileStream(fileStoreInfo));
            return jsonObject;
        } catch (IOException e) {
            logger.error("loadPreviewFileContent {} error:{}", fileId, e.getMessage(), e);
        }
        return null;
    }

    @Override
    public InputStream loadFileStream(String fileMd5) throws IOException {
        FileStoreInfo fileStoreInfo = fileStoreInfoDao.getObjectById(fileMd5);
        if (fileStoreInfo == null) return null;
        return fileStore.loadFileStream(fileStoreInfo);
    }

    @Override
    public InputStream loadFileStream(String topUnit, String fileId) throws IOException {
        FileInfo fileInfo = fileInfoDao.getObjectById(fileId);
        if (fileInfo == null) return null;
        if (!Strings.CS.equals(topUnit, fileInfo.getTopUnit())) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    I18nSupport.getMessage("error.403.file_not_belong_to_tenant", fileId));
        }
        return loadFileStream(fileInfo.getFileMd5());
    }

    @Override
    public String saveFile(FileInfo fileInfo, InputStream is) throws IOException {
        String filePath = SystemTempFileUtils.getRandomTempFilePath();
        FileIOOpt.writeInputStreamToFile(is, filePath);
        String fileMd5 = FileMD5Maker.makeFileMD5(new File(filePath));
        fileInfo.setFileMd5(fileMd5);
        FileStoreInfo fileStoreInfo = fileStore.saveFile(fileMd5, filePath, false);
        fileInfo.setFileSize(fileStoreInfo.getFileSize());
        saveFileStoreInfo(fileStoreInfo, true);
        saveFileInfo(fileInfo);
        return fileInfo.getFileId();
    }

    @Override
    public void deleteFile(String libraryId, String fileId) {
        FileInfo fileInfo = fileInfoDao.getObjectById(fileId);
        if (fileInfo == null) return;
        if (Strings.CS.equalsAny(libraryId, fileInfo.getLibraryId(), fileInfo.getApplicationId())) {
            deleteFile(fileId);
        } else {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    I18nSupport.getMessage("error.403.file_not_belong_to_library", fileId));
        }
    }

    @Override
    public void authFileAccess(String fileId, String userCode, String author, String autoDesc) {
        FileInfo fileInfo = fileInfoDao.getObjectById(fileId);
        if (fileInfo == null) return;
        if (Strings.CS.equals(userCode, fileInfo.getFileOwner())) {
            return;
        }
        if (!SecurityMetadata.isTenantUser(fileInfo.getTopUnit(), userCode)) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    I18nSupport.getMessage("error.403.file_auth_not_belong_to_tenant", fileId));
        }
        FileDownloadAuth auth = new FileDownloadAuth();
        auth.setFileId(fileId);
        auth.setUserCode(userCode);
        auth.setAuthTime(DatetimeOpt.currentUtilDate());
        auth.setAuthor(author);
        auth.setAuthDesc(autoDesc);
        fileDownloadAuthDao.mergeObject(auth);
    }

    @Override
    public FileInfo getFileInfoById(String fileId) {
        return fileInfoDao.getObjectById(fileId);
    }

    @Override
    public FileInfo getLastVersionFileByPath(String libraryId, List<String> folderPath, String fileName) {
        String parentFolder = libraryId;
        FileFolderInfo folderInfo = fileFolderInfoDao.getObjectById(libraryId);
        if (folderInfo == null) {
            return null;
        }
        for (String path : folderPath) { // 找到最后一个目录
            FileFolderInfo tempInfo = fileFolderInfoDao.getObjectByProperties(
                    CollectionsOpt.createHashMap("libraryId", libraryId,
                            "folderName", path, "parentFolder", parentFolder));
            if (tempInfo == null) {
                return null;
            }
            folderInfo = tempInfo;
            parentFolder = folderInfo.getFolderId();
        }
        return fileInfoDao.getLaseVersionFile(libraryId, folderInfo.getFolderId(), fileName);
    }

    @Override
    public void saveFileInfo(FileInfo fileInfo) {
        fileInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        if (StringUtils.isBlank(fileInfo.getFileId())) {
            //检测重复文件
            FileInfo dbFileInfo = fileInfoDao.fetchFileInfoByContent(fileInfo);
            if (dbFileInfo != null) {
                fileInfo.setFileId(dbFileInfo.getFileId());
                updateFileInfo(fileInfo);
                return;
            }
            saveNewFileInfo(fileInfo);
            return;
        }
        updateFileInfo(fileInfo);
    }

    @Override
    public boolean saveUploadedFileInfo(FileInfo fileInfo) {
        List<FileInfo> versions = fileInfoDao.listFileVersions(
                fileInfo.getLibraryId(), fileInfo.getFolderId(), fileInfo.getFileName()).stream()
                .filter(file -> Strings.CS.equals(fileInfo.getTopUnit(), file.getTopUnit()))
                .sorted(FileVersionOrder.LATEST_FIRST)
                .toList();
        Date latest = versions.isEmpty() ? null : versions.get(0).getLastUpdateTime();
        Date uploadedAt = DatetimeOpt.currentUtilDate();
        if (latest != null && !uploadedAt.after(latest)) {
            uploadedAt = new Date(latest.getTime() + 1);
        }
        fileInfo.setLastUpdateTime(uploadedAt);

        if (StringUtils.isNotBlank(fileInfo.getFileId())) {
            FileInfo existing = fileInfoDao.getObjectById(fileInfo.getFileId());
            if (existing == null) {
                throw new ObjectException(I18nSupport.getMessage("error.604.file_info_not_found"));
            }
            boolean newReference = !Strings.CI.equals(existing.getFileMd5(), fileInfo.getFileMd5());
            if (!newReference) {
                fileInfo.setFileMd5(existing.getFileMd5());
                fileInfo.setPreviewFileMd5(existing.getPreviewFileMd5());
                fileInfo.setPreviewType(existing.getPreviewType());
            }
            updateFileInfo(fileInfo);
            return newReference;
        }

        if (!ATTACHMENT_CATALOG.equals(fileInfo.getFileCatalog())) {
            for (FileInfo existing : versions) {
                if (!ATTACHMENT_CATALOG.equals(existing.getFileCatalog())
                        && Strings.CI.equals(fileInfo.getFileMd5(), existing.getFileMd5())) {
                    refreshUploadedFileInfo(existing, fileInfo);
                    return false;
                }
            }
        }
        saveNewFileInfo(fileInfo);
        return true;
    }

    private void refreshUploadedFileInfo(FileInfo existing, FileInfo upload) {
        existing.setFileDesc(upload.getFileDesc() == null ? existing.getFileDesc() : upload.getFileDesc());
        existing.setFileCatalog(StringUtils.defaultIfBlank(upload.getFileCatalog(), existing.getFileCatalog()));
        existing.setFileType(upload.getFileType());
        existing.setFileSize(upload.getFileSize());
        existing.setFileState(upload.getFileState());
        existing.setLastUpdator(upload.getLastUpdator());
        existing.setLastUpdateTime(upload.getLastUpdateTime());
        fileInfoDao.updateObject(new String[]{"fileDesc", "fileCatalog", "fileType", "fileSize",
                "fileState", "lastUpdator", "lastUpdateTime"}, existing);
        upload.setFileId(existing.getFileId());
        upload.setFileMd5(existing.getFileMd5());
    }

    @Override
    public void saveNewFileInfo(FileInfo fileInfo) {
        if (StringUtils.isNotBlank(fileInfo.getFileId())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.403.file_modify_denied"));
        }
        fileInfo.setFileId(UuidOpt.getUuidAsString32());
        fileInfoDao.saveNewObject(fileInfo);
    }

    private void deleteFileStore(String fileMd5) {
        if (StringUtils.isBlank(fileMd5)) return;
        int fs = fileInfoDao.countFileByMd5(fileMd5);
        if (fs > 1) {
            fileStoreInfoDao.updateFileReferenceCount(fileMd5,
                    fs - 1);
        } else {
            fileStore.deleteFile(fileStoreInfoDao.getObjectById(fileMd5));
            fileStoreInfoDao.deleteObjectById(fileMd5);
        }
    }

    @Override
    public void deleteFile(String fileId) {
        FileInfo fileInfo = fileInfoDao.getObjectById(fileId);
        if (fileInfo == null) return;
        deleteFileStore(fileInfo.getFileMd5());
        deleteFileStore(fileInfo.getPreviewFileMd5());
        fileInfoDao.deleteObjectById(fileId);
    }

    @Override
    public void updateFileInfo(FileInfo fileInfo) {
        FileInfo oldFileInfo = fileInfoDao.getObjectById(fileInfo.getFileId());
        if (oldFileInfo == null) { //不应该运行到这儿
            throw new ObjectException(I18nSupport.getMessage("error.604.file_info_not_found"));
        }
        if (StringUtils.isNotBlank(oldFileInfo.getFileMd5()) &&
                !oldFileInfo.getFileMd5().equals(fileInfo.getFileMd5())) {
            deleteFileStore(oldFileInfo.getFileMd5());
        }
        if (StringUtils.isNotBlank(oldFileInfo.getPreviewFileMd5()) &&
                !oldFileInfo.getPreviewFileMd5().equals(fileInfo.getPreviewFileMd5())) {
            deleteFileStore(oldFileInfo.getPreviewFileMd5());
        }
        fileInfoDao.updateObject(fileInfo);
    }

    @Override
    public FileStoreInfo getFileStoreInfoById(String fileMd5) {
        return fileStoreInfoDao.getObjectById(fileMd5);
    }

    @Override
    public void saveFileStoreInfo(FileStoreInfo fileStoreInfo, boolean newReference) {
        fileStoreInfoDao.mergeFileStoreInfo(fileStoreInfo, newReference);
    }

    @Override
    public void increaseFileStoreReference(FileStoreInfo fileStoreInfo) {
        fileStoreInfoDao.incrementFileReferenceCount(fileStoreInfo.getFileMd5());
    }

    @Override
    public void increaseFileDownloadTimes(FileInfo fileInfo) {
        fileInfo.addDownloadTimes();
        fileInfoDao.updateObject(new String[]{"downloadTimes"}, fileInfo);
    }

    @Override
    public FileStoreInfo makePreviewFile(FileInfo fileInfo) throws IOException {
        if (!AbstractOfficeToPdf.canTransToPdf(fileInfo.getFileType())) {
            return null;
        }

        FileStoreInfo fileStoreInfo = fileStoreInfoDao.getObjectById(fileInfo.getFileMd5());
        File originalTempFile = fileStore.getFile(fileStoreInfo);
        String pdfTmpFile = SystemTempFileUtils.getTempDirectory() + fileInfo.getFileMd5() + "1.pdf";
        if (AbstractOfficeToPdf.office2Pdf(fileInfo.getFileType(), originalTempFile.getPath(), pdfTmpFile)) {
            FileStoreInfo pdfFileInfo = fileStore.saveFile(pdfTmpFile, false);
            fileInfo.setPreviewFileMd5(pdfFileInfo.getFileMd5());
            fileInfo.setPreviewType(AbstractOfficeToPdf.PDF);
            this.updateFileInfo(fileInfo);
            this.saveFileStoreInfo(pdfFileInfo, true);
            return pdfFileInfo;
        }
        return null;
    }
}
