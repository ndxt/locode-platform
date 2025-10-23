package net.locode.platform.file.service;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.system.po.UserInfo;

public interface FileManager {
    FileInfo getFileInfoById(String fileId);

    FileStoreInfo getFileStoreInfoById(String fileMd5);

    FileLibraryInfo getFileLibraryInfoById(String libraryId);

    boolean checkWebAccessFolderPower(UserInfo userInfo, String folderId, String powerType);

    boolean checkWebAccessFilePower(UserInfo userInfo, FileInfo fileInfo);

    void writeDownloadFileLog(FileInfo fileInfo, UserInfo userInfo, HttpServletRequest request);
}
