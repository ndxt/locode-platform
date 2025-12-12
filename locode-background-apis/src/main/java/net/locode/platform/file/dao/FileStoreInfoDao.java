package net.locode.platform.file.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import net.locode.platform.file.po.FileStoreInfo;
import org.springframework.stereotype.Repository;

@Repository
public class FileStoreInfoDao extends BaseDaoImpl<FileStoreInfo, String> {

    public void updateFileReferenceCount(String fileMd5, int referenceCount){
        DatabaseOptUtils.doExecuteSql(this,
                "update F_file_store_info set file_reference_count = ? where file_md5 = ?",
            new Object[]{referenceCount, fileMd5});

    }
    public void mergeFileStoreInfo(FileStoreInfo fileStoreInfo){
        FileStoreInfo dbStoreInfo = this.getObjectById(fileStoreInfo.getFileMd5());
        if(dbStoreInfo == null) {
            fileStoreInfo.setFileReferenceCount(1);
            this.saveNewObject(fileStoreInfo);
        } else {
            fileStoreInfo.setFileReferenceCount(dbStoreInfo.getFileReferenceCount() +1);
            this.updateObject(fileStoreInfo);
        }
    }
}
