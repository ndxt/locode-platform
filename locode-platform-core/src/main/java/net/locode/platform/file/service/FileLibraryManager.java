package net.locode.platform.file.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.system.po.UserInfo;

import java.util.List;

/** File library lifecycle, library access checks and library/application storage statistics. */
public interface FileLibraryManager {

    JSONObject createLibrary(String applicationId, String libraryName, UserInfo currentUser);

    JSONObject getLibrary(String applicationId, String libraryId, UserInfo currentUser);

    JSONObject renameLibrary(String applicationId, String libraryId, String libraryName, UserInfo currentUser);

    void deleteLibrary(String applicationId, String libraryId, UserInfo currentUser);

    JSONObject calcApplicationFileSize(String applicationId, UserInfo currentUser);

    /** Update an existing P/U/I library when its native subject changes; never creates a library. */
    void synchronizeNativeLibrary(String libraryId, String libraryType, String libraryName, boolean deleted, String updater);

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

    /** Resolve or initialize the authenticated user's single global personal library. */
    JSONObject ensurePersonalLibrary(String applicationId, UserInfo userInfo);

    /** Resolve or initialize an organization library for a directly employed active user. */
    JSONObject ensureOrganizationLibrary(String applicationId, String unitCode, UserInfo userInfo);

    /**
     * 查询用户可访问的文件库
     * @param applicationId 当前应用ID
     * @param userInfo 用户信息
     * @param libraryType 库类型，可为空
     * @return 文件库列表
     */
    List<FileLibraryInfo> listAccessibleLibraries(String applicationId, UserInfo userInfo, String libraryType);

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

    // ==================== 容量统计 ====================

    /**
     * 统计文件库中的文件数量和总大小
     * @param libraryId 文件库ID
     * @return JSONObject 含 fileCount（文件数量）和 totalSize（文件总大小）
     */
    JSONObject calcLibraryFileSize(String libraryId);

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
