package net.locode.platform.file.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileStoreInfo;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;

/**
 * 文件内容（FileInfo / FileStoreInfo）管理：文件读写、流、预览、权限、下载日志与租户空间校验。
 * 文件库与文件夹结构（FileLibraryInfo / FileFolderInfo）相关能力请使用 {#link FileLibraryManager}。
 */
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
     * 根据路径获取文件；如果有多个同名的文件，返回最新的文件
     * @param libraryId 文件库ID
     * @param folderPath 文件夹路径
     * @param fileName 文件名
     * @return 返回最新的文件
     */
    FileInfo getLastVersionFileByPath(String libraryId, List<String> folderPath, String fileName);

    /**
     * 保存文件信息
     * @param fileInfo 文件信息对象
     */
    void saveFileInfo(FileInfo fileInfo);

    /**
     * 在已锁定目标目录的上传事务中保存文件信息，返回本次是否新增了对内容的引用。
     */
    boolean saveUploadedFileInfo(FileInfo fileInfo);

    /** Create a new file identity without replacing or deduplicating existing metadata. */
    void saveNewFileInfo(FileInfo fileInfo);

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
     * @param newReference 是否新增内容引用
     */
    void saveFileStoreInfo(FileStoreInfo fileStoreInfo, boolean newReference);

    /**
     * 增加文件存储引用计数
     * @param fileStoreInfo 文件存储信息对象
     */
    void increaseFileStoreReference(FileStoreInfo fileStoreInfo);

    /**
     * 写入文件下载日志
     * @param fileInfo 文件信息
     */
    void increaseFileDownloadTimes(FileInfo fileInfo);

    /**
     * 生成预览文件, 目前只能针对office文件生成pdf预览文件
     * @param fileInfo 文件信息
     * @return boolean 是否成功生成预览文件
     */
    FileStoreInfo makePreviewFile(FileInfo fileInfo) throws IOException;

}
