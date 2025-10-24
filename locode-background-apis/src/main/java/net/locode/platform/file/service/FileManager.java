package net.locode.platform.file.service;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.system.po.UserInfo;

import java.util.List;

public interface FileManager {
    FileInfo getFileInfoById(String fileId);
    List<FileInfo> listFilesByFolderId(String folderId);
    void saveFileInfo(FileInfo fileInfo);
    void updateFileInfo(FileInfo fileInfo);
    FileStoreInfo getFileStoreInfoById(String fileMd5);
    void saveFileStoreInfo(FileStoreInfo fileStoreInfo);
    void increaseFileStoreReference(FileStoreInfo fileStoreInfo);
    FileFolderInfo getFileFolderInfoById(String folderId);
    List<FileFolderInfo> listSubFoldersByFolderId(String folderId);
    void saveFileFolderInfo(FileFolderInfo fileFolderInfo);
    FileLibraryInfo getFileLibraryInfoById(String libraryId);
    void saveFileLibraryInfo(FileLibraryInfo fileLibraryInfo);
    boolean checkWebAccessFolderPower(UserInfo userInfo, FileFolderInfo folderInfo, String powerType);
    FileFolderInfo getExistFolderByPath(FileLibraryInfo libraryInfo,  String folderPath);
    FileFolderInfo getFolderByPathNoExistCreate(FileLibraryInfo libraryInfo, String folderPath);
    boolean checkWebAccessFilePower(UserInfo userInfo, FileInfo fileInfo);

    void writeDownloadFileLog(FileInfo fileInfo, UserInfo userInfo, HttpServletRequest request);
}
