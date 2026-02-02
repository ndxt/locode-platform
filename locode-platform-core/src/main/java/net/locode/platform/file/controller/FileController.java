package net.locode.platform.file.controller;

import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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
    private static final Logger logger = LoggerFactory.getLogger(FileController.class);

    @Autowired
    private FileManager fileManager;

    @Operation(summary = "创建文件库")
    @PostMapping("/library")
    @WrapUpResponseBody
    public FileLibraryInfo createFileLibrary(
            @Parameter(description = "文件库信息", required = true) @RequestBody FileLibraryInfo fileLibraryInfo,
            HttpServletRequest request) {
        if(StringUtils.isBlank(fileLibraryInfo.getTopUnit())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "请指定文件库所属租户！");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertTenantAdmin(fileLibraryInfo.getTopUnit(), currentUser.getUserCode());
        if(StringUtils.isBlank(fileLibraryInfo.getLibraryId())){
            fileLibraryInfo.setLibraryId(UuidOpt.getUuidAsString32());
        } else if(fileManager.getFileLibraryInfoById(fileLibraryInfo.getLibraryId()) != null){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "文件库ID已存在！");
        }
        fileLibraryInfo.setCreator(currentUser.getUserCode());
        fileLibraryInfo.setLastUpdator(currentUser.getUserCode());
        if(fileLibraryInfo.getIsDeleted() == null){
            fileLibraryInfo.setIsDeleted(Boolean.FALSE);
        }
        fileManager.createFileLibraryInfo(fileLibraryInfo);
        return fileLibraryInfo;
    }

    @Operation(summary = "修改文件库")
    @PutMapping("/library")
    @WrapUpResponseBody
    public FileLibraryInfo updateFileLibrary(
            @Parameter(description = "文件库信息", required = true) @RequestBody FileLibraryInfo fileLibraryInfo,
            HttpServletRequest request) {
        if(StringUtils.isBlank(fileLibraryInfo.getLibraryId())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "请指定文件库ID！");
        }
        FileLibraryInfo dbLibrary = fileManager.getFileLibraryInfoById(fileLibraryInfo.getLibraryId());
        if(dbLibrary == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "文件库不存在！");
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
        fileManager.updateFileLibraryInfo(dbLibrary);
        return dbLibrary;
    }

    @Operation(summary = "删除文件库")
    @DeleteMapping("/library/{libraryId}")
    @WrapUpResponseBody
    public ResponseData deleteFileLibrary(
            @Parameter(description = "文件库ID", required = true) @PathVariable String libraryId,
            HttpServletRequest request) {
        FileLibraryInfo fileLibraryInfo = fileManager.getFileLibraryInfoById(libraryId);
        if(fileLibraryInfo == null){
            return ResponseData.makeSuccessResponse();
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        SecurityMetadata.assertTenantAdmin(fileLibraryInfo.getTopUnit(), currentUser.getUserCode());
        fileManager.deleteFileLibrary(libraryId);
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
        return fileManager.listAccessibleLibraries(topUnit, currentUser, libraryType);
    }

    @Operation(summary = "查询单个文件库")
    @GetMapping("/library/{libraryId}")
    @WrapUpResponseBody
    public FileLibraryInfo getFileLibrary(
            @Parameter(description = "文件库ID", required = true) @PathVariable String libraryId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        FileLibraryInfo libraryInfo = fileManager.getFileLibraryInfoById(libraryId);
        if(libraryInfo == null || Boolean.TRUE.equals(libraryInfo.getIsDeleted())){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "文件库不存在！");
        }
        if(!fileManager.checkWebAccessLibraryPower(currentUser, libraryInfo)){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, "用户没有权限访问文件库！");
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
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "请指定父文件夹！");
        }
        if(StringUtils.isBlank(fileFolderInfo.getFolderName())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "请指定文件夹名称！");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        FileFolderInfo parentFolder = fileManager.getFileFolderInfoById(fileFolderInfo.getParentFolder());
        if(parentFolder == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "父文件夹不存在！");
        }
        if(!fileManager.checkWebAccessFolderPower(currentUser, parentFolder, "W")){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, "用户没有权限创建文件夹！");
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
        fileManager.saveFileFolderInfo(fileFolderInfo);
        return fileFolderInfo;
    }

    @Operation(summary = "修改文件夹")
    @PutMapping("/folder")
    @WrapUpResponseBody
    public FileFolderInfo updateFileFolder(
            @Parameter(description = "文件夹信息", required = true) @RequestBody FileFolderInfo fileFolderInfo,
            HttpServletRequest request) {
        if(StringUtils.isBlank(fileFolderInfo.getFolderId())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "请指定文件夹ID！");
        }
        FileFolderInfo dbFolder = fileManager.getFileFolderInfoById(fileFolderInfo.getFolderId());
        if(dbFolder == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "文件夹不存在！");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        if(!fileManager.checkWebAccessFolderPower(currentUser, dbFolder, "W")){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, "用户没有权限修改文件夹！");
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
        fileManager.updateFileFolderInfo(dbFolder);
        return dbFolder;
    }

    @Operation(summary = "删除文件夹")
    @DeleteMapping("/folder/{folderId}")
    @WrapUpResponseBody
    public ResponseData deleteFileFolder(
            @Parameter(description = "文件夹ID", required = true) @PathVariable String folderId,
            HttpServletRequest request) {
        FileFolderInfo folderInfo = fileManager.getFileFolderInfoById(folderId);
        if(folderInfo == null){
            return ResponseData.makeSuccessResponse();
        }
        if(StringUtils.equals("/", folderInfo.getParentFolder())){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, "不允许直接删除根目录！");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        if(!fileManager.checkWebAccessFolderPower(currentUser, folderInfo, "W")){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, "用户没有权限删除文件夹！");
        }
        fileManager.deleteFileFolder(folderId);
        return ResponseData.makeSuccessResponse();
    }

    @Operation(summary = "查询子文件夹")
    @GetMapping("/folder/{folderId}/sub")
    @WrapUpResponseBody
    public List<FileFolderInfo> listSubFolders(
            @Parameter(description = "文件夹ID", required = true) @PathVariable String folderId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        FileFolderInfo folderInfo = fileManager.getFileFolderInfoById(folderId);
        if(folderInfo == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "文件夹不存在！");
        }
        if(!fileManager.checkWebAccessFolderPower(currentUser, folderInfo, "R")){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, "用户没有权限访问文件夹！");
        }
        return fileManager.listSubFoldersByFolderId(folderId);
    }

    @Operation(summary = "查询文件夹中文件")
    @GetMapping("/folder/{folderId}/files")
    @WrapUpResponseBody
    public List<FileInfo> listFolderFiles(
            @Parameter(description = "文件夹ID", required = true) @PathVariable String folderId,
            HttpServletRequest request) {
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        FileFolderInfo folderInfo = fileManager.getFileFolderInfoById(folderId);
        if(folderInfo == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "文件夹不存在！");
        }
        if(!fileManager.checkWebAccessFolderPower(currentUser, folderInfo, "R")){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, "用户没有权限访问文件夹！");
        }
        return fileManager.listFilesByFolderId(folderId);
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
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "文件不存在！");
        }
        fileManager.checkWebAccessFilePower(currentUser, fileInfo);
        return fileInfo;
    }

    @Operation(summary = "修改文件信息")
    @PutMapping("/file")
    @WrapUpResponseBody
    public FileInfo updateFileInfo(
            @Parameter(description = "文件信息", required = true) @RequestBody FileInfo fileInfo,
            HttpServletRequest request) {
        if(StringUtils.isBlank(fileInfo.getFileId())){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "请指定文件ID！");
        }
        UserInfo currentUser = SessionDataUtils.assertGetSessionUser(request);
        FileInfo dbFileInfo = fileManager.getFileInfoById(fileInfo.getFileId());
        if(dbFileInfo == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "文件不存在！");
        }
        FileFolderInfo folderInfo = fileManager.getFileFolderInfoById(dbFileInfo.getFolderId());
        if(folderInfo == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "文件夹不存在！");
        }
        if(!fileManager.checkWebAccessFolderPower(currentUser, folderInfo, "W")){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, "用户没有权限修改文件！");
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
        if(StringUtils.isNotBlank(fileInfo.getFolderId())
                && !StringUtils.equals(fileInfo.getFolderId(), dbFileInfo.getFolderId())){
            FileFolderInfo targetFolder = fileManager.getFileFolderInfoById(fileInfo.getFolderId());
            if(targetFolder == null){
                throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "目标文件夹不存在！");
            }
            if(!fileManager.checkWebAccessFolderPower(currentUser, targetFolder, "W")){
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN, "用户没有权限移动文件！");
            }
            dbFileInfo.setFolderId(targetFolder.getFolderId());
            dbFileInfo.setLibraryId(targetFolder.getLibraryId());
            FileLibraryInfo targetLibrary = fileManager.getFileLibraryInfoById(targetFolder.getLibraryId());
            if(targetLibrary != null){
                dbFileInfo.setTopUnit(targetLibrary.getTopUnit());
            }
        }
        fileManager.updateFileInfo(dbFileInfo);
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
        FileFolderInfo folderInfo = fileManager.getFileFolderInfoById(fileInfo.getFolderId());
        if(folderInfo == null){
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "文件夹不存在！");
        }
        if(!fileManager.checkWebAccessFolderPower(currentUser, folderInfo, "W")){
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, "用户没有权限删除文件！");
        }
        fileManager.deleteFile(fileId);
        return ResponseData.makeSuccessResponse();
    }
}
