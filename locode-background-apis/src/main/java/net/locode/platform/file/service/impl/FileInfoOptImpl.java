package net.locode.platform.file.service.impl;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileIOOpt;
import com.centit.support.file.FileMD5Maker;
import com.centit.support.file.FileType;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.file.dao.FileDownloadAuthDao;
import net.locode.platform.file.dao.FileInfoDao;
import net.locode.platform.file.dao.FileStoreInfoDao;
import net.locode.platform.file.po.FileDownloadAuth;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileInfoOpt;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.utils.AbstractOfficeToPdf;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.framework.certification.SecurityMetadata;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;

@Service("fileInfoOpt")
@Transactional
public class FileInfoOptImpl implements FileInfoOpt {
    private static final Logger logger = LoggerFactory.getLogger(FileInfoOptImpl.class);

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
    public JSONObject loadFileContent(String topUnit, String fileId) {
        FileInfo fileInfo = fileInfoDao.getObjectById(fileId);
        if(fileInfo == null) return null;
        if(!StringUtils.equals(topUnit, fileInfo.getTopUnit())) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    "文件ID:"+fileId+" 非本租户文件, 读取文件信息失败");
        }
        FileStoreInfo fileStoreInfo = fileStoreInfoDao.getObjectById(fileInfo.getFileMd5());
        if(fileStoreInfo == null) return null;
        try {
            JSONObject jsonObject = JSONObject.from(fileInfo);
            jsonObject.put(ConstantValue.FILE_CONTENT, fileStore.loadFileStream(fileStoreInfo));
            return jsonObject;
        } catch (IOException e) {
            logger.error("loadFileInfo {} error:{}",fileId, e.getMessage(), e);
        }
        return null;
    }

    @Override
    public JSONObject loadPreviewFileContent(String topUnit, String fileId) {
        FileInfo fileInfo = fileInfoDao.getObjectById(fileId);
        if(fileInfo == null) return null;
        if(!StringUtils.equals(topUnit, fileInfo.getTopUnit())) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    "文件ID:"+fileId+" 非本租户文件, 读取文件信息失败");
        }
        FileStoreInfo fileStoreInfo = null;
        if(AbstractOfficeToPdf.canTransToPdf(fileInfo.getFileType())){
            if(StringUtils.isBlank(fileInfo.getPreviewFileMd5())){
                try {
                    fileStoreInfo = fileManager.makePreviewFile(fileInfo);
                    fileInfo.setFileName(FileType.truncateFileExtName(fileInfo.getFileName())
                            + ".pdf");
                } catch (IOException e) {
                    logger.error("makePreviewFile {} error:{}",fileId, e.getMessage(), e);
                }
            }
        }
        if(fileStoreInfo == null && StringUtils.isNotBlank(fileInfo.getPreviewFileMd5())){
            fileStoreInfo = fileStoreInfoDao.getObjectById(fileInfo.getPreviewFileMd5());
            fileInfo.setFileName(FileType.truncateFileExtName(fileInfo.getFileName())
                    + "." + fileInfo.getPreviewType());
        }
        if(fileStoreInfo == null) {
            fileStoreInfo = fileStoreInfoDao.getObjectById(fileInfo.getFileMd5());
        }
        if(fileStoreInfo == null) return null;
        try {
            JSONObject jsonObject = JSONObject.from(fileInfo);
            jsonObject.put(ConstantValue.FILE_CONTENT, fileStore.loadFileStream(fileStoreInfo));
            return jsonObject;
        } catch (IOException e) {
            logger.error("loadFileInfo {} error:{}",fileId, e.getMessage(), e);
        }
        return null;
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
        boolean isNewFile = true;
        if(StringUtils.isBlank(fileInfo.getFileId())){
            fileInfo.setFileId(UuidOpt.getUuidAsString32());
        } else {
            if(fileInfoDao.isFileIdExists(fileInfo.getFileId())){
                isNewFile = false;
            }
        }
        storeFileContent(fileInfo, is);
        if(isNewFile) {
            fileInfoDao.saveNewObject(fileInfo);
        }else{
            fileManager.updateFileInfo(fileInfo);
        }
        return fileInfo.getFileId();
    }

    @Override
    public void deleteFile(String libraryId, String fileId) {
        FileInfo fileInfo = fileInfoDao.getObjectById(fileId);
        if(fileInfo == null) return;
        if(StringUtils.equalsAny(libraryId, fileInfo.getLibraryId(), fileInfo.getApplicationId())) {
            fileManager.deleteFile(fileId);
        }else{
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    "文件ID:"+fileId+" 非本库文件, 删除失败");
        }
    }

    @Override
    public InputStream loadFileStream(String topUnit, String fileId) throws IOException {
        FileInfo fileInfo = fileInfoDao.getObjectById(fileId);
        if(fileInfo == null) return null;
        if(!StringUtils.equals(topUnit, fileInfo.getTopUnit())) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    "文件ID:"+fileId+" 非本租户文件, 读取文件流失败");
        }
        FileStoreInfo fileStoreInfo = fileStoreInfoDao.getObjectById(fileInfo.getFileMd5());
        if(fileStoreInfo == null) return null;
        return fileStore.loadFileStream(fileStoreInfo);
    }

    @Override
    public File loadFile(String topUnit, String fileId) throws IOException {
        FileInfo fileInfo = fileInfoDao.getObjectById(fileId);
        if(fileInfo == null) return null;
        if(!StringUtils.equals(topUnit, fileInfo.getTopUnit())) {
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    "文件ID:"+fileId+" 非本租户文件, 读取文件句柄失败");
        }
        FileStoreInfo fileStoreInfo = fileStoreInfoDao.getObjectById(fileInfo.getFileMd5());
        if(fileStoreInfo == null) return null;
        return fileStore.getFile(fileStoreInfo);
    }

    @Override
    public void authFileAccess(String fileId, String userCode, String author, String autoDesc) {
        FileInfo fileInfo = fileInfoDao.getObjectById(fileId);
        if(fileInfo == null) return;
        if(StringUtils.equals(userCode, fileInfo.getFileOwner())){ // 无需授权
            return;
        }
        if(!SecurityMetadata.isTenantUser(fileInfo.getTopUnit(), userCode) ){//||
            //!SecurityMetadata.isTenantUser(fileInfo.getTopUnit(), author)){
            throw new ObjectException(ObjectException.PARAMETER_NOT_CORRECT,
                    "文件ID:"+fileId+" 非本租户文件, 授权失败");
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
