package net.locode.platform.file.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dao.ApplicationInfoDao;
import net.locode.platform.file.dao.FileDownloadAuthDao;
import net.locode.platform.file.dao.FileFolderInfoDao;
import net.locode.platform.file.dao.FileInfoDao;
import net.locode.platform.file.dao.FileLibraryInfoDao;
import net.locode.platform.file.po.FileDownloadAuth;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.utils.FileLibraryGroupRoles;
import net.locode.platform.file.utils.FileLibraryPaths;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.system.dao.TenantInfoDao;
import net.locode.platform.system.dao.UserUnitDao;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service("fileFolderManager")
@Transactional
public class FileFolderManagerImpl implements FileFolderManager {
    @Autowired
    private FileLibraryInfoDao fileLibraryInfoDao;

    @Autowired
    private FileFolderInfoDao fileFolderInfoDao;

    @Autowired
    private FileInfoDao fileInfoDao;

    @Autowired
    private FileDownloadAuthDao fileDownloadAuthDao;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

    @Autowired
    private TenantInfoDao tenantInfoDao;

    @Autowired
    private UserUnitDao userUnitDao;

    @Autowired
    private FileManager fileManager;

    @Override
    public FileFolderInfo getFileFolderInfoById(String folderId) {
        if (StringUtils.isBlank(folderId)) return null;
        return fileFolderInfoDao.getObjectById(folderId);
    }

    @Override
    public String getFileFolderPath(FileFolderInfo folderInfo) {
        if (folderInfo == null || StringUtils.isBlank(folderInfo.getLibraryId())) {
            throw FileLibraryPaths.invalidPath(null);
        }
        String libraryId = folderInfo.getLibraryId();
        java.util.Set<String> visited = new java.util.HashSet<>();
        List<String> names = new ArrayList<>();
        FileFolderInfo current = folderInfo;
        while (current != null) {
            if (!Strings.CS.equals(libraryId, current.getLibraryId())
                    || StringUtils.isBlank(current.getFolderId()) || !visited.add(current.getFolderId())) {
                throw FileLibraryPaths.invalidPath(folderInfo.getFolderId());
            }
            if (Strings.CS.equals(libraryId, current.getFolderId())) {
                if (!"/".equals(current.getParentFolder())) {
                    throw FileLibraryPaths.invalidPath(folderInfo.getFolderId());
                }
                java.util.Collections.reverse(names);
                return String.join("/", names);
            }
            FileLibraryPaths.validateSegment(current.getFolderName());
            names.add(current.getFolderName());
            current = fileFolderInfoDao.getObjectById(current.getParentFolder());
        }
        throw FileLibraryPaths.invalidPath(folderInfo.getFolderId());
    }

    @Override
    public List<FileFolderInfo> listSubFoldersByFolderId(String folderId) {
        return fileFolderInfoDao.listObjectsByProperties(CollectionsOpt.createHashMap("parentFolder", folderId));
    }

    @Override
    public void saveFileFolderInfo(FileFolderInfo fileFolderInfo) {
        FileLibraryPaths.validateSegment(fileFolderInfo.getFolderName());
        fileFolderInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        fileFolderInfo.setCreateTime(DatetimeOpt.currentUtilDate());
        if (fileFolderInfoDao.isExistFolder(fileFolderInfo.getParentFolder(), fileFolderInfo.getFolderName())) {
            throw new ObjectException(I18nSupport.getMessage("error.611.file_folder_exists"));
        }
        fileFolderInfoDao.saveNewObject(fileFolderInfo);
    }

    @Override
    public void updateFileFolderInfo(FileFolderInfo fileFolderInfo) {
        FileLibraryPaths.validateSegment(fileFolderInfo.getFolderName());
        fileFolderInfo.setLastUpdateTime(DatetimeOpt.currentUtilDate());
        fileFolderInfoDao.updateObject(fileFolderInfo);
    }

