package net.locode.platform.file.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.DatetimeOpt;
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
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.utils.FileLibraryPaths;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dao.TenantInfoDao;
import net.locode.platform.system.po.TenantInfo;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.po.UserUnit;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;

/**
 * 文件库与文件夹结构管理实现：库/文件夹 CRUD、权限校验、路径解析、按路径取文件、容量统计。
 * 删除文件夹/库时通过 {@link FileManager} 级联删除其下文件，依赖方向为单向：本类 → FileManager。
 */
@Service("fileLibraryManager")
@Transactional
public class FileLibraryManagerImpl implements FileLibraryManager {

    @Autowired
    private FileLibraryInfoDao fileLibraryInfoDao;

    @Autowired
    private FileFolderInfoDao fileFolderInfoDao;

    @Autowired
    private FileInfoDao fileInfoDao;

    @Autowired
    private FileDownloadAuthDao fileDownloadAuthDao;

    @Autowired
    private TenantInfoDao tenantInfoDao;

    @Autowired
    private ApplicationInfoDao applicationInfoDao;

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
    public FileLibraryInfo getFileLibraryInfoById(String libraryId) {
        return fileLibraryInfoDao.getObjectById(libraryId);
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
        if (libraryInfo == null) {
            return;
        }
        deleteFileFolder(libraryId);
        fileLibraryInfoDao.deleteObjectById(libraryId);
    }

