package net.locode.platform.file.service;

import com.alibaba.fastjson2.JSONObject;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.system.po.UserInfo;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;

public interface FileManager {
    /**
     * 根据文件ID加载文件信息，包括文件内容
     * @param topUnit 租户代码
     * @param fileId 文件ID
     * @return 包含文件内容的 JSONObject
     */
    JSONObject loadFileContent(String topUnit, String fileId);

    /**
     * 根据文件ID加载预览文件信息，包括文件内容
     * @param topUnit 租户代码
     * @param fileId 文件ID
     * @return 包含预览文件内容的 JSONObject
     */
    JSONObject loadPreviewFileContent(String topUnit, String fileId);

    /**
     * 获取文件流输入
     * @param fileMd5 文件Md5
     * @return InputStream
     * @throws IOException IOException
     */
    InputStream loadFileStream(String fileMd5) throws IOException;
    /**
     * 获取文件流输入
     * @param topUnit 租户代码
     * @param fileId 文件ID
     * @return InputStream
     * @throws IOException IOException
     */
    InputStream loadFileStream(String topUnit, String fileId) throws IOException;

    /**
     * 保存文件（含文件内容）
     * @param fileInfo 文件信息
     * @param is 文件输入流
     * @return 文件ID
     * @throws IOException io异常
     */
    String saveFile(FileInfo fileInfo, InputStream is) throws IOException;

    /**
     * 删除文件（校验所属库）
     * @param libraryId 文件库ID
     * @param fileId 文件ID
     */
    void deleteFile(String libraryId, String fileId);

    /**
     * 授予文件访问权限
     * @param fileId 文件ID
     * @param userCode 被授权用户
     * @param author 授权人
     * @param autoDesc 授权说明
     */
    void authFileAccess(String fileId, String userCode, String author, String autoDesc);

    /**
     * 根据文件ID获取文件信息
     * @param fileId 文件ID
     * @return FileInfo 文件信息对象
     */
    FileInfo getFileInfoById(String fileId);

    /**
     * 根据文件夹ID列出其中的所有文件
     * @param folderId 文件夹ID
     * @return List<FileInfo> 文件信息列表
     */
    List<FileInfo> listFilesByFolderId(String folderId);

    /**
     * 保存文件信息
     * @param fileInfo 文件信息对象
     */
    void saveFileInfo(FileInfo fileInfo);

    /**
     * 删除文件
     * @param fileId 文件ID
     */
    void deleteFile(String fileId);
    /**
     * 更新文件信息
     * @param fileInfo 文件信息对象
     */
    void updateFileInfo(FileInfo fileInfo);

    /**
     * 根据文件MD5获取文件存储信息
     * @param fileMd5 文件MD5值
     * @return FileStoreInfo 文件存储信息对象
     */
    FileStoreInfo getFileStoreInfoById(String fileMd5);

    /**
     * 保存文件存储信息
     * @param fileStoreInfo 文件存储信息对象
     */
    void saveFileStoreInfo(FileStoreInfo fileStoreInfo);

    /**
     * 增加文件存储引用计数
     * @param fileStoreInfo 文件存储信息对象
     */
    void increaseFileStoreReference(FileStoreInfo fileStoreInfo);

    /**
     * 根据文件夹ID获取文件夹信息
     * @param folderId 文件夹ID
     * @return FileFolderInfo 文件夹信息对象
     */
    FileFolderInfo getFileFolderInfoById(String folderId);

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
     * 删除文件夹(包含子目录和文件)
     * @param folderId 文件夹ID
     */
    void deleteFileFolder(String folderId);

    /**
     * 查询用户可访问的文件库
     * @param topUnit 租户ID
     * @param userInfo 用户信息
     * @param libraryType 库类型，可为空
     * @return 文件库列表
     */
    List<FileLibraryInfo> listAccessibleLibraries(String topUnit, UserInfo userInfo, String libraryType);

    /**
     * 检查用户是否可访问文件库
     * @param userInfo 用户信息
     * @param libraryInfo 文件库信息
     * @return boolean 是否可访问
     */
    boolean checkWebAccessLibraryPower(UserInfo userInfo, FileLibraryInfo libraryInfo);

    /**
     * 检查Web访问文件夹权限
     * @param userInfo 用户信息，可能为null
     * @param folderInfo 文件夹信息
     * @param powerType 权限类型，R表示读权限，W表示写权限
     * @return boolean 是否有访问权限
     */
    boolean checkWebAccessFolderPower(UserInfo userInfo, FileFolderInfo folderInfo, String powerType);

    /**
     * 根据路径获取已存在的文件夹
     * @param libraryInfo 文件库信息
     * @param folderPath 文件夹路径
     * @return FileFolderInfo 文件夹信息对象
     */
    FileFolderInfo getExistFolderByPath(FileLibraryInfo libraryInfo, String folderPath);

    /**
     * 根据路径获取文件；如果有多个同名的文件，返回最新的文件
     * @param libraryId 文件库ID
     * @param folderPath 文件夹路径
     * @param fileName 文件名
     * @return 返回最新的文件
     */
    FileInfo getLastVersionFileByPath(String libraryId, List<String> folderPath, String fileName);

    /**
     * 根据路径获取文件；如果有多个同名的文件，返回最新的文件
     * @param folderId 文件夹Id
     * @param fileName 文件名
     * @return 返回最新的文件
     */
    FileInfo getLastVersionFileByName(String folderId, String fileName);
    /**
     * 根据路径获取文件夹，如果不存在则创建
     * @param libraryInfo 文件库信息
     * @param folderPath 文件夹路径
     * @return FileFolderInfo 文件夹信息对象
     */
    FileFolderInfo getFolderByPathNoExistCreate(FileLibraryInfo libraryInfo, String folderPath);

    /**
     * 检查Web访问文件权限
     * @param userInfo 用户信息，可能为null
     * @param fileInfo 文件信息
     * @return boolean 是否有访问权限
     */
    boolean checkWebAccessFilePower(UserInfo userInfo, FileInfo fileInfo);

    /**
     * 写入文件下载日志
     * @param fileInfo 文件信息
     * @param userInfo 用户信息
     * @param request HTTP请求对象
     */
    void writeDownloadFileLog(FileInfo fileInfo, UserInfo userInfo, HttpServletRequest request);

    /**
     * 生成预览文件, 目前只能针对office文件生成pdf预览文件
     * @param fileInfo 文件信息
     * @return boolean 是否成功生成预览文件
     */
    FileStoreInfo makePreviewFile(FileInfo fileInfo) throws IOException;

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
     * 检测租户文件空间是否充足。
     * 读取 tenant_info 的 fileSpaceLimit/fileSpaceSize/fileSpaceStatTime，
     * 若统计时间非当天则重新统计并更新，返回当前占用是否小于限额。
     * @param topUnit 租户代码
     * @return true=空间充足可上传；false=空间不足
     */
    boolean checkTenantFileSpace(String topUnit);
}
