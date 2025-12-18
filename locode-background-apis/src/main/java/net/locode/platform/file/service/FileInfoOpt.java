package net.locode.platform.file.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.file.po.FileInfo;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;

/**
 * 文件的物理存储接口
 * @author codefan@sina.com
 */
public interface FileInfoOpt {

    /**
     * 根据文件ID加载文件信息，包括文件内容
     * @param fileId 文件ID
     * @return FileInfo 文件信息对象
     */
    JSONObject loadFileContent(String topUnit, String fileId);


    /**
     * 根据文件ID加载预览文件信息，包括文件内容
     * @param fileId 文件ID
     * @return FileInfo 文件信息对象
     */
    JSONObject loadPreviewFileContent(String topUnit, String fileId);

    /**
     * 保存文件
     * @param is InputStream
     * @param fileInfo 文件信息
     * @return 文件信息的主键 fileId
     * @throws IOException io异常
     */
    String saveFile(FileInfo fileInfo,  InputStream is)
            throws IOException;

    /**
     * 删除文件
     * @param fileId 文件ID
     * @return 删除结果
     */
    void deleteFile(String libraryId, String fileId);

    /**
     * 获取文件流输入
     * @param topUnit 租户代码，用于验证文件权限
     * @param fileId  文件的ID， 和 fileStore中的 fileStoreUrl 不一样
     * @return InputStream
     * @throws IOException IOException
     */
    InputStream loadFileStream(String topUnit, String fileId) throws IOException;

    /**
     * 获取文件对象
     * @param topUnit 租户代码，用于验证文件权限
     * @param fileId  文件的ID， 和 fileStore中的 fileStoreUrl 不一样
     * @return File 文件句柄
     * @throws IOException io异常
     */
    File loadFile(String topUnit, String fileId) throws IOException;

    /**
     * 文件权限控制
     * @param fileId 文件ID
     * @param userCode 用户ID, 被授权人
     * @param author 授权人
     * @param autoDesc 授权说明
     */
    void authFileAccess(String fileId, String userCode, String author, String autoDesc);
}
