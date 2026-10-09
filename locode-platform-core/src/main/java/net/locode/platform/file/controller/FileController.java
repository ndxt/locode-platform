package net.locode.platform.file.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.service.ApplicationManager;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.logbook.RecordOperationLog;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 维护 文件库 和 文件目录
 * @author codefan@sina.com
 */
@Controller
@RequestMapping("/file/info")
@Tag(name = "文件库、文件目录维护", description = "文件库、文件目录维护")
public class FileController extends BaseController {
    //private static final Logger logger = LoggerFactory.getLogger(FileController.class);

    @Autowired
    private FileManager fileManager;

    @Autowired
    private FileLibraryManager fileLibraryManager;

    @Autowired
    private ApplicationManager applicationManager;

    @Operation(summary = "创建文件库")
    @PostMapping("/library")
    @WrapUpResponseBody
    @RecordOperationLog(content = "创建文件库：{fileLibraryInfo.libraryName}", module = "file", method = "create", topUnit = "fileLibraryInfo.topUnit")
    public FileLibraryInfo createFileLibrary(
            @Parameter(description = "文件库信息", required = true) @RequestBody FileLibraryInfo fileLibraryInfo,
            HttpServletRequest request) {
        if(StringUtils.isBlank(fileLibraryInfo.getTopUnit())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_library_topunit_required"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertTenantAdmin(fileLibraryInfo.getTopUnit(), currentUser.getUserCode());
        if(StringUtils.isBlank(fileLibraryInfo.getLibraryId())){
            fileLibraryInfo.setLibraryId(UuidOpt.getUuidAsString32());
        } else if(fileLibraryManager.getFileLibraryInfoById(fileLibraryInfo.getLibraryId()) != null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_library_id_exists"));
        }
        fileLibraryInfo.setCreator(currentUser.getUserCode());
        fileLibraryInfo.setLastUpdator(currentUser.getUserCode());
        if(fileLibraryInfo.getIsDeleted() == null){
            fileLibraryInfo.setIsDeleted(Boolean.FALSE);
        }
        fileLibraryManager.createFileLibraryInfo(fileLibraryInfo);
        return fileLibraryInfo;
    }

    @Operation(summary = "修改文件库")
    @PutMapping("/library")
    @WrapUpResponseBody
    @RecordOperationLog(content = "修改文件库：{fileLibraryInfo.libraryName}", module = "file", method = "update", topUnit = "fileLibraryInfo.topUnit")
    public FileLibraryInfo updateFileLibrary(
            @Parameter(description = "文件库信息", required = true) @RequestBody FileLibraryInfo fileLibraryInfo,
            HttpServletRequest request) {
        if(StringUtils.isBlank(fileLibraryInfo.getLibraryId())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_library_id_required"));
        }
        FileLibraryInfo dbLibrary = fileLibraryManager.getFileLibraryInfoById(fileLibraryInfo.getLibraryId());
        if(dbLibrary == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.file_library_not_found"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertTenantAdmin(dbLibrary.getTopUnit(), currentUser.getUserCode());
        if(StringUtils.isNotBlank(fileLibraryInfo.getLibraryName())){
            dbLibrary.setLibraryName(fileLibraryInfo.getLibraryName());
        }
        if(StringUtils.isNotBlank(fileLibraryInfo.getLibraryType())){
            dbLibrary.setLibraryType(fileLibraryInfo.getLibraryType());
        }
        if(StringUtils.isNotBlank(fileLibraryInfo.getOwnUnit())){
            dbLibrary.setOwnUnit(fileLibraryInfo.getOwnUnit());
        }
        if(StringUtils.isNotBlank(fileLibraryInfo.getOwnUser())){
            dbLibrary.setOwnUser(fileLibraryInfo.getOwnUser());
        }
        if(fileLibraryInfo.getIsDeleted() != null){
            dbLibrary.setIsDeleted(fileLibraryInfo.getIsDeleted());
        }
        dbLibrary.setLastUpdator(currentUser.getUserCode());
        fileLibraryManager.updateFileLibraryInfo(dbLibrary);
        return dbLibrary;
    }

    @Operation(summary = "删除文件库")
    @DeleteMapping("/library/{libraryId}")
    @WrapUpResponseBody
    public ResponseData deleteFileLibrary(
            @Parameter(description = "文件库ID", required = true) @PathVariable String libraryId,
            HttpServletRequest request) {
        FileLibraryInfo fileLibraryInfo = fileLibraryManager.getFileLibraryInfoById(libraryId);
        if(fileLibraryInfo == null){
            return ResponseData.makeSuccessResponse();
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertTenantAdmin(fileLibraryInfo.getTopUnit(), currentUser.getUserCode());
        fileLibraryManager.deleteFileLibrary(libraryId);
        OperationLogCenter.log(OperationLog.create()
            .module("file").method("delete")
            .user(currentUser.getUserCode())
            .topUnit(fileLibraryInfo.getTopUnit())
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除文件库：" + fileLibraryInfo.getLibraryName() + "(" + libraryId + ")"));
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "查询可访问的文件库")
    @GetMapping("/library")
    @WrapUpResponseBody
    public List<FileLibraryInfo> listAccessibleLibraries(
            @Parameter(description = "租户ID", required = true) @RequestParam String topUnit,
            @Parameter(description = "库类型") @RequestParam(required = false) String libraryType,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertTenantUser(topUnit, currentUser.getUserCode());
        return fileLibraryManager.listAccessibleLibraries(topUnit, currentUser, libraryType);
    }

    @Operation(summary = "查询单个文件库")
    @GetMapping("/library/{libraryId}")
    @WrapUpResponseBody
    public FileLibraryInfo getFileLibrary(
            @Parameter(description = "文件库ID", required = true) @PathVariable String libraryId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        FileLibraryInfo libraryInfo = fileLibraryManager.getFileLibraryInfoById(libraryId);
        if(libraryInfo == null || Boolean.TRUE.equals(libraryInfo.getIsDeleted())){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.file_library_not_found"));
        }
        if(!fileLibraryManager.checkWebAccessLibraryPower(currentUser, libraryInfo)){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_library_access_denied"));
        }
        return libraryInfo;
    }

    @Operation(summary = "新增文件夹")
    @PostMapping("/folder")
    @WrapUpResponseBody
    public FileFolderInfo createFileFolder(
            @Parameter(description = "文件夹信息", required = true) @RequestBody FileFolderInfo fileFolderInfo,
            HttpServletRequest request) {
        if(StringUtils.isBlank(fileFolderInfo.getParentFolder())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_folder_parent_required"));
        }
        if(StringUtils.isBlank(fileFolderInfo.getFolderName())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_folder_name_required"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        FileFolderInfo parentFolder = fileLibraryManager.getFileFolderInfoById(fileFolderInfo.getParentFolder());
        if(parentFolder == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.file_folder_parent_not_found"));
        }
        if(!canManageFolder(currentUser, parentFolder)){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_folder_create_denied"));
        }
        if(StringUtils.isBlank(fileFolderInfo.getFolderId())){
            fileFolderInfo.setFolderId(UuidOpt.getUuidAsString22());
        }
        if(StringUtils.isBlank(fileFolderInfo.getReadPower())){
            fileFolderInfo.setReadPower("T");
        }
        if(StringUtils.isBlank(fileFolderInfo.getWritePower())){
            fileFolderInfo.setWritePower("W");
        }
        fileFolderInfo.setLibraryId(parentFolder.getLibraryId());
        fileFolderInfo.setCreator(currentUser.getUserCode());
        fileFolderInfo.setLastUpdator(currentUser.getUserCode());
        fileLibraryManager.saveFileFolderInfo(fileFolderInfo);
        FileLibraryInfo libraryInfo = fileLibraryManager.getFileLibraryInfoById(parentFolder.getLibraryId());
        String topUnit = libraryInfo != null ? libraryInfo.getTopUnit() : null;
        OperationLogCenter.log(OperationLog.create()
            .module("file").method("create")
            .user(currentUser.getUserCode())
            .topUnit(topUnit).loginIp(WebOptUtils.getRequestAddr(request))
            .content("创建文件夹：" + fileFolderInfo.getFolderName()));
        return fileFolderInfo;
    }

    @Operation(summary = "修改文件夹")
    @PutMapping("/folder")
    @WrapUpResponseBody
    public FileFolderInfo updateFileFolder(
            @Parameter(description = "文件夹信息", required = true) @RequestBody FileFolderInfo fileFolderInfo,
            HttpServletRequest request) {
        if(StringUtils.isBlank(fileFolderInfo.getFolderId())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_folder_id_required"));
        }
        FileFolderInfo dbFolder = fileLibraryManager.getFileFolderInfoById(fileFolderInfo.getFolderId());
        if(dbFolder == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.file_folder_not_found"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        if(!canManageFolder(currentUser, dbFolder)){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_folder_modify_denied"));
        }
        if(StringUtils.isNotBlank(fileFolderInfo.getFolderName())){
            dbFolder.setFolderName(fileFolderInfo.getFolderName());
        }
        if(StringUtils.isNotBlank(fileFolderInfo.getReadPower())){
            dbFolder.setReadPower(fileFolderInfo.getReadPower());
        }
        if(StringUtils.isNotBlank(fileFolderInfo.getWritePower())){
            dbFolder.setWritePower(fileFolderInfo.getWritePower());
        }
        dbFolder.setLastUpdator(currentUser.getUserCode());
        fileLibraryManager.updateFileFolderInfo(dbFolder);
        FileLibraryInfo libraryInfo = fileLibraryManager.getFileLibraryInfoById(dbFolder.getLibraryId());
        String topUnit = libraryInfo != null ? libraryInfo.getTopUnit() : null;
        OperationLogCenter.log(OperationLog.create()
            .module("file").method("update")
            .user(currentUser.getUserCode())
            .topUnit(topUnit).loginIp(WebOptUtils.getRequestAddr(request))
            .content("修改文件夹：" + dbFolder.getFolderName()));
        return dbFolder;
    }

    @Operation(summary = "删除文件夹")
    @DeleteMapping("/folder/{folderId}")
    @WrapUpResponseBody
    public ResponseData deleteFileFolder(
            @Parameter(description = "文件夹ID", required = true) @PathVariable String folderId,
            HttpServletRequest request) {
        FileFolderInfo folderInfo = fileLibraryManager.getFileFolderInfoById(folderId);
        if(folderInfo == null){
            return ResponseData.makeSuccessResponse();
        }
        if(Strings.CS.equals("/", folderInfo.getParentFolder())){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_folder_delete_root_denied"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        if(!canManageFolder(currentUser, folderInfo)){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_folder_delete_denied"));
        }
        fileLibraryManager.deleteFileFolder(folderId);
        FileLibraryInfo libraryInfo = fileLibraryManager.getFileLibraryInfoById(folderInfo.getLibraryId());
        OperationLogCenter.log(OperationLog.create()
            .module("file").method("delete")
            .user(currentUser.getUserCode())
            .topUnit(libraryInfo != null ? libraryInfo.getTopUnit() : null)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除文件夹：" + folderInfo.getFolderName() + "(" + folderId + ")"));
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "查询子文件夹")
    @GetMapping("/folder/{folderId}/sub")
    @WrapUpResponseBody
    public List<FileFolderInfo> listSubFolders(
            @Parameter(description = "文件夹ID", required = true) @PathVariable String folderId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        FileFolderInfo folderInfo = fileLibraryManager.getFileFolderInfoById(folderId);
        if(folderInfo == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.file_folder_not_found"));
        }
        if(!fileLibraryManager.checkWebAccessFolderPower(currentUser, folderInfo, "R")){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_folder_access_denied"));
        }
        return fileLibraryManager.listSubFoldersByFolderId(folderId);
    }

    @Operation(summary = "查询文件夹中文件")
    @GetMapping("/folder/{folderId}/files")
    @WrapUpResponseBody
    public List<FileInfo> listFolderFiles(
            @Parameter(description = "文件夹ID", required = true) @PathVariable String folderId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        FileFolderInfo folderInfo = fileLibraryManager.getFileFolderInfoById(folderId);
        if(folderInfo == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.file_folder_not_found"));
        }
        if(!fileLibraryManager.checkWebAccessFolderPower(currentUser, folderInfo, "R")){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_folder_access_denied"));
        }
        return fileLibraryManager.listFilesByFolderId(folderId);
    }

    @Operation(summary = "查询文件信息")
    @GetMapping("/file/{fileId}")
    @WrapUpResponseBody
    public FileInfo getFileInfo(
            @Parameter(description = "文件ID", required = true) @PathVariable String fileId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        FileInfo fileInfo = fileManager.getFileInfoById(fileId);
        if(fileInfo == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.file_info_not_found"));
        }
        fileLibraryManager.checkWebAccessFilePower(currentUser, fileInfo);
        return fileInfo;
    }

    @Operation(summary = "修改文件信息")
    @PutMapping("/file")
    @WrapUpResponseBody
    public FileInfo updateFileInfo(
            @Parameter(description = "文件信息", required = true) @RequestBody FileInfo fileInfo,
            HttpServletRequest request) {
        if(StringUtils.isBlank(fileInfo.getFileId())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_id_required"));
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        FileInfo dbFileInfo = fileManager.getFileInfoById(fileInfo.getFileId());
        if(dbFileInfo == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.file_info_not_found"));
        }
        FileFolderInfo folderInfo = fileLibraryManager.getFileFolderInfoById(dbFileInfo.getFolderId());
        if(folderInfo == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.file_folder_not_found"));
        }
        if(!fileLibraryManager.checkWebAccessFolderPower(currentUser, folderInfo, "W")){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_modify_denied"));
        }
        FileLibraryInfo sourceLibrary = fileLibraryManager.getFileLibraryInfoById(folderInfo.getLibraryId());
        boolean standaloneSource = fileLibraryManager.isStandaloneFileLibrary(sourceLibrary);
        if (standaloneSource && !fileLibraryManager.checkWebManageLibraryPower(currentUser, sourceLibrary)) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_modify_denied"));
        }
        FileFolderInfo targetFolder = null;
        FileLibraryInfo targetLibrary = null;
        if (StringUtils.isNotBlank(fileInfo.getFolderId())
                && !Strings.CS.equals(fileInfo.getFolderId(), dbFileInfo.getFolderId())) {
            targetFolder = fileLibraryManager.getFileFolderInfoById(fileInfo.getFolderId());
            if (targetFolder == null) {
                throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.file_folder_target_not_found"));
            }
            targetLibrary = fileLibraryManager.getFileLibraryInfoById(targetFolder.getLibraryId());
            boolean standaloneTarget = fileLibraryManager.isStandaloneFileLibrary(targetLibrary);
            if (!fileLibraryManager.checkWebAccessFolderPower(currentUser, targetFolder, "W")
                    || (standaloneTarget && !fileLibraryManager.checkWebManageLibraryPower(currentUser, targetLibrary))
                    || ((standaloneSource || standaloneTarget) && (sourceLibrary == null || targetLibrary == null
                        || !Strings.CS.equals(sourceLibrary.getTopUnit(), targetLibrary.getTopUnit())))) {
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_move_denied"));
            }
        }
        if(StringUtils.isNotBlank(fileInfo.getFileName())){
            dbFileInfo.setFileName(fileInfo.getFileName());
        }
        if(StringUtils.isNotBlank(fileInfo.getFileDesc())){
            dbFileInfo.setFileDesc(fileInfo.getFileDesc());
        }
        if(StringUtils.isNotBlank(fileInfo.getFileCatalog())){
            dbFileInfo.setFileCatalog(fileInfo.getFileCatalog());
        }
        if(StringUtils.isNotBlank(fileInfo.getApplicationId())){
            dbFileInfo.setApplicationId(fileInfo.getApplicationId());
        }
        if(StringUtils.isNotBlank(fileInfo.getModuleId())){
            dbFileInfo.setModuleId(fileInfo.getModuleId());
        }
        if(StringUtils.isNotBlank(fileInfo.getOptTag())){
            dbFileInfo.setOptTag(fileInfo.getOptTag());
        }
        if(StringUtils.isNotBlank(fileInfo.getFileOwner())){
            dbFileInfo.setFileOwner(fileInfo.getFileOwner());
        }
        if(StringUtils.isNotBlank(fileInfo.getFileUnit())){
            dbFileInfo.setFileUnit(fileInfo.getFileUnit());
        }
        if(targetFolder != null){
            dbFileInfo.setFolderId(targetFolder.getFolderId());
            dbFileInfo.setLibraryId(targetFolder.getLibraryId());
            if(targetLibrary != null){
                dbFileInfo.setTopUnit(targetLibrary.getTopUnit());
            }
        }
        fileManager.updateFileInfo(dbFileInfo);
        FileLibraryInfo libraryInfo = fileLibraryManager.getFileLibraryInfoById(dbFileInfo.getLibraryId());
        String topUnit = libraryInfo != null ? libraryInfo.getTopUnit() : null;
        OperationLogCenter.log(OperationLog.create()
            .module("file").method("update")
            .user(currentUser.getUserCode())
            .topUnit(topUnit).loginIp(WebOptUtils.getRequestAddr(request))
            .content("修改文件信息：" + dbFileInfo.getFileName()));
        return dbFileInfo;
    }

    @Operation(summary = "删除文件")
    @DeleteMapping("/file/{fileId}")
    @WrapUpResponseBody
    public ResponseData deleteFile(
            @Parameter(description = "文件ID", required = true) @PathVariable String fileId,
            HttpServletRequest request) {
        FileInfo fileInfo = fileManager.getFileInfoById(fileId);
        if(fileInfo == null){
            return ResponseData.makeSuccessResponse();
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        FileFolderInfo folderInfo = fileLibraryManager.getFileFolderInfoById(fileInfo.getFolderId());
        if(folderInfo == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.file_folder_not_found"));
        }
        FileLibraryInfo libraryInfo = fileLibraryManager.getFileLibraryInfoById(folderInfo.getLibraryId());
        boolean canDelete = fileLibraryManager.isStandaloneFileLibrary(libraryInfo)
                ? fileLibraryManager.checkWebManageLibraryPower(currentUser, libraryInfo)
                : fileLibraryManager.checkWebAccessFolderPower(currentUser, folderInfo, "W");
        if(!canDelete){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_delete_denied"));
        }
        fileManager.deleteFile(fileId);
        OperationLogCenter.log(OperationLog.create()
            .module("file").method("delete")
            .user(currentUser.getUserCode())
            .topUnit(libraryInfo != null ? libraryInfo.getTopUnit() : null)
            .loginIp(WebOptUtils.getRequestAddr(request))
            .content("删除文件：" + fileInfo.getFileName() + "(" + fileId + ")"));
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "统计文件库文件大小", description = "统计指定文件库中所有文件的数量和总大小，返回 fileCount（文件数量）和 totalSize（文件总大小，字节）")
    @GetMapping("/stat/library/{libraryId}")
    @WrapUpResponseBody
    public JSONObject calcLibraryFileSize(
            @Parameter(description = "文件库ID", required = true) @PathVariable String libraryId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        FileLibraryInfo libraryInfo = fileLibraryManager.getFileLibraryInfoById(libraryId);
        if (libraryInfo == null || Boolean.TRUE.equals(libraryInfo.getIsDeleted())) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.file_library_not_found"));
        }
        SecurityMetadata.assertTenantUser(libraryInfo.getTopUnit(), currentUser.getUserCode());
        return fileLibraryManager.calcLibraryFileSize(libraryId);
    }

    @Operation(summary = "统计文件夹文件大小", description = "统计指定文件夹中所有文件的数量和总大小（包含子文件夹），返回 fileCount（文件数量）和 totalSize（文件总大小，字节）")
    @GetMapping("/stat/folder/{folderId}")
    @WrapUpResponseBody
    public JSONObject calcFolderFileSize(
            @Parameter(description = "文件夹ID", required = true) @PathVariable String folderId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        FileFolderInfo folderInfo = fileLibraryManager.getFileFolderInfoById(folderId);
        if (folderInfo == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.file_folder_not_found"));
        }
        FileLibraryInfo libraryInfo = fileLibraryManager.getFileLibraryInfoById(folderInfo.getLibraryId());
        SecurityMetadata.assertTenantUser(libraryInfo.getTopUnit(), currentUser.getUserCode());
        return fileLibraryManager.calcFolderFileSize(folderId);
    }

    @Operation(summary = "统计应用文件大小", description = "统计指定应用关联的所有文件的数量和总大小，返回 fileCount（文件数量）和 totalSize（文件总大小，字节）")
    @GetMapping("/stat/application/{applicationId}")
    @WrapUpResponseBody
    public JSONObject calcApplicationFileSize(
            @Parameter(description = "应用ID", required = true) @PathVariable String applicationId,
            HttpServletRequest request) {
        ApplicationInfo applicationInfo = applicationManager.getAppRunningInfoById(applicationId);
        if (applicationInfo == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, I18nSupport.getMessage("error.604.application_not_found"));
        }
        SecurityMetadata.assertAdminOrDeveloper(applicationInfo.getTopUnit(), applicationId,
                SessionDataUtils.assertGetSessionUserCode(request));
        return fileLibraryManager.calcApplicationFileSize(applicationId);
    }
    private boolean canManageFolder(UserInfo user, FileFolderInfo folder) {
        FileLibraryInfo library = fileLibraryManager.getFileLibraryInfoById(folder.getLibraryId());
        // Isolated libraries separate upload access from directory administration.
        // Application and tenant libraries retain their existing write contract.
        return fileLibraryManager.isStandaloneFileLibrary(library)
                ? fileLibraryManager.checkWebManageLibraryPower(user, library)
                : fileLibraryManager.checkWebAccessFolderPower(user, folder, "W");
    }

}
