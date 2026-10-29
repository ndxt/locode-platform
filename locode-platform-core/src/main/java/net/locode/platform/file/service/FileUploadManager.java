package net.locode.platform.file.service;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.system.po.UserInfo;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Path;

/** 普通上传、秒传及 ZIP 批量上传共用的上传服务。 */
public interface FileUploadManager {
    String prepareFile(FileInfo fileInfo, Path temporaryFile, String message) throws IOException;

    void savePreparedFile(FileLibraryInfo library, FileInfo fileInfo, Path temporaryFile) throws IOException;

    /** 保存已确认存在的文件内容引用，沿用普通库去重及独立库新身份规则。 */
    String saveExistingFile(FileLibraryInfo library, FileInfo fileInfo, FileStoreInfo store);

    JSONObject uploadedFileInfo(FileInfo fileInfo);

    /** 整批预检后导入；任一文件保存失败时回滚本批目录和文件元数据。 */
    JSONObject importZip(MultipartFile archive, String folderId, UserInfo user,
                         String libraryId, String applicationId, String topUnit) throws IOException;
}
