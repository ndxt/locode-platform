package net.locode.platform.file.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.NumberBaseOpt;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.utils.FileVersionOrder;
import org.springframework.stereotype.Repository;

import java.util.*;
import java.util.stream.Collectors;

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
        Map<String, Object> fields = new LinkedHashMap<>();
        fields.put("file_md5", fileInfo.getFileMd5());
        fields.put("file_name", fileInfo.getFileName());
        fields.put("library_id", fileInfo.getLibraryId());
        fields.put("top_unit", fileInfo.getTopUnit());
        fields.put("folder_id", fileInfo.getFolderId());
        fields.put("file_owner", fileInfo.getFileOwner());
        StringJoiner filter = new StringJoiner(" AND ", " WHERE ", "");
        List<Object> values = new ArrayList<>();
        fields.forEach((column, value) -> {
            filter.add(column + (value == null ? " IS NULL" : " = ?"));
            if (value != null) values.add(value);
        });
        List<FileInfo> files = listObjectsByFilter(filter.toString(), values.toArray());
        return files.isEmpty() ? null : files.get(0);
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

    public FileInfo getLaseVersionFile(String libraryId, String folderId, String fileName) {
        return listFileVersions(libraryId, folderId, fileName).stream()
                .min(FileVersionOrder.LATEST_FIRST)
                .orElse(null);
    }

    public List<FileInfo> listFileVersions(String libraryId, String folderId, String fileName) {
        return listObjectsByProperties(
                Map.of("libraryId", libraryId, "folderId", folderId, "fileName", fileName)).stream()
                .filter(file -> fileName.equals(file.getFileName()))
                .toList();
    }

    /**
     * 统计指定文件夹集合中的文件数量和总大小
     * @param folderIds 文件夹ID集合
     * @return JSONObject 含 fileCount（文件数量）和 totalSize（文件总大小）
     */
    public JSONObject calcFileSizeByFolderIds(Collection<String> folderIds) {
        if (folderIds == null || folderIds.isEmpty()) {
            return emptyStatistics();
        }
        String placeholders = folderIds.stream().map(id -> "?").collect(Collectors.joining(","));
        String sql = "select count(*) as fileCount, coalesce(sum(file_size), 0) as totalSize" +
                " from F_file_info where folder_id in (" + placeholders + ")";
        JSONObject row = DatabaseOptUtils.getObjectBySqlAsJson(this, sql, folderIds.toArray());
        return row == null ? emptyStatistics() : row;
    }

    /**
     * 统计指定文件库中的文件数量和总大小
     * @param libraryId 文件库ID
     * @return JSONObject 含 fileCount（文件数量）和 totalSize（文件总大小）
     */
    public JSONObject calcFileSizeByLibraryId(String libraryId) {
        String sql = "select count(*) as fileCount, coalesce(sum(file_size), 0) as totalSize" +
                " from F_file_info where library_id = ?";
        JSONObject row = DatabaseOptUtils.getObjectBySqlAsJson(this, sql, new Object[]{libraryId});
        return row == null ? emptyStatistics() : row;
    }

    /**
     * 统计指定应用关联文件的数量和总大小
     * @param applicationId 应用ID
     * @return JSONObject 含 fileCount（文件数量）和 totalSize（文件总大小）
     */
    public JSONObject calcFileSizeByApplicationId(String applicationId) {
        String sql = "select count(*) as fileCount, coalesce(sum(file_size), 0) as totalSize" +
                " from F_file_info where application_id = ?";
        JSONObject row = DatabaseOptUtils.getObjectBySqlAsJson(this, sql, new Object[]{applicationId});
        return row == null ? emptyStatistics() : row;
    }

    private JSONObject emptyStatistics() {
        JSONObject result = new JSONObject();
        result.put("fileCount", 0L);
        result.put("totalSize", 0L);
        return result;
    }

    /**
     * 统计租户所有文件占用的总空间大小（字节）
     * @param topUnit 租户代码
     * @return 文件总大小（字节），无文件时返回 0
     */
    public long calcTenantFileSpace(String topUnit) {
        return NumberBaseOpt.castObjectToLong(
                DatabaseOptUtils.getScalarObjectQuery(this,
                        "select coalesce(sum(file_size), 0) as totalSize from F_file_info where top_unit = ?",
                        new Object[]{topUnit}), 0L);
    }
}
