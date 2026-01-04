package net.locode.platform.file.service;

import net.locode.platform.file.po.FileStoreInfo;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;

/**
 * 文件的物理存储接口
 * @author codefan@sina.com
 */
public interface FileStore {

    /**
     * 保存文件
     * @param is InputStream
     * @param fileMd5 文件标志信息，文件的存储ID
     * @return 文件的存储路径
     * @throws IOException io异常
     */
    FileStoreInfo saveFile(String fileMd5, InputStream is)
            throws IOException;

    /**
     * 保存文件
     *
     * @param sourFilePath   临时文件路径，这个应该是操作系统的路径
     * @param fileMd5        文件标志信息，文件的存储ID
     * @param keepSourceFile bool true 保留，false 删除
     * @return 文件的存储路径 fileStoreUrl
     * @throws IOException io异常
     */
    FileStoreInfo saveFile(String fileMd5, String sourFilePath, boolean keepSourceFile)
            throws IOException;
    /**
     * 保存文件
     *
     * @param sourFilePath   临时文件路径，这个应该是操作系统的路径
     * @param keepSourceFile bool true 保留，false 删除
     * @return 文件的存储路径 fileStoreUrl
     * @throws IOException io异常
     */
    FileStoreInfo saveFile(String sourFilePath, boolean keepSourceFile)
            throws IOException;
    /**
     * 检查文件是否存在，如果存在则实现秒传
     * @param fileMd5        文件标志信息，文件的存储ID
     * @return true 文件存在 false 文件不存在
     */
    boolean checkFile(String fileMd5);

    /**
     * 检查文件是否存在，如果存在则实现秒传
     * @param fileStoreInfo 文件存储信息
     * @return true 文件存在 false 文件不存在
     */
    boolean checkFile(FileStoreInfo fileStoreInfo);
    /**
     * 获取文件
     * @param fileStoreInfo 文件存储信息
     * @return InputStream
     * @throws IOException IOException
     */
    InputStream loadFileStream(FileStoreInfo fileStoreInfo) throws IOException;

    /**
     * @param fileStoreInfo 文件存储信息
     * @return File 文件句柄
     * @throws IOException io异常
     */
    File getFile(FileStoreInfo fileStoreInfo);
    /**
     * 删除文件
     * @param fileStoreInfo 文件存储信息
     * @throws IOException IOException
     * @return true 删除成功 或者文件本来就不存在  false
     */
    boolean deleteFile(FileStoreInfo fileStoreInfo);

}

