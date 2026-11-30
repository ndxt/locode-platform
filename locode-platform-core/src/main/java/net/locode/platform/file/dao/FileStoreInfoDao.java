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
    public void incrementFileReferenceCount(String fileMd5) {
        DatabaseOptUtils.doExecuteSql(this,
                "update F_file_store_info set file_reference_count = coalesce(file_reference_count, 0) + 1 where file_md5 = ?",
                new Object[]{fileMd5});
    }

    public void mergeFileStoreInfo(FileStoreInfo fileStoreInfo, boolean newReference) {
        FileStoreInfo dbStoreInfo = this.getObjectById(fileStoreInfo.getFileMd5());
        if(dbStoreInfo == null) {
            fileStoreInfo.setFileReferenceCount(1);
            this.saveNewObject(fileStoreInfo);
        } else {
            this.updateObject(new String[]{"fileStorePath", "fileSize", "isTemp", "createTime"}, fileStoreInfo);
            if (newReference) {
                incrementFileReferenceCount(fileStoreInfo.getFileMd5());
            }
        }
    }
}
