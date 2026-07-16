package net.locode.platform.file.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileIOOpt;
import com.centit.support.file.FileSystemOpt;
import net.locode.platform.file.dao.DatabaseConfig;
import net.locode.platform.file.dao.FileBackupInfoDao;
import net.locode.platform.file.dao.FileBackupListDao;
import net.locode.platform.file.po.FileBackupInfo;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.io.File;
import java.io.IOException;

@Component
public class BackupServiceImpl {

    @Autowired
    private DatabaseConfig databaseConfig;

    @Autowired
    private DataSource dataSource;

    private FileBackupInfoDao fileBackupInfoDao;

    private FileBackupListDao fileBackupListDao;

    public void init(){
        fileBackupInfoDao = new FileBackupInfoDao();
        fileBackupInfoDao.setDataSource(dataSource);
        fileBackupListDao = new FileBackupListDao();
        fileBackupListDao.setDataSource(dataSource);
        fileBackupInfoDao.getJdbcTemplate().execute(DatabaseConfig::checkBackupTables);
    }

    public FileBackupInfo createFileBackupList(FileBackupInfo backupInfo){
        if(StringUtils.isNotBlank(backupInfo.getBackupId())){
            FileBackupInfo dbBackupInfo = fileBackupInfoDao.getObjectById(backupInfo.getBackupId());
            if(dbBackupInfo==null){
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "备份记录不存在："+backupInfo.getBackupId());
            }
            if(StringUtils.isNotBlank(backupInfo.getDestPath())){
                dbBackupInfo.setDestPath(backupInfo.getDestPath());
            }
            return dbBackupInfo;
        } else {
            backupInfo.setBackupId(UuidOpt.getUuidAsString22());
            backupInfo.setCreateTime(DatetimeOpt.currentUtilDate());
            backupInfo.setErrorCount(0);
            backupInfo.setSuccessCount(0);

            int fc = fileBackupListDao.createBackupList(backupInfo);
            backupInfo.setFileCount(fc);
            if(fc>0)
                fileBackupInfoDao.saveNewObject(backupInfo);
            return backupInfo;
        }
    }

    public void recordCopyFile(String backupId, String fileId, String status){
        if("E".equals(status)){
            fileBackupInfoDao.increaseErrorCount(backupId);
            fileBackupListDao.markError(backupId, fileId);
        } else {
            fileBackupInfoDao.increaseSuccessCount(backupId);
            fileBackupListDao.deleteFileList(backupId, fileId);
        }
    }

    public int doBackup(FileBackupInfo backupInfo, int limitSum){
        JSONArray fileList = fileBackupListDao.getBackupList(backupInfo, limitSum);
        if(fileList==null)
            return 0;
        for(Object obj : fileList) {
            if(obj instanceof JSONObject fileInfo) {
                try {
                    String isTemp = fileInfo.getString("isTemp");
                    if ("F".equals(isTemp)) {
                        String sourFilePath = databaseConfig.getFileRootPath() + fileInfo.getString("fileStorePath");
                        String destFilePath = backupInfo.getDestPath() + fileInfo.getString("fileStorePath");
                        FileSystemOpt.createDirect(new File(destFilePath).getParent());
                        FileSystemOpt.fileCopy(sourFilePath, destFilePath);
                        if(StringUtils.isNotBlank(fileInfo.getString("preview_file_md5"))){
                            JSONObject previewFileInfo = fileBackupInfoDao.getFileStoreInfo(fileInfo.getString("preview_file_md5"));
                            sourFilePath = databaseConfig.getFileRootPath() + previewFileInfo.getString("fileStorePath");
                            destFilePath = backupInfo.getDestPath() + previewFileInfo.getString("fileStorePath");
                            FileSystemOpt.createDirect(new File(destFilePath).getParent());
                            FileSystemOpt.fileCopy(sourFilePath, destFilePath);
                        }
                        recordCopyFile(backupInfo.getBackupId(), fileInfo.getString("fileId"), "S");
                        backupInfo.setSuccessCount(backupInfo.getSuccessCount() + 1);
                    } else {
                        System.out.println("文件在临时存储去无法备份：" + fileInfo.getString("fileId"));
                        recordCopyFile(backupInfo.getBackupId(), fileInfo.getString("fileId"), "E");
                        backupInfo.setErrorCount(backupInfo.getErrorCount() + 1);
                    }
                } catch (IOException e) {
                    System.out.println("文件复制失败：" + fileInfo.getString("fileId") + ":" + e.getMessage());
                    recordCopyFile(backupInfo.getBackupId(), fileInfo.getString("fileId"), "E");
                    backupInfo.setErrorCount(backupInfo.getErrorCount() + 1);
                }
                try {
                    String destFilePath = backupInfo.getDestPath() + "fileInfo/"+backupInfo.getApplicationId()+"/"+DatetimeOpt.currentDatetime()+".json";
                    FileSystemOpt.createDirect(new File(backupInfo.getDestPath() + "fileInfo/"+backupInfo.getApplicationId()));
                    FileIOOpt.writeStringToFile(fileList.toJSONString(),destFilePath );
                } catch (Exception e) {
                    System.out.println("保存文件信息"+ JSON.toJSONString(backupInfo) +"时报错：" + e.getMessage());
                }
            }
        }
        return fileList.size();
    }
}
