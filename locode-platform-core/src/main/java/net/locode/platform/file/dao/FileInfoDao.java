package net.locode.platform.file.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.NumberBaseOpt;
import net.locode.platform.file.po.FileInfo;
import org.springframework.stereotype.Repository;

import java.util.Map;

@Repository
public class FileInfoDao extends BaseDaoImpl<FileInfo, String> {
    public int countFileByMd5(String fileMd5){
        String sql = "select count(*) as fileSum from F_file_info where file_md5 = ? or preview_file_md5 = ?";
        return NumberBaseOpt.castObjectToInteger(
                DatabaseOptUtils.getScalarObjectQuery(this, sql,
                        new Object[]{fileMd5, fileMd5}), 0);
    }

    public boolean isFileIdExists(String fileId){
        String sql = "select count(*) as fileSum from F_file_info where file_id = ?";
        return NumberBaseOpt.castObjectToInteger(
                DatabaseOptUtils.getScalarObjectQuery(this, sql,
                        new Object[]{fileId}), 0) > 0;
    }

    public FileInfo fetchFileInfoByContent(FileInfo fileInfo){
        return this.getObjectByProperties(
                Map.of(
                "fileMd5", fileInfo.getFileMd5(),
                "fileName", fileInfo.getFileName(),
                "folderId", fileInfo.getFileType(),
                "fileOwner", fileInfo.getFileOwner()
                )
        );
    }
}
