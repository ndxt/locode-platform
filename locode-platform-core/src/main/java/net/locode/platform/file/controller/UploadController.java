package net.locode.platform.file.controller;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileIOOpt;
import com.centit.support.file.FileMD5Maker;
import com.centit.support.file.FileSystemOpt;
import com.centit.support.image.SvgUtils;
import com.centit.support.office.PdfUtil;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.certification.CertificateFilter;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.pm.service.DevelopTaskManager;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.ResponseBody;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.multipart.MultipartHttpServletRequest;
import org.springframework.web.multipart.MultipartResolver;
import org.springframework.web.multipart.support.StandardServletMultipartResolver;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.Map;

/**
 * 上传文件接口
 * @author codefan@sina.com
 */
@Controller
@RequestMapping("/file/upload")
@Tag(name = "文件断点上传，并且保存文件信息接口", description = "文件断点上传，并且保存文件信息接口")
public class UploadController extends BaseController {
    protected Logger logger = LoggerFactory.getLogger(UploadController.class);

    @Autowired
    protected FileStore fileStore;

    @Autowired
    protected FileManager fileManager;

    @Autowired
    private FileLibraryManager fileLibraryManager;

    @Autowired
    private DevelopTaskManager developTaskManager;

    /**
     * 判断文件是否存在，如果文件已经存在可以实现秒传
     * @param request fileStoreUrl token size
     * @return 是否存在
     */
    @Operation(summary = "检查文件是否存在")
    @RequestMapping(value = "/exists", method = RequestMethod.GET)
    @WrapUpResponseBody
    @CertificateFilter
    public boolean checkFileExists(HttpServletRequest request) {
        String fileMd5 = request.getParameter("fileMd5");
        if (StringUtils.isNotBlank(fileMd5)) {
            FileStoreInfo storeInfo = fileManager.getFileStoreInfoById(fileMd5);
            return storeInfo != null && fileStore.checkFile(storeInfo);
        }
        String fileId = request.getParameter("fileId");
        if (StringUtils.isNotBlank(fileId)) {
            FileInfo fileInfo = fileManager.getFileInfoById(fileId);
            if (fileInfo == null) {
                return false;
            }
            FileStoreInfo storeInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());
            if (storeInfo == null) {
                return false;
            }
            return fileStore.checkFile(storeInfo);
        }
        return false;
    }

    /**
     * 获取文件 断点位置，前端根据断点位置续传
     * @param request token size
     * @return 文件信息
     */
    @Operation(summary = "检查续传点，如果signal为continue请续传，如果为secondpass表示文件已存在需要调用秒传接口")
    @RequestMapping(value = "/range", method = {RequestMethod.GET})
    @WrapUpResponseBody
    @CertificateFilter
    public JSONObject checkFileRange(HttpServletRequest request) {
        String fileMd5 = request.getParameter("fileMd5");
        if (StringUtils.isNotBlank(fileMd5)) {
            FileStoreInfo storeInfo = fileManager.getFileStoreInfoById(fileMd5);
            if(storeInfo != null){
                return UploadDownloadUtils.makeRangeCheckJson(storeInfo.getFileSize(), storeInfo.getFileMd5(), true);
            }
        }
        Long fileSize = NumberBaseOpt.parseLong(
                WebOptUtils.getRequestFirstOneParameter(request, "size", "fileSize"), -1L);
        String tempFilePath = SystemTempFileUtils.getTempFilePath(fileMd5, fileSize);

        long tempFileSize = 0L;
        if (new File(tempFilePath).exists()) {//先查看临时目录是否存在文件
            tempFileSize = SystemTempFileUtils.checkTempFileSize(tempFilePath);
        }
        return UploadDownloadUtils.makeRangeCheckJson(tempFileSize, fileMd5, tempFileSize == fileSize);
    }

    private void checkUserUploadFilePower(FileLibraryInfo libraryInfo, FileInfo fileInfo, UserInfo userInfo){
        if (libraryInfo == null || Boolean.TRUE.equals(libraryInfo.getIsDeleted())
                || !Strings.CS.equals(libraryInfo.getTopUnit(), fileInfo.getTopUnit())
                || !Strings.CS.equals(libraryInfo.getLibraryId(), fileInfo.getLibraryId())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_upload_denied"));
        }
        if (StringUtils.isNotBlank(fileInfo.getFileId())) {
            FileInfo existing = fileManager.getFileInfoById(fileInfo.getFileId());
            if (existing == null || fileLibraryManager.isStandaloneFileLibrary(libraryInfo)
                    || !Strings.CS.equals(existing.getTopUnit(), libraryInfo.getTopUnit())
                    || !Strings.CS.equals(StringUtils.defaultIfBlank(existing.getLibraryId(), existing.getApplicationId()), libraryInfo.getLibraryId())
                    || !(Strings.CS.equals(existing.getFileOwner(), userInfo.getUserCode())
                        || fileLibraryManager.checkWebManageLibraryPower(userInfo, libraryInfo))) {
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_modify_denied"));
            }
            FileFolderInfo existingFolder = fileLibraryManager.getFileFolderInfoById(existing.getFolderId());
            if (existingFolder == null || !Strings.CS.equals(existingFolder.getLibraryId(), libraryInfo.getLibraryId())
                    || !fileLibraryManager.checkWebAccessFolderPower(userInfo, existingFolder, "W")) {
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_modify_denied"));
            }
        }
        // 检查租户文件空间是否充足，不足则抛出异常
        if (!fileLibraryManager.checkTenantFileSpace(fileInfo.getTopUnit())) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.tenant_file_space_not_enough", fileInfo.getTopUnit()));
        }
        // 保存文件信息，返回文件信息
        FileFolderInfo folderInfo = fileLibraryManager.getFileFolderInfoById(fileInfo.getFolderId());
        if(folderInfo == null){
            if(StringUtils.isBlank(fileInfo.getFolderPath())){
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_folder_required"));
            }
            if (fileLibraryManager.isStandaloneFileLibrary(libraryInfo)) {
                folderInfo = fileLibraryManager.getFileFolderByPath(libraryInfo, fileInfo.getFolderPath());
                if (folderInfo != null) {
                    if (!fileLibraryManager.checkWebAccessFolderPower(userInfo, folderInfo, "W")) {
                        throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_upload_denied"));
                    }
                    fileInfo.setFolderId(folderInfo.getFolderId());
                    return;
                }
                if (!fileLibraryManager.checkWebManageLibraryPower(userInfo, libraryInfo)) {
                    throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_folder_create_denied"));
                }
            }
            folderInfo = fileLibraryManager.getExistFolderByPath(libraryInfo, fileInfo.getFolderPath());
            if(!fileLibraryManager.checkWebAccessFolderPower(userInfo, folderInfo, "W")){
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_upload_denied"));
            }
            folderInfo = developTaskManager.getFolderByPathNoExistCreate(libraryInfo, fileInfo.getFolderPath());
            fileInfo.setFolderId(folderInfo.getFolderId());
        } else {
            if (!Strings.CS.equals(libraryInfo.getLibraryId(), folderInfo.getLibraryId())) {
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_upload_denied"));
            }
            if(!fileLibraryManager.checkWebAccessFolderPower(userInfo, folderInfo, "W")){
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN, I18nSupport.getMessage("error.403.file_upload_denied"));
            }
        }
    }

    private void saveUploadedFileInfo(FileLibraryInfo libraryInfo, FileInfo fileInfo) {
        if (fileLibraryManager.isStandaloneFileLibrary(libraryInfo)) {
            // A new upload must not silently rewrite metadata for a file already bound to a case.
            fileManager.saveNewFileInfo(fileInfo);
        } else {
            fileManager.saveFileInfo(fileInfo);
        }
    }

    private String checkSensitiveInfo(FileInfo fileInfo, String tempFilePath, String preMsg){
        String retMsg = preMsg;
        //pdf svg 去除脚本
        if(Strings.CI.endsWith(fileInfo.getFileName(), ".svg") ) {
            SvgUtils.removeSvgJSAction(tempFilePath, tempFilePath);
            retMsg = I18nSupport.getMessage("info.200.file_upload_success_svg_script_removed");
        } else if(Strings.CI.endsWith(fileInfo.getFileName(), ".pdf") ) {
            if(PdfUtil.pdfContainsJSAction(tempFilePath)){
                fileInfo.setFileName(fileInfo.getFileName()+".rn");
                retMsg = I18nSupport.getMessage("info.200.file_upload_success_pdf_js_renamed", fileInfo.getFileName());
            }
        }
        return retMsg;
    }

    /**
     * 完成秒传，如果文件不存在会返回失败
     *  size/fileSize     大小
     * @param request  HttpServletRequest
     * @throws IOException IOException
     */
    @Operation(summary = "文件秒传接口，需要post文件基本信息和预处理信息")
    @RequestMapping(value = "/secondpass", method = RequestMethod.POST)
    @ResponseBody
    public JSONObject secondPass(HttpServletRequest request)
        throws IOException {
        request.setCharacterEncoding("utf8");
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        FileInfo fileInfo = fetchFileInfoFromRequest(request);
        fileInfo.setFileOwner(userInfo.getUserCode());
        fileInfo.setCreator(userInfo.getUserCode());
        FileStoreInfo storeInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());
        if(storeInfo == null || !fileStore.checkFile(storeInfo)){
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_NOT_EXIST, I18nSupport.getMessage("error.611.file_not_exist_cannot_instant"));
        }
        FileLibraryInfo libraryInfo = fileLibraryManager.getFileLibraryInfoById(fileInfo.getLibraryId());
        if(libraryInfo == null ){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_library_not_exist_cannot_upload"));
        }
        fileInfo.setTopUnit(libraryInfo.getTopUnit());
        checkUserUploadFilePower(libraryInfo, fileInfo, userInfo);

        String retMsg = I18nSupport.getMessage("info.200.file_instant_upload_success");
        if(UploadDownloadUtils.hasSensitiveExtName(fileInfo.getFileName())){
            fileInfo.setFileName(fileInfo.getFileName()+".rn");
            retMsg = I18nSupport.getMessage("info.200.file_instant_upload_success_sensitive_name_renamed", fileInfo.getFileName());
        }

        saveUploadedFileInfo(libraryInfo, fileInfo);
        fileManager.increaseFileStoreReference(storeInfo);
        return UploadDownloadUtils.makeRangeUploadCompleteJson(
                fileInfo.getFileMd5(), fileInfo.getFileSize(), fileInfo.getFileName(), fileInfo.getFileId(),
                retMsg);
    }

    /**
     * 续传文件（range） 如果文件已经传输完成 对文件进行保存
     * @param request  HttpServletRequest
     * @throws IOException IOException
     */
    @Operation(summary = "断点续传接口")
    @RequestMapping(value = "/range", method = {RequestMethod.POST})
    @ResponseBody
    public JSONObject uploadFileRange(HttpServletRequest request)
        throws IOException {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        LeftRightPair<FileInfo, InputStream> formData
            = fetchUploadFormFromRequest(request);
        FileInfo fileInfo = formData.getLeft();
        fileInfo.setFileOwner(userInfo.getUserCode());
        fileInfo.setCreator(userInfo.getUserCode());
        FileLibraryInfo libraryInfo = fileLibraryManager.getFileLibraryInfoById(fileInfo.getLibraryId());
        if(libraryInfo == null ){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_library_not_exist_cannot_upload"));
        }
        fileInfo.setTopUnit(libraryInfo.getTopUnit());
        // 判断权限
        checkUserUploadFilePower(libraryInfo, fileInfo, userInfo);
        String retMsg = I18nSupport.getMessage("info.200.file_upload_success");
        if(UploadDownloadUtils.hasSensitiveExtName(fileInfo.getFileName())){
            fileInfo.setFileName(fileInfo.getFileName()+".rn");
            retMsg = I18nSupport.getMessage("info.200.file_upload_success_sensitive_name_renamed", fileInfo.getFileName());
        }

        FileStoreInfo storeInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());
        if(storeInfo != null && fileStore.checkFile(storeInfo)) { // 文件已存在
            saveUploadedFileInfo(libraryInfo, fileInfo);
            fileManager.increaseFileStoreReference(storeInfo);
            return UploadDownloadUtils.makeRangeUploadCompleteJson(
                    fileInfo.getFileMd5(), fileInfo.getFileSize(), fileInfo.getFileName(), fileInfo.getFileId(),
                    retMsg);
        }

        String tempFilePath = SystemTempFileUtils.getTempFilePath(fileInfo.getFileMd5(), fileInfo.getFileSize());
        try(InputStream inputStream = formData.getRight()) {
            long uploadSize = UploadDownloadUtils.uploadRange(tempFilePath, inputStream,
                    fileInfo.getFileMd5(), fileInfo.getFileSize(), request);
            OperationLogCenter.log(OperationLog.create().module("file")
                    .unit(formData.getLeft().getLibraryId())
                    .topUnit(libraryInfo.getTopUnit())
                    .loginIp(WebOptUtils.getRequestAddr(request))
                    .user(userInfo.getUserCode())
                    .method("upload").tag(formData.getLeft().getFileId())
                    .content("上传文件：" + formData.getLeft().getFileName())
                    .newObject(formData.getLeft()));

            if (uploadSize == fileInfo.getFileSize()) {
                //svg 中js会被移除，可能导致fileMd5 和实际的文件的md5不一致，对文件存储应该没有影响
                retMsg = checkSensitiveInfo(fileInfo, tempFilePath, retMsg);
                saveUploadedFileInfo(libraryInfo, fileInfo);
                storeInfo = fileStore.saveFile(fileInfo.getFileMd5(), tempFilePath, false);
                fileManager.saveFileStoreInfo(storeInfo);
                return UploadDownloadUtils.makeRangeUploadCompleteJson(
                        fileInfo.getFileMd5(), fileInfo.getFileSize(), fileInfo.getFileName(), fileInfo.getFileId(),
                        retMsg);
            } else {
                return UploadDownloadUtils.makeRangeUploadJson(uploadSize, fileInfo.getFileMd5(),
                        fileInfo.getFileMd5() + "_" + fileInfo.getFileSize());
            }
        }
    }

    /**
     * 上传整个文件适用于IE8
     * @param request  HttpServletRequest
     * @throws IOException IOException
     */
    @Operation(summary = "文件整体上传结构，适用于IE8")
    @RequestMapping(value = "/whole", method = RequestMethod.POST)
    @ResponseBody
    public JSONObject uploadFile(HttpServletRequest request)
        throws IOException {
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        request.setCharacterEncoding("utf8");
        LeftRightPair<FileInfo, InputStream> formData = fetchUploadFormFromRequest(request);
        FileSystemOpt.createDirect(SystemTempFileUtils.getTempDirectory());

        String tempFilePath = SystemTempFileUtils.getRandomTempFilePath();
        if (FileSystemOpt.existFile(tempFilePath)) {
            FileSystemOpt.deleteFile(tempFilePath);
        }
        FileInfo fileInfo = formData.getLeft();
        String retMsg = I18nSupport.getMessage("info.200.file_upload_success");
        if(UploadDownloadUtils.hasSensitiveExtName(fileInfo.getFileName())){
            fileInfo.setFileName(fileInfo.getFileName()+".rn");
            retMsg = I18nSupport.getMessage("info.200.file_upload_success_sensitive_name_renamed", fileInfo.getFileName());
        }
        try (InputStream uploadStream = formData.getRight()) {
            FileIOOpt.writeInputStreamToFile(uploadStream, tempFilePath);
        }
        //验证文件中是否有js脚本
        retMsg = checkSensitiveInfo(fileInfo, tempFilePath, retMsg);
        long fileSize = FileSystemOpt.fetchFileSize(tempFilePath);
        String fileMd5 = FileMD5Maker.makeFileMD5(new File(tempFilePath));
        fileInfo.setFileMd5(fileMd5);
        fileInfo.setFileSize(fileSize);
        fileInfo.setFileOwner(userInfo.getUserCode());
        fileInfo.setCreator(userInfo.getUserCode());
        FileLibraryInfo libraryInfo = fileLibraryManager.getFileLibraryInfoById(fileInfo.getLibraryId());
        if(libraryInfo == null ){
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.611.file_library_not_exist_cannot_upload"));
        }
        fileInfo.setTopUnit(libraryInfo.getTopUnit());
        // 判断权限
        checkUserUploadFilePower(libraryInfo, fileInfo, userInfo);
        saveUploadedFileInfo(libraryInfo, fileInfo);
        FileStoreInfo storeInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());
        if(storeInfo != null && fileStore.checkFile(storeInfo)) { // 文件已存在
            fileManager.increaseFileStoreReference(storeInfo);
            return UploadDownloadUtils.makeRangeUploadCompleteJson(
                    fileInfo.getFileMd5(), fileInfo.getFileSize(), fileInfo.getFileName(), fileInfo.getFileId(),
                    retMsg);
        }

        OperationLogCenter.log(OperationLog.create().module("file")
                .unit(formData.getLeft().getLibraryId())
                .topUnit(libraryInfo.getTopUnit())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .user(userInfo.getUserCode())
                .method("upload").tag(formData.getLeft().getFileId())
                .content("上传文件：" + formData.getLeft().getFileName())
                .newObject(formData.getLeft()));

        storeInfo = fileStore.saveFile(fileInfo.getFileMd5(), tempFilePath, false);
        fileManager.saveFileStoreInfo(storeInfo);
        return UploadDownloadUtils.makeRangeUploadCompleteJson(
                fileInfo.getFileMd5(), fileInfo.getFileSize(), fileInfo.getFileName(), fileInfo.getFileId(),
                retMsg);
    }

    private FileInfo fetchFileInfoFromRequest(HttpServletRequest request) {
        FileInfo fileInfo = new FileInfo();
        fileInfo.setFileId(request.getParameter("fileId"));
        fileInfo.setFileCatalog(request.getParameter("fileCatalog"));
        fileInfo.setFileMd5(WebOptUtils
            .getRequestFirstOneParameter(request, "fileMd5", "token"));
        fileInfo.setFileName(WebOptUtils
            .getRequestFirstOneParameter(request, "name", "fileName"));
        String fileUnit = request.getParameter("fileUnit");
        fileInfo.setFileUnit(fileUnit);
        fileInfo.setFileDesc(request.getParameter("fileDesc"));
        fileInfo.setLibraryId(request.getParameter("libraryId"));
        String fileState = request.getParameter("fileState");
        if (StringUtils.isNotBlank(fileState)) {
            fileInfo.setFileState(fileState);
        }
        Long fileSize = NumberBaseOpt.parseLong(
                WebOptUtils.getRequestFirstOneParameter(request, "size", "fileSize"), -1L);
        fileInfo.setFileSize(fileSize);
        fileInfo.setApplicationId(request.getParameter("applicationId"));//*
        fileInfo.setModuleId(request.getParameter("moduleId"));
        fileInfo.setOptTag(request.getParameter("optTag"));
        fileInfo.setFolderPath(request.getParameter("folderPath"));
        fileInfo.setCreateTime(DatetimeOpt.currentUtilDate());
        return fileInfo;
    }

    private InputStream fetchISFromStandardResolver(HttpServletRequest request, FileInfo fileInfo) throws IOException {
        MultipartResolver resolver = new StandardServletMultipartResolver();
        MultipartHttpServletRequest multiRequest = resolver.resolveMultipart(request);
        Map<String, MultipartFile> map = multiRequest.getFileMap();
        InputStream fis = null;

        for (Map.Entry<String, MultipartFile> entry : map.entrySet()) {
            MultipartFile cMultipartFile = entry.getValue();
            org.springframework.core.io.Resource resource = cMultipartFile.getResource();
            String resourceName = resource.getFilename();
            if ("fileInfo".equals(resourceName)) { // 获取文件信息
                try (InputStream infoStream = cMultipartFile.getInputStream()) {
                    FileInfo info = JSON.parseObject(infoStream, FileInfo.class);
                    fileInfo.copyNotNullProperty(info);
                }
            } else { // 文件流
                if (StringUtils.isNotBlank(resourceName)) {
                    fileInfo.setFileName(resourceName);
                }
                fis = cMultipartFile.getInputStream();
            }
        }
        return fis;
    }

    private LeftRightPair<FileInfo, InputStream>
            fetchUploadFormFromRequest(HttpServletRequest request) throws IOException {
        FileInfo fileInfo = fetchFileInfoFromRequest(request);

        boolean isMultipart = UploadDownloadUtils.isMultipartContent(request);
        if (!isMultipart) {
            return new LeftRightPair<>(fileInfo, request.getInputStream());
        }
        InputStream fis = fetchISFromStandardResolver(request, fileInfo);
        return new LeftRightPair<>(fileInfo, fis);
    }

}
