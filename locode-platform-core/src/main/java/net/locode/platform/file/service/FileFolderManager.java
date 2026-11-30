package net.locode.platform.file.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.system.po.UserInfo;

import java.util.List;

/** Directory structure, paths, directory/file access checks and directory statistics. */
public interface FileFolderManager {
    FileFolderInfo getFileFolderInfoById(String folderId);

    String getFileFolderPath(FileFolderInfo folderInfo);

    List<FileFolderInfo> listSubFoldersByFolderId(String folderId);

    void saveFileFolderInfo(FileFolderInfo fileFolderInfo);

    void updateFileFolderInfo(FileFolderInfo fileFolderInfo);

    void deleteFileFolder(String folderId);

    FileFolderInfo getExistFolderByPath(FileLibraryInfo libraryInfo, String folderPath);

    FileFolderInfo getFileFolderByPath(FileLibraryInfo libraryInfo, String folderPath);

    List<FileInfo> listFilesByFolderId(String folderId);

    FileInfo getLastVersionFileByName(String folderId, String fileName);

    boolean checkWebAccessFolderPower(UserInfo userInfo, FileFolderInfo folderInfo, String powerType);

    boolean checkWebAccessFilePower(UserInfo userInfo, FileInfo fileInfo);

    JSONObject calcFolderFileSize(String folderId);
}