    @Override
    public List<FileLibraryInfo> listAccessibleLibraries(String topUnit, UserInfo userInfo, String libraryType) {
        if (StringUtils.isBlank(topUnit) || userInfo == null) {
            return List.of();
        }
        Map<String, Object> filterMap = CollectionsOpt.createHashMap("topUnit", topUnit);
        if (StringUtils.isNotBlank(libraryType)) {
            filterMap.put("libraryType", libraryType);
        }
        List<FileLibraryInfo> libraries = fileLibraryInfoDao.listObjectsByProperties(filterMap);
        if (libraries == null || libraries.isEmpty()) {
            return List.of();
        }
        List<FileLibraryInfo> accessible = new ArrayList<>();
        for (FileLibraryInfo libraryInfo : libraries) {
            if (Boolean.TRUE.equals(libraryInfo.getIsDeleted())) {
                continue;
            }
            if (checkWebAccessLibraryPower(userInfo, libraryInfo)) {
                accessible.add(libraryInfo);
            }
        }
        return accessible;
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
    public boolean checkWebAccessLibraryPower(UserInfo userInfo, FileLibraryInfo libraryInfo) {
        if (libraryInfo == null || userInfo == null) {
            return false;
        }
        String topUnit = libraryInfo.getTopUnit();
        String userCode = userInfo.getUserCode();
        if (SecurityMetadata.isTenantAdmin(topUnit, userCode)) {
            return true;
        }
        if (StringUtils.isNotBlank(libraryInfo.getOwnUser()) &&
                Strings.CS.equals(libraryInfo.getOwnUser(), userCode)) {
            return true;
        }
        if ("U".equalsIgnoreCase(libraryInfo.getLibraryType())) {
            return isUserInUnit(topUnit, userCode, libraryInfo.getOwnUnit());
        }
        if (StringUtils.isNotBlank(SecurityMetadata.getUserGroupRoleCode(
                topUnit, userCode, libraryInfo.getLibraryId()))) {
            return true;
        }
        return isUserInUnit(topUnit, userCode, libraryInfo.getOwnUnit());
    }

    private boolean isUserInUnit(String topUnit, String userCode, String unitCode) {
        if (StringUtils.isBlank(topUnit) || StringUtils.isBlank(unitCode)) {
            return false;
        }
        List<UserUnit> userUnits = CodeRepositoryUtil.listUserUnits(topUnit, userCode);
        if (userUnits == null || userUnits.isEmpty()) {
            return false;
        }
        for (UserUnit userUnit : userUnits) {
            if (CodeRepositoryUtil.unitABelongToUnitB(topUnit, userUnit.getUnitCode(), unitCode)) {
                return true;
            }
        }
        return false;
    }

    @Override
    public boolean isStandaloneFileLibrary(FileLibraryInfo libraryInfo) {
        return libraryInfo != null && StringUtils.isNotBlank(libraryInfo.getLibraryId())
                && applicationInfoDao.getObjectById(libraryInfo.getLibraryId()) == null
                && tenantInfoDao.getObjectById(libraryInfo.getLibraryId()) == null;
    }

    @Override
    public boolean checkWebManageLibraryPower(UserInfo userInfo, FileLibraryInfo libraryInfo) {
        if (libraryInfo == null || userInfo == null || Boolean.TRUE.equals(libraryInfo.getIsDeleted())
                || StringUtils.isBlank(libraryInfo.getTopUnit())
                || !SecurityMetadata.isTenantUser(libraryInfo.getTopUnit(), userInfo.getUserCode())) {
            return false;
        }
        String topUnit = libraryInfo.getTopUnit();
        String userCode = userInfo.getUserCode();
        if (Strings.CS.equals(userCode, libraryInfo.getOwnUser())
                || SecurityMetadata.isTenantAdmin(topUnit, userCode)) {
            return true;
        }
        return Strings.CS.equalsAny(SecurityMetadata.getUserGroupRoleCode(
                topUnit, userCode, libraryInfo.getLibraryId()),
                ConstValueRepo.GROUP_ROLE_PROJECT_MANAGER, ConstValueRepo.GROUP_ROLE_PROJECT_DEVELOP);
    }

    /**
     * 文件夹有读写权限
     * @param userInfo 用户信息 可能为 null
     * @param folderInfo 文件目录id
     * @param powerType  R，读权限，W，写权限
     * @return 是否有权限
     */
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
        //       O ： owner 这个要求是文件夹的所有者 才可以访问
        //       P ： private 这个只能通过平台组件操作，不能直接通过文件服务器接口获得。项目
        FileLibraryInfo libraryInfo = fileLibraryInfoDao.getObjectById(folderInfo.getLibraryId());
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
            return StringUtils.isNotBlank(SecurityMetadata.getUserGroupRoleCode(
                    libraryInfo.getTopUnit(), userInfo.getUserCode(), libraryInfo.getLibraryId()));
        }
        return false;
    }

    /**
     * 现有的文件 只能是 读权限
     * @param userInfo 用户信息 可能为 null
     * @param fileInfo 文件目id
     * @return 是否需要写日志
     */
    @Override
    public boolean checkWebAccessFilePower(UserInfo userInfo, FileInfo fileInfo) {

        FileFolderInfo folderInfo = fileFolderInfoDao.getObjectById(fileInfo.getFolderId());
        if (folderInfo == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_data_folder_missing"));
        }
        //对文件的读取权限，取对应的文件夹的读权限
        String power = folderInfo.getReadPower();
        FileLibraryInfo libraryInfo = fileLibraryInfoDao.getObjectById(folderInfo.getLibraryId());
        if (libraryInfo != null && Boolean.TRUE.equals(libraryInfo.getIsDeleted())
                && isStandaloneFileLibrary(libraryInfo)) {
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_FORBIDDEN,
                    I18nSupport.getMessage("error.403.file_access_denied"));
        }
        if ("W".equals(power)) {
            // Older application files may omit libraryId; their applicationId is the library.
            String libraryId = StringUtils.defaultIfBlank(fileInfo.getLibraryId(), fileInfo.getApplicationId());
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
            if (StringUtils.isNotBlank(SecurityMetadata.getUserGroupRoleCode(
                    libraryInfo.getTopUnit(), userInfo.getUserCode(), libraryInfo.getLibraryId())))
                return true;
        }
        throw new ObjectException(UploadDownloadUtils.ERROR_FILE_FORBIDDEN, I18nSupport.getMessage("error.403.file_access_denied"));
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
    public JSONObject calcApplicationFileSize(String applicationId) {
        return fileInfoDao.calcFileSizeByApplicationId(applicationId);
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
