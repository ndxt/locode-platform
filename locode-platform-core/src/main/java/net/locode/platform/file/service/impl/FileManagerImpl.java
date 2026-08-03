package net.locode.platform.file.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileIOOpt;
import com.centit.support.file.FileMD5Maker;
import com.centit.support.file.FileType;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.file.dao.*;
import net.locode.platform.file.po.*;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.utils.AbstractOfficeToPdf;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.system.dao.TenantInfoDao;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;

@Service("fileManager")
@Transactional
public class FileManagerImpl implements FileManager {
    @Autowired
    private FileLibraryInfoDao fileLibraryInfoDao;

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

    @Autowired
    private TenantInfoDao tenantInfoDao;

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
        String filePath = net.locode.platform.file.utils.SystemTempFileUtils.getTempFilePath(fileInfo.getFileId());
        FileIOOpt.writeInputStreamToFile(is, filePath);
        String fileMd5 = FileMD5Maker.makeFileMD5(new File(filePath));
        fileInfo.setFileMd5(fileMd5);
        FileStoreInfo fileStoreInfo = fileStore.saveFile(fileMd5, filePath, false);
        fileStoreInfoDao.mergeFileStoreInfo(fileStoreInfo);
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
        net.locode.platform.file.po.FileDownloadAuth auth = new net.locode.platform.file.po.FileDownloadAuth();
        auth.setFileId(fileId);
        auth.setUserCode(userCode);
        auth.setAuthTime(DatetimeOpt.currentUtilDate());
        auth.setAuthor(author);
        auth.setAuthDesc(autoDesc);
        fileDownloadAuthDao.mergeObject(auth);
    }

    public FileInfo getFileInfoById(String fileId){
        return fileInfoDao.getObjectById(fileId);
    }

    @Override
    public List<FileInfo> listFilesByFolderId(String folderId) {
        return fileInfoDao.listObjectsByProperties(CollectionsOpt.createHashMap("folderId", folderId));
    }

    @Override
    public void saveFileInfo(FileInfo fileInfo) {
        if(StringUtils.isBlank(fileInfo.getFileId())){
            //检测重复文件
            FileInfo dbFileInfo = fileInfoDao.fetchFileInfoByContent(fileInfo);
            if(dbFileInfo!=null){
                fileInfo.setFileId(dbFileInfo.getFileId());
                updateFileInfo(fileInfo);
                return;
            }
            fileInfo.setFileId(UuidOpt.getUuidAsString32());
            fileInfoDao.saveNewObject(fileInfo);
            return;
        }
        updateFileInfo(fileInfo);
    }

    private void deleteFileStore(String fileMd5) {
        if(StringUtils.isBlank(fileMd5)) return;
        int fs = fileInfoDao.countFileByMd5(fileMd5);
        if(fs>1){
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
        if(fileInfo==null) return;
        deleteFileStore(fileInfo.getFileMd5());
        deleteFileStore(fileInfo.getPreviewFileMd5());
        fileInfoDao.deleteObjectById(fileId);
    }

    @Override
    public void updateFileInfo(FileInfo fileInfo) {
        FileInfo oldFileInfo = fileInfoDao.getObjectById(fileInfo.getFileId());
        if(oldFileInfo==null){ //不应该运行到这儿
            throw new ObjectException(I18nSupport.getMessage("error.604.file_info_not_found"));
        }
        if(StringUtils.isNotBlank(oldFileInfo.getFileMd5()) &&
                !oldFileInfo.getFileMd5().equals(fileInfo.getFileMd5())) {
            deleteFileStore(oldFileInfo.getFileMd5());
        }
        if(StringUtils.isNotBlank(oldFileInfo.getPreviewFileMd5()) &&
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
    public void saveFileStoreInfo(FileStoreInfo fileStoreInfo) {
        fileStoreInfoDao.mergeFileStoreInfo(fileStoreInfo);
    }

    @Override
    public void increaseFileStoreReference(FileStoreInfo fileStoreInfo) {
        fileStoreInfoDao.updateFileReferenceCount(fileStoreInfo.getFileMd5(),
                fileStoreInfo.getFileReferenceCount() + 1);
    }

    @Override
    public FileFolderInfo getFileFolderInfoById(String folderId) {
        if(StringUtils.isBlank(folderId)) return null;
        return fileFolderInfoDao.getObjectById(folderId);
    }

    @Override
    public List<FileFolderInfo> listSubFoldersByFolderId(String folderId) {
        return fileFolderInfoDao.listObjectsByProperties(CollectionsOpt.createHashMap("parentFolder", folderId));
    }

    @Override
    public void saveFileFolderInfo(FileFolderInfo fileFolderInfo) {
        fileFolderInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        fileFolderInfo.setCreateTime(DatetimeOpt.currentUtilDate());
        if(fileFolderInfoDao.isExistFolder(fileFolderInfo.getParentFolder(), fileFolderInfo.getFolderName())){
            throw new ObjectException(I18nSupport.getMessage("error.611.file_folder_exists"));
        }
        fileFolderInfoDao.saveNewObject(fileFolderInfo);
    }

    @Override
    public void updateFileFolderInfo(FileFolderInfo fileFolderInfo) {
        fileFolderInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        fileFolderInfoDao.updateObject(fileFolderInfo);
    }

    @Override
    public FileLibraryInfo getFileLibraryInfoById(String libraryId) {
        return fileLibraryInfoDao.getObjectById(libraryId);
    }

    @Override
    public void createFileLibraryInfo(FileLibraryInfo fileLibraryInfo) {
        Date currentTime = DatetimeOpt.currentUtilDate();
        fileLibraryInfo.setLastUpdateTime(currentTime);
        fileLibraryInfo.setCreateTime(currentTime);
        fileLibraryInfoDao.saveNewObject(fileLibraryInfo);
        FileFolderInfo rootFolder = new FileFolderInfo();
        rootFolder.setFolderId(fileLibraryInfo.getLibraryId());
        rootFolder.setLibraryId(fileLibraryInfo.getLibraryId());
        rootFolder.setFolderName("root");
        rootFolder.setParentFolder("/");
        rootFolder.setReadPower("W");// 默认只有项目组成员可以写
        rootFolder.setWritePower("W"); // 默认只有项目组成员可以写
        rootFolder.setCreator(fileLibraryInfo.getCreator());
        rootFolder.setLastUpdator(fileLibraryInfo.getCreator());
        rootFolder.setLastUpdateTime(currentTime);
        rootFolder.setCreateTime(currentTime);
        fileFolderInfoDao.saveNewObject(rootFolder);
    }

    @Override
    public void updateFileLibraryInfo(FileLibraryInfo fileLibraryInfo) {
        fileLibraryInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        fileLibraryInfoDao.updateObject(fileLibraryInfo);
    }

    @Override
    public void deleteFileLibrary(String libraryId) {
        FileLibraryInfo libraryInfo = fileLibraryInfoDao.getObjectById(libraryId);
        if(libraryInfo == null){
            return;
        }
        deleteFileFolder(libraryId);
        fileLibraryInfoDao.deleteObjectById(libraryId);
    }

    @Override
    public void deleteFileFolder(String folderId) {
        if(StringUtils.isBlank(folderId)) {
            return;
        }
        FileFolderInfo folderInfo = fileFolderInfoDao.getObjectById(folderId);
        if(folderInfo == null) {
            return;
        }
        List<FileFolderInfo> subFolders = fileFolderInfoDao.listSubFolders(folderId);
        if(subFolders != null && !subFolders.isEmpty()){
            for(FileFolderInfo subFolder : subFolders) {
                deleteFolderFiles(subFolder.getFolderId());
            }
            for(int i = subFolders.size() - 1; i >= 0; i--) {
                fileFolderInfoDao.deleteObjectById(subFolders.get(i).getFolderId());
            }
        }
        deleteFolderFiles(folderId);
        fileFolderInfoDao.deleteObjectById(folderId);
    }

    private void deleteFolderFiles(String folderId) {
        List<FileInfo> files = fileInfoDao.listObjectsByProperties(CollectionsOpt.createHashMap("folderId", folderId));
        if(files == null || files.isEmpty()){
            return;
        }
        for(FileInfo fileInfo : files){
            deleteFile(fileInfo.getFileId());
        }
    }

    @Override
    public List<FileLibraryInfo> listAccessibleLibraries(String topUnit, UserInfo userInfo, String libraryType) {
        if(StringUtils.isBlank(topUnit) || userInfo == null){
            return List.of();
        }
        Map<String, Object> filterMap = CollectionsOpt.createHashMap("topUnit", topUnit);
        if(StringUtils.isNotBlank(libraryType)){
            filterMap.put("libraryType", libraryType);
        }
        List<FileLibraryInfo> libraries = fileLibraryInfoDao.listObjectsByProperties(filterMap);
        if(libraries == null || libraries.isEmpty()){
            return List.of();
        }
        List<FileLibraryInfo> accessible = new ArrayList<>();
        for(FileLibraryInfo libraryInfo : libraries){
            if(Boolean.TRUE.equals(libraryInfo.getIsDeleted())){
                continue;
            }
            if(checkWebAccessLibraryPower(userInfo, libraryInfo)){
                accessible.add(libraryInfo);
            }
        }
        return accessible;
    }

    @Override
    public boolean checkWebAccessLibraryPower(UserInfo userInfo, FileLibraryInfo libraryInfo) {
        if(libraryInfo == null || userInfo == null){
            return false;
        }
        String topUnit = libraryInfo.getTopUnit();
        String userCode = userInfo.getUserCode();
        if(SecurityMetadata.isTenantAdmin(topUnit, userCode)){
            return true;
        }
        if(StringUtils.isNotBlank(libraryInfo.getOwnUser()) &&
                Strings.CS.equals(libraryInfo.getOwnUser(), userCode)){
            return true;
        }
        if("U".equalsIgnoreCase(libraryInfo.getLibraryType())){
            return isUserInUnit(topUnit, userCode, libraryInfo.getOwnUnit());
        }
        if(StringUtils.isNotBlank(SecurityMetadata.getUserGroupRoleCode(
                topUnit, userCode, libraryInfo.getLibraryId()))){
            return true;
        }
        return isUserInUnit(topUnit, userCode, libraryInfo.getOwnUnit());
    }

    private boolean isUserInUnit(String topUnit, String userCode, String unitCode) {
        if(StringUtils.isBlank(topUnit) || StringUtils.isBlank(unitCode)){
            return false;
        }
        List<UserUnit> userUnits = CodeRepositoryUtil.listUserUnits(topUnit, userCode);
        if(userUnits == null || userUnits.isEmpty()){
            return false;
        }
        for(UserUnit userUnit : userUnits){
            if(CodeRepositoryUtil.unitABelongToUnitB(topUnit, userUnit.getUnitCode(), unitCode)){
                return true;
            }
        }
        return false;
    }

    /**
     * 文件夹有读写权限
     * @param userInfo 用户信息 可能为 null
     * @param folderInfo 文件目录id
     * @param powerType  R，读权限，W，写权限
     * @return 是否有权限
     */
    @Override
    public boolean checkWebAccessFolderPower(UserInfo userInfo, FileFolderInfo folderInfo, String powerType){
        if(folderInfo == null){
            return false;
        }
        String power = "R".equals(powerType) ? folderInfo.getReadPower() : folderInfo.getWritePower();
        //power  A ： anonymous， 这个只限于 项目静态文件/资源文件的读取，一般位于 项目的 static目录下 ::  静态资源文档，图标、图片
        //       G ： global 这个只要用户登录就可以访问
        //       T ： tenant 这个要求是相同租户的用户才能访问 :: 默认值
        //       W ： workgroup 这个要求在同一个工作组下的用户才能访问，比如项目的开发人员 :: 研发文档
        //       U ： unit 对 libraryType = 'U' 考虑用户属于 library.ownUnit 这个机构才可以访问
        //       O ： owner 这个要求是文件夹的所有者 才可以访问
        //       P ： private 这个只能通过平台组件操作，不能直接通过文件服务器接口获得。项目
        if ("A".equals(power)){
            return true;
        }
        if (userInfo == null){
            return false;
        }
        if ("G".equals(power) /*|| Strings.CS.equals(userInfo.getUserCode(), folderInfo.getCreator())*/){
            return true;
        }
        FileLibraryInfo libraryInfo = fileLibraryInfoDao.getObjectById(folderInfo.getLibraryId());
        if(libraryInfo == null){
            return false;
        }
        // O : owner
        if (Strings.CS.equals(userInfo.getUserCode(), libraryInfo.getOwnUser())){
            return true;
        }

        if("T".equals(power) || "U".equals(power)){
            List<UserUnit> uus = CodeRepositoryUtil.listUserUnits(libraryInfo.getTopUnit(), userInfo.getUserCode());
            if( uus==null || uus.isEmpty()) return false;
            if ("T".equals(power)) return true;
            for(UserUnit uu : uus){
                if(CodeRepositoryUtil.unitABelongToUnitB(libraryInfo.getTopUnit(), uu.getUnitCode(), libraryInfo.getOwnUnit()) ){
                    return true;
                }
            }
            return false;
        }

        if("W".equals(power)){
            return StringUtils.isNotBlank(SecurityMetadata.getUserGroupRoleCode(
                    libraryInfo.getTopUnit(), userInfo.getUserCode(), libraryInfo.getLibraryId()));
        }
        return false;
    }

    @Override
    public FileFolderInfo getExistFolderByPath(FileLibraryInfo libraryInfo, String folderPath) {
        if(libraryInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.file_library_not_found"));
        }

        FileFolderInfo folderInfo = fileFolderInfoDao.getObjectById(libraryInfo.getLibraryId());
        if(folderInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_library_root_missing"));
        }
        String [] folderPaths = folderPath.split("/");
        String parentFolder = libraryInfo.getLibraryId();
        for (String path : folderPaths) { // 找到最后一个目录
            FileFolderInfo tempInfo = fileFolderInfoDao.getObjectByProperties(
                    CollectionsOpt.createHashMap("libraryId", libraryInfo.getLibraryId(),
                            "folderName", path, "parentFolder", parentFolder));
            if (tempInfo == null) {
                break;
            }
            folderInfo = tempInfo;
            parentFolder = folderInfo.getFolderId();
        }
        return folderInfo;
    }

    @Override
    public FileInfo getLastVersionFileByPath(String libraryId, List<String> folderPath, String fileName) {
        String parentFolder = libraryId;
        FileFolderInfo folderInfo = fileFolderInfoDao.getObjectById(libraryId);
        if(folderInfo == null){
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
    public FileInfo getLastVersionFileByName(String folderId, String fileName) {
        FileFolderInfo folderInfo = fileFolderInfoDao.getObjectById(folderId);
        if(folderInfo == null){
            return null;
        }
        return fileInfoDao.getLaseVersionFile(folderInfo.getLibraryId(), folderId, fileName);
    }

    @Override
    public FileFolderInfo getFolderByPathNoExistCreate(FileLibraryInfo libraryInfo, String folderPath) {
        if(libraryInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.file_library_not_found"));
        }

        FileFolderInfo folderInfo = fileFolderInfoDao.getObjectById(libraryInfo.getLibraryId());
        if(folderInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_library_root_missing"));
        }
        String [] folderPaths = folderPath.split("/");
        int n = folderPaths.length;
        String parentFolder = libraryInfo.getLibraryId();
        int i=0;
        while(i<n){// 找到最后一个目录
            FileFolderInfo tempInfo = fileFolderInfoDao.getObjectByProperties(
                    CollectionsOpt.createHashMap("libraryId", libraryInfo.getLibraryId(),
                            "folderName", folderPaths[i], "parentFolder", parentFolder ));
            if(tempInfo == null){
                break;
            }
            i++;
            folderInfo = tempInfo;
            parentFolder = folderInfo.getFolderId();
        }
        while(i<n){//
            folderInfo.setParentFolder(parentFolder);
            folderInfo.setFolderId(UuidOpt.getUuidAsString32());
            folderInfo.setFolderName(folderPaths[i]);
            folderInfo.setCreateTime(DatetimeOpt.currentUtilDate());
            fileFolderInfoDao.saveNewObject(folderInfo);
            i++;
            parentFolder = folderInfo.getFolderId();
        }
        return folderInfo;
    }

    /**
     * 现有的文件 只能是 读权限
     * @param userInfo 用户信息 可能为 null
     * @param fileInfo 文件目id
     * @return 是否需要写日志
     */
    @Override
    public boolean checkWebAccessFilePower(UserInfo userInfo, FileInfo fileInfo ){

        FileFolderInfo folderInfo = fileFolderInfoDao.getObjectById(fileInfo.getFolderId());
        if(folderInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_data_folder_missing"));
        }
        //对文件的读取权限，取对应的文件夹的读权限
        String power = folderInfo.getReadPower();
        if ("A".equals(power)){
            return false; // 不需要写日志
        }
        if (userInfo == null){
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_FORBIDDEN, I18nSupport.getMessage("error.403.file_access_denied"));
        }
        if ("G".equals(power) || Strings.CS.equals(userInfo.getUserCode(), fileInfo.getFileOwner())){
            return true;
        }

        FileDownloadAuth auth = fileDownloadAuthDao.getObjectById(CollectionsOpt.createHashMap(
                "fileId", fileInfo.getFileId(),"userCode", userInfo.getUserCode()));
        if(auth != null && DatetimeOpt.currentUtilDate().before(DatetimeOpt.addDays(auth.getAuthTime(), 30))){
            // 存在下载权限； 并且在30天内
            return false; // 不需要写日志
        }

        FileLibraryInfo libraryInfo = fileLibraryInfoDao.getObjectById(folderInfo.getLibraryId());
        if(libraryInfo == null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_data_library_missing"));
        }
        // O : owner
        if (Strings.CS.equals(userInfo.getUserCode(), libraryInfo.getOwnUser())){
            return true;
        }

        if("T".equals(power) || "U".equals(power)){
            List<UserUnit> uus = CodeRepositoryUtil.listUserUnits(libraryInfo.getTopUnit(), userInfo.getUserCode());
            if( uus==null || uus.isEmpty()) {
                throw new ObjectException(UploadDownloadUtils.ERROR_FILE_FORBIDDEN, I18nSupport.getMessage("error.403.file_access_denied"));
            }
            if ("T".equals(power)) return true;
            for(UserUnit uu : uus){
                if(CodeRepositoryUtil.unitABelongToUnitB(libraryInfo.getTopUnit(), uu.getUnitCode(), libraryInfo.getOwnUnit()) ){
                    return true;
                }
                if(CodeRepositoryUtil.unitABelongToUnitB(libraryInfo.getTopUnit(), uu.getUnitCode(), fileInfo.getFileUnit())){
                    return true;
                }
            }
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_FORBIDDEN, I18nSupport.getMessage("error.403.file_access_denied"));
        }

        if("W".equals(power)){
            if(StringUtils.isNotBlank(SecurityMetadata.getUserGroupRoleCode(
                    libraryInfo.getTopUnit(), userInfo.getUserCode(), fileInfo.getApplicationId())))
                return true;
        }
        throw new ObjectException(UploadDownloadUtils.ERROR_FILE_FORBIDDEN, I18nSupport.getMessage("error.403.file_access_denied"));
    }

    @Override
    public  void writeDownloadFileLog(FileInfo fileInfo, UserInfo userInfo, HttpServletRequest request) {
        fileInfo.addDownloadTimes();
        fileInfoDao.updateObject(new String[]{"downloadTimes"} , fileInfo);
        //这个不可能为null
        FileLibraryInfo libraryInfo = fileLibraryInfoDao.getObjectById(fileInfo.getLibraryId());
        OperationLogCenter.log(OperationLog.create()
                .module("file")
                .user(userInfo.getUserCode())
                .application(fileInfo.getLibraryId())
                .unit(fileInfo.getFileUnit())
                .topUnit(libraryInfo==null?"any":libraryInfo.getTopUnit())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .method("download").tag(fileInfo.getFileId())
                .content("下载文件：" + fileInfo.getFileName()).newObject(fileInfo));

    }

    @Override
    public FileStoreInfo makePreviewFile(FileInfo fileInfo) throws IOException {
        if(!AbstractOfficeToPdf.canTransToPdf(fileInfo.getFileType())){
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
            this.saveFileStoreInfo(pdfFileInfo);
            return pdfFileInfo;
        }
        return null;
    }

    @Override
    public JSONObject calcLibraryFileSize(String libraryId) {
        return fileInfoDao.calcFileSizeByLibraryId(libraryId);
    }

    @Override
    public JSONObject calcFolderFileSize(String folderId) {
        // 逐层迭代收集当前文件夹及所有子孙文件夹的ID（参照 ModuleManagerImpl.listSubModules）
        // 每层用一次 IN 查询批量获取下一层，兼容不同数据库且避免逐个文件夹查询
        List<String> allFolderIds = new ArrayList<>();
        allFolderIds.add(folderId);
        List<String> currentLevelIds = new ArrayList<>();
        currentLevelIds.add(folderId);
        while (!currentLevelIds.isEmpty()) {
            List<FileFolderInfo> children = fileFolderInfoDao.listSubFoldersByParentIds(currentLevelIds);
            if (children == null || children.isEmpty()) {
                break;
            }
            currentLevelIds = new ArrayList<>();
            for (FileFolderInfo child : children) {
                allFolderIds.add(child.getFolderId());
                currentLevelIds.add(child.getFolderId());
            }
        }
        return fileInfoDao.calcFileSizeByFolderIds(allFolderIds);
    }

    @Override
    public boolean checkTenantFileSpace(String topUnit) {
        TenantInfo tenantInfo = tenantInfoDao.getObjectById(topUnit);
        // 租户不存在或未设置空间限额，视为不限
        if (tenantInfo == null) {
            return true;
        }
        Long fileSpaceLimit = tenantInfo.getFileSpaceLimit();
        if (fileSpaceLimit == null || fileSpaceLimit <= 0) {
            return true;
        }
        Long fileSpaceSize = tenantInfo.getFileSpaceSize();
        // 统计时间不是当天，重新统计并更新
        if (!DatetimeOpt.equalOnDay(tenantInfo.getFileSpaceStatTime(), DatetimeOpt.currentUtilDate())) {
            fileSpaceSize = fileInfoDao.calcTenantFileSpace(topUnit);
            tenantInfoDao.updateTenantFileSpace(topUnit, fileSpaceSize);
        }
        if (fileSpaceSize == null) {
            return true;
        }
        return fileSpaceSize < fileSpaceLimit;
    }
}
