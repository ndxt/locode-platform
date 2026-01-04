package net.locode.platform.file.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.NumberBaseOpt;
import net.locode.platform.file.po.FileFolderInfo;
import org.springframework.stereotype.Repository;

@Repository
public class FileFolderInfoDao extends BaseDaoImpl<FileFolderInfo, String> {

    public boolean isExistFolder(String parentFolderId, String folderName){
        return NumberBaseOpt.castObjectToInteger(
                DatabaseOptUtils.getScalarObjectQuery(this,
              "select count(1) from f_file_folder_info where parent_folder = ? and folder_name = ?",
            new Object[]{parentFolderId, folderName}), 0) > 0;
    }

}
