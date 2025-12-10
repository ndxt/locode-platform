package net.locode.platform.file.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.file.FileIOOpt;
import com.centit.support.file.FileMD5Maker;
import net.locode.platform.file.dao.FileDownloadAuthDao;
import net.locode.platform.file.dao.FileInfoDao;
import net.locode.platform.file.dao.FileStoreInfoDao;
import net.locode.platform.file.po.FileDownloadAuth;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileInfoOpt;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.utils.SystemTempFileUtils;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;

@Service("fileInfoOpt")
@Transactional
public class FileInfoOptImpl implements FileInfoOpt {
    @Autowired
    private FileInfoDao fileInfoDao;

    @Autowired
    private FileStoreInfoDao fileStoreInfoDao;

    @Autowired
    private FileStore fileStore;

    @Autowired
    private FileDownloadAuthDao fileDownloadAuthDao;

    @Autowired
    private FileManager fileManager;

    @Override
    public FileInfo getFileInfo(String fileId) {
        return fileInfoDao.getObjectById(fileId);
    }

    private void storeFileContent(FileInfo fileInfo, InputStream is) throws IOException {
        String filePath = SystemTempFileUtils.getTempFilePath(fileInfo.getFileId());
        FileIOOpt.writeInputStreamToFile(is, filePath);
        String fileMd5 = FileMD5Maker.makeFileMD5(new File(filePath));
        fileInfo.setFileMd5(fileMd5);
        FileStoreInfo fileStoreInfo = fileStore.saveFile(fileMd5, filePath, false);
        fileStoreInfoDao.mergeFileStoreInfo(fileStoreInfo);
    }

    @Override
    public String saveFile(FileInfo fileInfo, InputStream is) throws IOException {
        if(StringUtils.isBlank(fileInfo.getFileId())){
            fileInfo.setFileId(UuidOpt.getUuidAsString32());
        }
        storeFileContent(fileInfo, is);
        fileInfoDao.saveNewObject(fileInfo);
        return fileInfo.getFileId();
    }

    @Override
    public void deleteFile(String fileId) {
        fileManager.deleteFile(fileId);
    }

    @Override
    public void updateFileInfo(FileInfo fileInfo) {
        fileManager.updateFileInfo(fileInfo);
    }

    @Override
    public void updateFileInfo(FileInfo fileInfo, InputStream is) throws IOException {
        storeFileContent(fileInfo, is);
        fileManager.updateFileInfo(fileInfo);
    }

    @Override
    public InputStream loadFileStream(String fileId) throws IOException {
        FileInfo fileInfo = fileInfoDao.getObjectById(fileId);
        if(fileInfo == null) return null;
        FileStoreInfo fileStoreInfo = fileStoreInfoDao.getObjectById(fileInfo.getFileMd5());
        if(fileStoreInfo == null) return null;
        return fileStore.loadFileStream(fileStoreInfo);
    }

    @Override
    public File loadFile(String fileId) throws IOException {
        FileInfo fileInfo = fileInfoDao.getObjectById(fileId);
        if(fileInfo == null) return null;
        FileStoreInfo fileStoreInfo = fileStoreInfoDao.getObjectById(fileInfo.getFileMd5());
        if(fileStoreInfo == null) return null;
        return fileStore.getFile(fileStoreInfo);
    }

    @Override
    public void authAccessFile(String fileId, String userCode, String author, String autoDesc) {
        FileInfo fileInfo = fileInfoDao.getObjectById(fileId);
        if(fileInfo == null) return;
        if(StringUtils.equals(userCode, fileInfo.getFileOwner())){ // 无需授权
            return;
        }
        FileDownloadAuth auth = new FileDownloadAuth();
        auth.setFileId(fileId);
        auth.setUserCode(userCode);
        auth.setAuthTime(DatetimeOpt.currentUtilDate());
        auth.setAuthor(author);
        auth.setAuthDesc(autoDesc);
        fileDownloadAuthDao.mergeObject(auth);
    }
}
