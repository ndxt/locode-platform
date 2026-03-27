package net.locode.platform.file.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileIOOpt;
import com.centit.support.file.FileMD5Maker;
import com.centit.support.file.FileSystemOpt;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;


public class SystemFileStore implements FileStore {

    private final String fileRoot;


    public SystemFileStore(ApplicationProperties applicationProperties){
        String tempFileRoot = applicationProperties.getApp().getFileDir();
        if(StringUtils.isBlank(tempFileRoot)){
            tempFileRoot =applicationProperties.getApp().getHome() + File.separatorChar + "files" + File.separatorChar;
        }else {
            if (!tempFileRoot.endsWith("/") && !tempFileRoot.endsWith("\\")) {
                tempFileRoot = tempFileRoot + File.separatorChar;
            }
        }
        fileRoot = tempFileRoot;
    }

    private String calcFilePath(String fileStoreUrl) {
        if (fileStoreUrl.startsWith("/") || fileStoreUrl.indexOf(':')>0) {
            return fileStoreUrl;
        }
        return fileRoot + fileStoreUrl;
    }

    private String matchFileStoreUrl(String fileMd5) {
        String pathname = String.valueOf(fileMd5.charAt(0))
                + File.separatorChar + fileMd5.charAt(1)
                + File.separatorChar + fileMd5.charAt(2);
        FileSystemOpt.createDirect(fileRoot + File.separatorChar + pathname);
        return pathname + File.separatorChar + fileMd5  + ".dat";
    }

    @Override
    public FileStoreInfo saveFile(String fileMd5, InputStream is)
            throws IOException {
        String fileStoreUrl = matchFileStoreUrl(fileMd5);
        String filePath = calcFilePath(fileStoreUrl);
        FileSystemOpt.createDirect(new File(filePath).getParent());
        FileIOOpt.writeInputStreamToFile(is, filePath);

        FileStoreInfo fileInfo = new FileStoreInfo();
        fileInfo.setFileMd5(fileMd5);
        fileInfo.setFileStorePath(fileStoreUrl);
        fileInfo.setFileSize(FileSystemOpt.fetchFileSize(filePath));
        fileInfo.setCreateTime(DatetimeOpt.currentUtilDate());
        return fileInfo;
    }

    @Override
    public FileStoreInfo saveFile(String fileMd5, String sourFilePath, boolean keepSourceFile) throws IOException {
        String fileStoreUrl = matchFileStoreUrl(fileMd5);
        String filePath = calcFilePath(fileStoreUrl);
        FileSystemOpt.createDirect(new File(filePath).getParent());
        if(keepSourceFile) {
            FileSystemOpt.fileCopy(sourFilePath, filePath);
        }else{
            Files.move(Paths.get(sourFilePath), Paths.get(filePath), StandardCopyOption.REPLACE_EXISTING);
        }
        FileStoreInfo fileInfo = new FileStoreInfo();
        fileInfo.setFileMd5(fileMd5);
        fileInfo.setFileStorePath(fileStoreUrl);
        fileInfo.setFileSize(FileSystemOpt.fetchFileSize(filePath));
        fileInfo.setCreateTime(DatetimeOpt.currentUtilDate());
        return fileInfo;
    }

    @Override
    public FileStoreInfo saveFile(String sourFilePath, boolean keepSourceFile) throws IOException {
        String fileMd5 = FileMD5Maker.makeFileMD5(new File(sourFilePath));
        return saveFile(fileMd5, sourFilePath, keepSourceFile);
    }

    @Override
    public boolean checkFile(String fileMd5) {
        String fileStoreUrl = matchFileStoreUrl(fileMd5);
        return FileSystemOpt.existFile(calcFilePath(fileStoreUrl));
    }

    @Override
    public boolean checkFile(FileStoreInfo fileStoreInfo){
        return fileStoreInfo.getFileSize() ==
                FileSystemOpt.fetchFileSize(calcFilePath(fileStoreInfo.getFileStorePath()));
    }

    @Override
    public InputStream loadFileStream(FileStoreInfo fileStoreInfo) throws IOException {
        String filePath = calcFilePath(fileStoreInfo.getFileStorePath());
        if (FileSystemOpt.existFile(filePath)) {
            return new FileInputStream(filePath);
        }
        throw new ObjectException(I18nSupport.getMessage("error.604.file_store_not_found", filePath));
    }

    @Override
    public File getFile(FileStoreInfo fileStoreInfo) {
        String filePath = calcFilePath(fileStoreInfo.getFileStorePath());
        if (FileSystemOpt.existFile(filePath)) {
            return new File(filePath);
        }
        throw new ObjectException(I18nSupport.getMessage("error.604.file_store_not_found", filePath));
    }

    @Override
    public boolean deleteFile(FileStoreInfo fileStoreInfo){
        if(fileStoreInfo==null) return false;
        return FileSystemOpt.deleteFile(calcFilePath(fileStoreInfo.getFileStorePath()));
    }
}