    @Override
    public void deleteFileFolder(String folderId) {
        if (StringUtils.isBlank(folderId)) {
            return;
        }
        FileFolderInfo folderInfo = fileFolderInfoDao.getObjectById(folderId);
        if (folderInfo == null) {
            return;
        }
        List<FileFolderInfo> subFolders = fileFolderInfoDao.listSubFolders(folderId);
        if (subFolders != null && !subFolders.isEmpty()) {
            for (FileFolderInfo subFolder : subFolders) {
                deleteFolderFiles(subFolder.getFolderId());
            }
            for (int i = subFolders.size() - 1; i >= 0; i--) {
                fileFolderInfoDao.deleteObjectById(subFolders.get(i).getFolderId());
            }
        }
        deleteFolderFiles(folderId);
        fileFolderInfoDao.deleteObjectById(folderId);
    }

    private void deleteFolderFiles(String folderId) {
        List<FileInfo> files = fileInfoDao.listObjectsByProperties(CollectionsOpt.createHashMap("folderId", folderId));
        if (files == null || files.isEmpty()) {
            return;
        }
        for (FileInfo fileInfo : files) {
            fileManager.deleteFile(fileInfo.getFileId());
        }
    }

    @Override
    public FileFolderInfo getExistFolderByPath(FileLibraryInfo libraryInfo, String folderPath) {
        if (libraryInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.604.file_library_not_found"));
        }

        FileFolderInfo folderInfo = fileFolderInfoDao.getObjectById(libraryInfo.getLibraryId());
        if (folderInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_library_root_missing"));
        }
        String normalizedPath = FileLibraryPaths.normalizeFolderPath(folderPath);
        if (normalizedPath.isEmpty()) return folderInfo;
        String[] folderPaths = normalizedPath.split("/");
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
    public FileFolderInfo getFileFolderByPath(FileLibraryInfo libraryInfo, String folderPath) {
        if (libraryInfo == null) {
            return null;
        }
        FileFolderInfo folder = fileFolderInfoDao.getObjectById(libraryInfo.getLibraryId());
        if (folder == null) {
            return null;
        }
        String normalizedPath = FileLibraryPaths.normalizeFolderPath(folderPath);
        if (normalizedPath.isEmpty()) return folder;
        for (String name : normalizedPath.split("/")) {
            folder = fileFolderInfoDao.getObjectByProperties(CollectionsOpt.createHashMap(
                    "libraryId", libraryInfo.getLibraryId(), "folderName", name, "parentFolder", folder.getFolderId()));
            if (folder == null) {
                return null;
            }
        }
        return folder;
    }

    @Override
    public List<FileInfo> listFilesByFolderId(String folderId) {
        return fileInfoDao.listObjectsByProperties(CollectionsOpt.createHashMap("folderId", folderId));
    }

    @Override
    public FileInfo getLastVersionFileByName(String folderId, String fileName) {
        FileFolderInfo folderInfo = fileFolderInfoDao.getObjectById(folderId);
        if (folderInfo == null) {
            return null;
        }
        return fileInfoDao.getLaseVersionFile(folderInfo.getLibraryId(), folderId, fileName);
    }

    @Override
    public boolean checkWebAccessFolderPower(UserInfo userInfo, FileFolderInfo folderInfo, String powerType) {
        if (folderInfo == null) {
            return false;
        }
        String power = "R".equals(powerType) ? folderInfo.getReadPower() : folderInfo.getWritePower();
        //power  A ： anonymous，  这个只限于 项目静态文件/资源文件的读取，一般位于 项目的 static目录下 ::  静态资源文档，图标、图片
        //       G ： global 这个只要用户登录就可以访问
        //       T ： tenant 这个要求是相同租户的用户才能访问 :: 默认值
        //       W ： workgroup 这个要求在同一个工作组下的用户才能访问，比如项目的开发人员 :: 研发文档
        //       U ： unit 对 libraryType = 'U' 考虑用户属于 library.ownUnit 这个机构才可以访问
        //       D ： direct unit 仅U库的有效机构直接任职，使用实时关系，不采用所有者/层级捷径
        //       O ： owner 这个要求是文件夹的所有者 才可以访问
        //       P ： private 这个只能通过平台组件操作，不能直接通过文件服务器接口获得。项目
        FileLibraryInfo libraryInfo = fileLibraryInfoDao.getObjectById(folderInfo.getLibraryId());
        if ("D".equals(power)) {
            return isDirectOrganizationMember(userInfo, libraryInfo);
        }
        if (libraryInfo != null && Boolean.TRUE.equals(libraryInfo.getIsDeleted())
                && isStandaloneFileLibrary(libraryInfo)) {
            return false;
        }
        if ("A".equals(power)) {
            return true;
        }
        if (userInfo == null) {
            return false;
        }
        if ("G".equals(power) /*|| Strings.CS.equals(userInfo.getUserCode(), folderInfo.getCreator())*/) {
            return true;
        }
        if (libraryInfo == null) {
            return false;
        }
        if (Strings.CS.equalsAny(power, "W", "T") && isPersonalLibraryOwner(userInfo, libraryInfo)) {
            return true;
        }
        if ("W".equals(power) && (Boolean.TRUE.equals(libraryInfo.getIsDeleted())
                || !SecurityMetadata.isTenantUser(libraryInfo.getTopUnit(), userInfo.getUserCode()))) {
            return false;
        }
        // O : owner
        if (Strings.CS.equals(userInfo.getUserCode(), libraryInfo.getOwnUser())) {
            return true;
        }

        if ("T".equals(power) || "U".equals(power)) {
            List<UserUnit> uus = CodeRepositoryUtil.listUserUnits(libraryInfo.getTopUnit(), userInfo.getUserCode());
            if (uus == null || uus.isEmpty()) return false;
            if ("T".equals(power)) return true;
            for (UserUnit uu : uus) {
                if (CodeRepositoryUtil.unitABelongToUnitB(libraryInfo.getTopUnit(), uu.getUnitCode(), libraryInfo.getOwnUnit())) {
                    return true;
                }
            }
            return false;
        }

        if ("W".equals(power)) {
            return hasLibraryGroupAccess(libraryInfo, userInfo.getUserCode());
        }
        return false;
    }

    @Override
    public boolean checkWebAccessFilePower(UserInfo userInfo, FileInfo fileInfo) {

        FileFolderInfo folderInfo = fileFolderInfoDao.getObjectById(fileInfo.getFolderId());
        if (folderInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_data_folder_missing"));
        }
        //对文件的读取权限，取对应的文件夹的读权限
        String power = folderInfo.getReadPower();
        FileLibraryInfo libraryInfo = fileLibraryInfoDao.getObjectById(folderInfo.getLibraryId());
        if ("D".equals(power)) {
            if (libraryInfo == null || !Strings.CS.equals(fileInfo.getLibraryId(), libraryInfo.getLibraryId())
                    || !Strings.CS.equals(fileInfo.getTopUnit(), libraryInfo.getTopUnit())
                    || !isDirectOrganizationMember(userInfo, libraryInfo)) {
                throw new ObjectException(UploadDownloadUtils.ERROR_FILE_FORBIDDEN,
                        I18nSupport.getMessage("error.403.file_access_denied"));
            }
            return true;
        }
        if (libraryInfo != null && Boolean.TRUE.equals(libraryInfo.getIsDeleted())
                && isStandaloneFileLibrary(libraryInfo)) {
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_FORBIDDEN,
                    I18nSupport.getMessage("error.403.file_access_denied"));
        }
        if (Strings.CS.equalsAny(power, "W", "T") && isPersonalLibraryOwner(userInfo, libraryInfo)) {
            if (!Strings.CS.equals(fileInfo.getLibraryId(), libraryInfo.getLibraryId())
                    || !Strings.CS.equals(fileInfo.getTopUnit(), libraryInfo.getTopUnit())) {
                throw new ObjectException(UploadDownloadUtils.ERROR_FILE_FORBIDDEN,
                        I18nSupport.getMessage("error.403.file_access_denied"));
            }
            return true;
        }
        if ("W".equals(power)) {
            String libraryId = fileInfo.getLibraryId();
            if (libraryInfo == null || Boolean.TRUE.equals(libraryInfo.getIsDeleted())
                    || StringUtils.isBlank(libraryId) || StringUtils.isBlank(fileInfo.getTopUnit())
                    || !Strings.CS.equals(libraryId, libraryInfo.getLibraryId())
                    || !Strings.CS.equals(fileInfo.getTopUnit(), libraryInfo.getTopUnit())) {
                throw new ObjectException(UploadDownloadUtils.ERROR_FILE_FORBIDDEN,
                        I18nSupport.getMessage("error.403.file_access_denied"));
            }
            if (userInfo == null || !SecurityMetadata.isTenantUser(libraryInfo.getTopUnit(), userInfo.getUserCode())) {
                throw new ObjectException(UploadDownloadUtils.ERROR_FILE_FORBIDDEN,
                        I18nSupport.getMessage("error.403.file_access_denied"));
            }
        }
        if ("A".equals(power)) {
            return false; // 不需要写日志
        }
        if (userInfo == null) {
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_FORBIDDEN, I18nSupport.getMessage("error.403.file_access_denied"));
        }
        if ("G".equals(power) || Strings.CS.equals(userInfo.getUserCode(), fileInfo.getFileOwner())) {
            return true;
        }

