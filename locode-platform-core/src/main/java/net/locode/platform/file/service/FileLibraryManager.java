package net.locode.platform.file.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.system.po.UserInfo;

import java.util.List;

/**
 * 文件库（FileLibraryInfo）与文件夹（FileFolderInfo）结构管理：库/文件夹的 CRUD、
 * 权限校验、路径解析、按路径取文件以及容量统计。
 * 文件内容（FileInfo/FileStoreInfo）相关的读写请使用 {@link FileManager}。
 */
public interface FileLibraryManager {

    // ==================== 文件夹 ====================

    /**
     * 根据文件夹ID获取文件夹信息
     * @param folderId 文件夹ID
     * @return FileFolderInfo 文件夹信息对象
     */
    FileFolderInfo getFileFolderInfoById(String folderId);

    /** Library-relative directory path; the virtual root has the empty path. */
    String getFileFolderPath(FileFolderInfo folderInfo);

    /**
     * 根据父文件夹ID列出所有子文件夹
     * @param folderId 父文件夹ID
     * @return List<FileFolderInfo> 子文件夹信息列表
     */
    List<FileFolderInfo> listSubFoldersByFolderId(String folderId);

    /**
     * 保存文件夹信息
     * @param fileFolderInfo 文件夹信息对象
     */
    void saveFileFolderInfo(FileFolderInfo fileFolderInfo);

    /**
     * 修改文件夹信息
     * @param fileFolderInfo 文件夹信息对象
     */
    void updateFileFolderInfo(FileFolderInfo fileFolderInfo);

    /**
     * 删除文件夹(包含子目录和文件)
     * @param folderId 文件夹ID
     */
    void deleteFileFolder(String folderId);

    /**
     * 根据路径获取已存在的文件夹
     * @param libraryInfo 文件库信息
     * @param folderPath 文件夹路径
     * @return FileFolderInfo 文件夹信息对象
     */
    FileFolderInfo getExistFolderByPath(FileLibraryInfo libraryInfo, String folderPath);

    // ==================== 文件库 ====================

    /**
     * 根据库ID获取文件库信息
     * @param libraryId 文件库ID
     * @return FileLibraryInfo 文件库信息对象
     */
    FileLibraryInfo getFileLibraryInfoById(String libraryId);

    /**
     * 创建文件库信息
     * @param fileLibraryInfo 文件库信息对象
     */
    void createFileLibraryInfo(FileLibraryInfo fileLibraryInfo);

    /**
     * 更新文件库信息
     * @param fileLibraryInfo 文件库信息对象
     */
    void updateFileLibraryInfo(FileLibraryInfo fileLibraryInfo);

    /**
     * 删除文件库
     * @param libraryId 文件库ID
     */
    void deleteFileLibrary(String libraryId);

    /**
     * 查询用户可访问的文件库
     * @param topUnit 租户ID
     * @param userInfo 用户信息
     * @param libraryType 库类型，可为空
     * @return 文件库列表
     */
    List<FileLibraryInfo> listAccessibleLibraries(String topUnit, UserInfo userInfo, String libraryType);

    // ==================== 文件查询 ====================

    /**
     * 根据文件夹ID列出其中的所有文件
     * @param folderId 文件夹ID
     * @return List<FileInfo> 文件信息列表
     */
    List<FileInfo> listFilesByFolderId(String folderId);

    /**
     * 根据路径获取文件；如果有多个同名的文件，返回最新的文件
     * @param folderId 文件夹Id
     * @param fileName 文件名
     * @return 返回最新的文件
     */
    FileInfo getLastVersionFileByName(String folderId, String fileName);

    // ==================== 权限 ====================

    /**
     * 检查用户是否可访问文件库
     * @param userInfo 用户信息
     * @param libraryInfo 文件库信息
     * @return boolean 是否可访问
     */
    boolean checkWebAccessLibraryPower(UserInfo userInfo, FileLibraryInfo libraryInfo);

    /** File libraries with their own group must not alias an application or tenant group. */
    boolean isStandaloneFileLibrary(FileLibraryInfo libraryInfo);

    /** Directory and library-group administration is separate from content read/write access. */
    boolean checkWebManageLibraryPower(UserInfo userInfo, FileLibraryInfo libraryInfo);

    /** Resolve an existing path exactly without creating folders or returning a parent. */
    FileFolderInfo getFileFolderByPath(FileLibraryInfo libraryInfo, String folderPath);

    /**
     * 检查Web访问文件夹权限
     * @param userInfo 用户信息，可能为null
     * @param folderInfo 文件夹信息
     * @param powerType 权限类型，R表示读权限，W表示写权限
     * @return boolean 是否有访问权限
     */
    boolean checkWebAccessFolderPower(UserInfo userInfo, FileFolderInfo folderInfo, String powerType);

    /**
     * 检查Web访问文件权限
     * @param userInfo 用户信息，可能为null
     * @param fileInfo 文件信息
     * @return boolean 是否有访问权限
     */
    boolean checkWebAccessFilePower(UserInfo userInfo, FileInfo fileInfo);

    // ==================== 容量统计 ====================

    /**
     * 统计文件库中的文件数量和总大小
     * @param libraryId 文件库ID
     * @return JSONObject 含 fileCount（文件数量）和 totalSize（文件总大小）
     */
    JSONObject calcLibraryFileSize(String libraryId);

    /**
     * 统计文件夹中的文件数量和总大小（包含所有子文件夹）
     * @param folderId 文件夹ID
     * @return JSONObject 含 fileCount（文件数量）和 totalSize（文件总大小）
     */
    JSONObject calcFolderFileSize(String folderId);

    /**
     * 统计应用关联文件的数量和总大小
     * @param applicationId 应用ID
     * @return JSONObject 含 fileCount（文件数量）和 totalSize（文件总大小）
     */
    JSONObject calcApplicationFileSize(String applicationId);

    /**
     * 检测租户文件空间是否充足。
     * 读取 tenant_info 的 fileSpaceLimit/fileSpaceSize/fileSpaceStatTime，
     * 若统计时间非当天则重新统计并更新，返回当前占用是否小于限额。
     * @param topUnit 租户代码
     * @return true=空间充足可上传；false=空间不足
     */
    boolean checkTenantFileSpace(String topUnit);
}
