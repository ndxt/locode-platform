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
     * 根据文件ID获取文件信息
     * @param fileId 文件ID
     * @return FileInfo 文件信息对象
     */
    FileInfo getFileInfo(String fileId);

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
     * 更改文件基本信息
     * @param fileInfo 文件信息
     */
    void updateFileInfo(FileInfo fileInfo);
    /**
     * 保存文件
     * @param fileId  文件的ID， 和 fileStore中的 fileStoreUrl 不一样
     * @return 包含文件信息和文件本身
     * @throws IOException io异常
     */
    JSONObject fetchFileAsDataset(String fileId) throws IOException;

    /**
     * 获取文件流输入
     * @param fileId  文件的ID， 和 fileStore中的 fileStoreUrl 不一样
     * @return InputStream
     * @throws IOException IOException
     */
    InputStream loadFileStream(String fileId) throws IOException;

    /**
     * 获取文件对象
     * @param fileId  文件的ID， 和 fileStore中的 fileStoreUrl 不一样
     * @return File 文件句柄
     * @throws IOException io异常
     */
    File loadFile(String fileId) throws IOException;

}
