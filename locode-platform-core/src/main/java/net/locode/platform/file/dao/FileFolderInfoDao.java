package net.locode.platform.file.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.NumberBaseOpt;
import net.locode.platform.file.po.FileFolderInfo;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

@Repository
public class FileFolderInfoDao extends BaseDaoImpl<FileFolderInfo, String> {

    /**
     * 按编号读取并锁定文件夹，供事务中的目录操作使用。
     */
    public FileFolderInfo getFolderByIdForUpdate(String folderId) {
        List<FileFolderInfo> folders = listObjectsBySql(
            "select * from f_file_folder_info where folder_id = ? for update",
            new Object[]{folderId});
        return folders == null || folders.isEmpty() ? null : folders.get(0);
    }

    public boolean isExistFolder(String parentFolderId, String folderName){
        return NumberBaseOpt.castObjectToInteger(
                DatabaseOptUtils.getScalarObjectQuery(this,
              "select count(1) from f_file_folder_info where parent_folder = ? and folder_name = ?",
            new Object[]{parentFolderId, folderName}), 0) > 0;
    }
    public List<FileFolderInfo> listSubFolders(String parentFolderId) {
        // 获取直接子文件夹
        List<FileFolderInfo> directChildren = super.listObjectsByFilter(
                "where parent_folder = ?", new Object[]{parentFolderId});
        // 将直接子文件夹添加到结果集中
        List<FileFolderInfo> allSubFolders = new ArrayList<>(directChildren);
        // 递归获取所有后代文件夹
        for (FileFolderInfo childFolder : directChildren) {
            allSubFolders.addAll(listSubFolders(childFolder.getFolderId()));
        }

        return allSubFolders;
    }

    /**
     * 根据父文件夹ID集合批量查询直接子文件夹（用于逐层迭代的层级查询）
     * @param parentFolderIds 父文件夹ID集合
     * @return 直接子文件夹列表
     */
    public List<FileFolderInfo> listSubFoldersByParentIds(List<String> parentFolderIds) {
        if (parentFolderIds == null || parentFolderIds.isEmpty()) {
            return new ArrayList<>();
        }
        String placeholders = String.join(",", Collections.nCopies(parentFolderIds.size(), "?"));
        return super.listObjectsByFilter(
                " where parent_folder in (" + placeholders + ")", parentFolderIds.toArray());
    }

}
