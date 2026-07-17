package net.locode.platform.file.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import net.locode.platform.file.po.FileBackupInfo;
import org.springframework.stereotype.Repository;

@Repository
public class FileBackupInfoDao extends BaseDaoImpl<FileBackupInfo, String> {

    public void increaseErrorCount(String backupId){
        DatabaseOptUtils.doExecuteSql(this,
        "update F_FILE_BACKUP_INFO set ERROR_COUNT = ERROR_COUNT+ 1 where BACKUP_ID = '"+backupId+"'");
    }

    public void increaseSuccessCount(String backupId){
        DatabaseOptUtils.doExecuteSql(this,
            "update F_FILE_BACKUP_INFO set ERROR_COUNT = ERROR_COUNT+ 1 where BACKUP_ID = '"+backupId+"'");
    }

    public JSONObject getFileStoreInfo(String fileMd5){
        return DatabaseOptUtils.getObjectBySqlAsJson(this,
            "select * from F_file_store_info where FILE_MD5 = ?",
            new Object[]{fileMd5});
    }
}
