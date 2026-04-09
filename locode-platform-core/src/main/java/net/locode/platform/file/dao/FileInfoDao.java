package net.locode.platform.file.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import net.locode.platform.file.po.FileInfo;
import org.springframework.stereotype.Repository;

import java.util.List;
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
                "folderId", fileInfo.getFolderId(),
                "fileOwner", fileInfo.getFileOwner()
                )
        );
    }
    //根据library_id = ? AND file_catalog IN ('A', 'B')进行查找
    /**
     * 根据 library_id 查找文件分类为 'A' 或 'B' 的文件信息
     *
     * @param libraryId 图书馆ID
     * @return 符合条件的文件信息列表
     */
    public List<FileInfo> listFilesByLibraryAndCatalogAB(String libraryId) {
        return super.listObjectsByFilter(
                " where library_id = ? AND file_catalog IN ('A', 'B')",
                new Object[]{libraryId});
    }

    public FileInfo getLaseVersionFile(String libraryId, String folderId, String fileName){
        List<FileInfo> fileInfoLis = this.listObjectsByProperties(
                Map.of(
                        "libraryId", libraryId,
                        "folderId", folderId,
                        "fileName", fileName,
                        GeneralJsonObjectDao.SELF_ORDER_BY, "create_time desc"
                )
        );
        if(fileInfoLis!=null && !fileInfoLis.isEmpty()){
            return fileInfoLis.get(0);
        }
        return null;
    }
}