        FileDownloadAuth auth = fileDownloadAuthDao.getObjectById(CollectionsOpt.createHashMap(
                "fileId", fileInfo.getFileId(), "userCode", userInfo.getUserCode()));
        if (auth != null && DatetimeOpt.currentUtilDate().before(DatetimeOpt.addDays(auth.getAuthTime(), 30))) {
            // 存在下载权限； 并且在30天内
            return false; // 不需要写日志
        }

        if (libraryInfo == null) {
            libraryInfo = fileLibraryInfoDao.getObjectById(folderInfo.getLibraryId());
        }
        if (libraryInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_data_library_missing"));
        }
        // O : owner
        if (Strings.CS.equals(userInfo.getUserCode(), libraryInfo.getOwnUser())) {
            return true;
        }

        if ("T".equals(power) || "U".equals(power)) {
            List<UserUnit> uus = CodeRepositoryUtil.listUserUnits(libraryInfo.getTopUnit(), userInfo.getUserCode());
            if (uus == null || uus.isEmpty()) {
                throw new ObjectException(UploadDownloadUtils.ERROR_FILE_FORBIDDEN, I18nSupport.getMessage("error.403.file_access_denied"));
            }
            if ("T".equals(power)) return true;
            for (UserUnit uu : uus) {
                if (CodeRepositoryUtil.unitABelongToUnitB(libraryInfo.getTopUnit(), uu.getUnitCode(), libraryInfo.getOwnUnit())) {
                    return true;
                }
                if (CodeRepositoryUtil.unitABelongToUnitB(libraryInfo.getTopUnit(), uu.getUnitCode(), fileInfo.getFileUnit())) {
                    return true;
                }
            }
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_FORBIDDEN, I18nSupport.getMessage("error.403.file_access_denied"));
        }

        if ("W".equals(power)) {
            if (hasLibraryGroupAccess(libraryInfo, userInfo.getUserCode()))
                return true;
        }
        throw new ObjectException(UploadDownloadUtils.ERROR_FILE_FORBIDDEN, I18nSupport.getMessage("error.403.file_access_denied"));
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

    private boolean isDirectOrganizationMember(UserInfo userInfo, FileLibraryInfo libraryInfo) {
        return userInfo != null && libraryInfo != null && "U".equals(libraryInfo.getLibraryType())
                && !Boolean.TRUE.equals(libraryInfo.getIsDeleted())
                && StringUtils.isNotBlank(libraryInfo.getTopUnit())
                && StringUtils.isNotBlank(libraryInfo.getOwnUnit())
                && userUnitDao.hasDirectMembership(libraryInfo.getTopUnit(), userInfo.getUserCode(),
                        libraryInfo.getOwnUnit());
    }

    private boolean isStandaloneFileLibrary(FileLibraryInfo libraryInfo) {
        return libraryInfo != null && StringUtils.isNotBlank(libraryInfo.getLibraryId())
                && applicationInfoDao.getObjectById(libraryInfo.getLibraryId()) == null
                && tenantInfoDao.getObjectById(libraryInfo.getLibraryId()) == null;
    }

    private boolean hasLibraryGroupAccess(FileLibraryInfo libraryInfo, String userCode) {
        String role = SecurityMetadata.getUserGroupRoleCode(
                libraryInfo.getTopUnit(), userCode, libraryInfo.getLibraryId());
        return FileLibraryGroupRoles.allowsAccess(libraryInfo, role);
    }

    private boolean isPersonalLibraryOwner(UserInfo user, FileLibraryInfo library) {
        return user != null && library != null && "P".equals(library.getLibraryType())
                && !Boolean.TRUE.equals(library.getIsDeleted())
                && Strings.CS.equals(user.getUserCode(), library.getLibraryId())
                && Strings.CS.equals(user.getUserCode(), library.getOwnUser());
    }
}
