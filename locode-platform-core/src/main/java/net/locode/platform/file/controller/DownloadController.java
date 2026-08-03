package net.locode.platform.file.controller;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.algorithm.ZipCompressor;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileType;
import com.centit.support.security.Md5Encoder;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.utils.AbstractOfficeToPdf;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.JsonResultUtils;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.logbook.OperationLog;
import net.locode.platform.framework.logbook.OperationLogCenter;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.compress.archivers.zip.ZipArchiveOutputStream;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.tika.detect.AutoDetectReader;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

import java.io.*;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.List;

/**
 * 下周文件，预览文件接口
 * 下载文件、预览文件、批量下载文件、下载文件夹
 * @author codefan@sina.com
 */
@Controller
@RequestMapping("/file/download")
@Tag(name = "文件下载", description = "文件下载")
public class DownloadController extends BaseController {
    private static final Logger logger = LoggerFactory.getLogger(DownloadController.class);
    @Autowired
    private FileManager fileManager;

    @Autowired
    private FileLibraryManager fileLibraryManager;

    @Autowired
    protected FileStore fileStore;

    private static void writeDownloadFileLog(FileManager fileManager, FileLibraryManager fileLibraryManager,
                                             FileInfo fileInfo, UserInfo userInfo, HttpServletRequest request) {
        fileManager.increaseFileDownloadTimes(fileInfo);
        //这个不可能为null
        FileLibraryInfo libraryInfo = fileLibraryManager.getFileLibraryInfoById(fileInfo.getLibraryId());
        OperationLogCenter.log(OperationLog.create()
                .module("file")
                .user(userInfo.getUserCode())
                .application(fileInfo.getLibraryId())
                .unit(fileInfo.getFileUnit())
                .topUnit(libraryInfo == null ? "any" : libraryInfo.getTopUnit())
                .loginIp(WebOptUtils.getRequestAddr(request))
                .method("download").tag(fileInfo.getFileId())
                .content("下载文件：" + fileInfo.getFileName()).newObject(fileInfo));

    }

    @RequestMapping(value = "/file/{fileId}", method = RequestMethod.GET)
    @Operation(summary = "根据文件ID下载文件")
    public void downloadFile(@PathVariable("fileId") String fileId, HttpServletRequest request,
                                         HttpServletResponse response) throws IOException {
        FileInfo fileInfo = fileManager.getFileInfoById(fileId);
        if(fileInfo == null){
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_NOT_EXIST, I18nSupport.getMessage("error.604.file_info_not_found"));
        }
        UserInfo userInfo = SessionDataUtils.getSessionUser(request);
        boolean writeLog = fileLibraryManager.checkWebAccessFilePower(userInfo, fileInfo);
        FileStoreInfo fileStoreInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());

        if (fileStoreInfo != null) {
            if(fileStoreInfo.getFileSize() == 0){
                UploadDownloadUtils.downloadFile(new ByteArrayInputStream(new byte[0]) , fileInfo.getFileName(), response);
                return ;
            }
            try(InputStream is = fileStore.loadFileStream(fileStoreInfo)) {
                UploadDownloadUtils.downFileRange(request, response, is,
                        fileStoreInfo.getFileSize(), fileInfo.getFileName(), request.getParameter("downloadType"), null);

            } catch (Exception e) {
                logger.error(e.getMessage());
                JsonResultUtils.writeErrorMessageJson(e.getMessage(), response);
            }
        } else {
            JsonResultUtils.writeHttpErrorMessage(
                    UploadDownloadUtils.ERROR_FILE_NOT_EXIST,
                    getI18nMessage("error.404.file_not_found", request, "{fileInfo is null}"), response);
        }
        if(writeLog && userInfo!=null) {
            writeDownloadFileLog(fileManager, fileLibraryManager, fileInfo, userInfo, request);
        }
    }

    public static void viewFileInBrowser(FileManager fileManager, FileLibraryManager fileLibraryManager,
                                         FileStore fileStore,  FileInfo fileInfo,
                                         HttpServletRequest request, HttpServletResponse response){
        UserInfo userInfo = SessionDataUtils.getSessionUser(request);
        boolean writeLog = fileLibraryManager.checkWebAccessFilePower(userInfo, fileInfo);
        try {
            String fileName = fileInfo.getFileName();
            FileStoreInfo fileStoreInfo = null;
            if(StringUtils.isBlank(fileInfo.getPreviewFileMd5()) && AbstractOfficeToPdf.canTransToPdf(fileInfo.getFileType())){
                try {
                    fileStoreInfo = fileManager.makePreviewFile(fileInfo);
                    fileName = FileType.truncateFileExtName(fileInfo.getFileName())
                            + ".pdf";
                } catch (IOException e) {
                    logger.error("makePreviewFile {} error:{}",fileInfo.getFileId(), e.getMessage(), e);
                }
            }
            if(fileStoreInfo == null && StringUtils.isNotBlank(fileInfo.getPreviewFileMd5())){
                fileStoreInfo = fileManager.getFileStoreInfoById(fileInfo.getPreviewFileMd5());
                fileName = FileType.truncateFileExtName(fileInfo.getFileName())
                        + "." + fileInfo.getPreviewType();
            }
            if(fileStoreInfo == null) {
                fileStoreInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());
            }
            if (fileStoreInfo == null) {  // 这一步不可能为null
                JsonResultUtils.writeHttpErrorMessage(
                        UploadDownloadUtils.ERROR_FILE_NOT_EXIST,
                        I18nSupport.getMessage("error.404.file_not_found", "{fileInfo is null}"), response);
                return;
            }

            if(fileStoreInfo.getFileSize() == 0){
                UploadDownloadUtils.downloadFile(new ByteArrayInputStream(new byte[0]) , fileName, response);
                return ;
            }
            String fileType = FileType.getFileExtName(fileName);
            /*if (Strings.CI.equals(fileType, "pdf")) {
                // extOpt 额外的操作，目的是为了兼容一些比较特殊的移动端设备，必能很好的预览图片化的pdf文件
                // 这不是一个完美的解决方案
                String optType = request.getParameter("extOpt");
                if("pdfToImage".equals(optType)){
                    String fileName = FileType.truncateFileExtName(fileInfo.getFileName()) + ".png";
                    int rotate = NumberBaseOpt.castObjectToInteger(request.getParameter("rotate"), 0);
                    try(InputStream pdfFileStream = fileStore.loadFileStream(fileStoreInfo)) {
                        BufferedImage image = ImageOpt.mergeImages(
                            PdfUtil.fetchPdfImages(pdfFileStream), 1, 0);
                        if(rotate != 0){
                            image = ImageOpt.rotateImage(image, rotate);
                        }
                        ByteArrayInputStream byteInputStream =  ImageOpt.imageToInputStream(image);
                        UploadDownloadUtils.downFileRange(request, response, byteInputStream,
                            byteInputStream.available(), fileInfo.getFileName(), "inline", charset);
                        return;
                    }
                }
            }*/
            String charset = null;
            if (Strings.CI.equalsAny(fileType,
                    "txt", "csv")) {
                try (InputStream is = fileStore.loadFileStream(fileStoreInfo);
                     AutoDetectReader reader = new AutoDetectReader(is)) {
                    charset = reader.getCharset().name();
                }
            }
            try(InputStream is = fileStore.loadFileStream(fileStoreInfo)) {
                UploadDownloadUtils.downFileRange(request, response, is,
                        fileStoreInfo.getFileSize(), fileName, "inline", charset);
            }
            if(writeLog && userInfo!=null) {
                writeDownloadFileLog(fileManager, fileLibraryManager, fileInfo, userInfo, request);
            }
        } catch (Exception e) {
            JsonResultUtils.writeErrorMessageJson(e.getMessage(), response);
        }
    }

    @RequestMapping(value = "/preview/{fileId}", method = RequestMethod.GET)
    @Operation(summary = "根据文件ID预览文件")
    public void previewFile(@PathVariable("fileId") String fileId, HttpServletRequest request,
                            HttpServletResponse response){
        // 设置缓存控制头，例如 "Cache-Control: public, max-age=604800" //一周 604800 一个与 3794400
        response.setHeader("Cache-Control", "public, max-age=604800");
        FileInfo fileInfo = fileManager.getFileInfoById(fileId);
        if(fileInfo == null){
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_NOT_EXIST, I18nSupport.getMessage("error.604.file_info_not_found"));
        }
        DownloadController.viewFileInBrowser(fileManager, fileLibraryManager, fileStore,
                fileInfo, request, response);
    }

    @RequestMapping(value = "/preview/{folderId}/{fileName}", method = RequestMethod.GET)
    @Operation(summary = "根据文件名预览文件的最新版本")
    public void previewLastVersionFileByName(@PathVariable("folderId") String folderId,
                                  @PathVariable("fileName") String fileName,
                                  HttpServletRequest request,
                            HttpServletResponse response){
        // 设置缓存控制头，例如 "Cache-Control: public, max-age=604800" //一周 604800 一个与 3794400
        response.setHeader("Cache-Control", "public, max-age=604800");
        FileInfo fileInfo = fileLibraryManager.getLastVersionFileByName(folderId, fileName);
        if(fileInfo == null){
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_NOT_EXIST, I18nSupport.getMessage("error.604.file_info_not_found"));
        }
        DownloadController.viewFileInBrowser(fileManager, fileLibraryManager, fileStore,
                fileInfo, request, response);
    }

    /**
     * 批量下载文件
     * @param fileIds  批量下载文件列表
     * @param fileName 文件名
     * @param request  HttpServletRequest
     * @param response HttpServletResponse
     * @throws IOException 异常
     */
    @RequestMapping(value = "/batch", method = RequestMethod.GET)
    @Operation(summary = "批量下载文件，返回压缩文件")
    public void batchDownloadFile(String[] fileIds,
                                  String fileName,
                                  HttpServletRequest request,
                                  HttpServletResponse response) throws IOException {
        if (fileIds == null || fileIds.length == 0) {
            JsonResultUtils.writeErrorMessageJson(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                getI18nMessage("error.701.field_is_blank", request, "fileIds"),
                response);
            return;
        }
        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        boolean singleNotZip = BooleanBaseOpt.castObjectToBoolean(request.getParameter("singleNotZip"), false);
        // 如果只下载一个文件则 不压缩
        if (fileIds.length == 1 && singleNotZip) {
            FileInfo fileInfo = fileManager.getFileInfoById(fileIds[0]);
            if (fileInfo == null) {
                JsonResultUtils.writeHttpErrorMessage(
                    UploadDownloadUtils.ERROR_FILE_NOT_EXIST,
                    getI18nMessage("error.404.file_not_found", request, "{fileInfo is null}"), response);
                return;
            }
            boolean writeLog = fileLibraryManager.checkWebAccessFilePower(userInfo, fileInfo);
            FileStoreInfo fileStoreInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());
            if (fileStoreInfo == null) {
                JsonResultUtils.writeHttpErrorMessage(
                    UploadDownloadUtils.ERROR_FILE_NOT_EXIST,
                    getI18nMessage("error.404.file_not_found", request, "{fileStoreInfo is null}"), response);
                return;
            }
            long fileSize = fileStoreInfo.getFileSize();
            fileName = fileInfo.getFileName();
            try (InputStream inputStream = fileStore.loadFileStream(fileStoreInfo)) {
                UploadDownloadUtils.downFileRange(request, response,
                        inputStream,
                        fileSize, fileName, request.getParameter("downloadType"), null);
            }
            if(writeLog) {
                writeDownloadFileLog(fileManager, fileLibraryManager, fileInfo, userInfo, request);
            }
            return;
        }
        StringBuilder fileIdSb = new StringBuilder();
        Arrays.sort(fileIds, String::compareTo);
        for (String fid : fileIds) { // 检查权限
            FileInfo fileInfo = fileManager.getFileInfoById(fid);
            fileLibraryManager.checkWebAccessFilePower(userInfo, fileInfo);
            fileIdSb.append(fid);
        }
        // 用所有的fileid（排序）的md5 作为文件名保存在临时目录中
        // 如果临时目录中已经有对应的文件直接下载，如果没有 打包下载
        String fileId = Md5Encoder.encode(fileIdSb.toString());
        String tempFilePath = SystemTempFileUtils.getTempFilePath(fileId, 1024);
        File file = new File(tempFilePath);
        if (!file.exists()) { // 用于断点续传
            compressFiles(tempFilePath, fileIds);
        }

        long fileSize = file.length();
        try (InputStream inputStream = Files.newInputStream(file.toPath())) {
            UploadDownloadUtils.downFileRange(request, response,
                inputStream,
                fileSize, fileName, request.getParameter("downloadType"), null);
        }
        //FileSystemOpt.deleteFile(file);
    }

    @RequestMapping(value = "/folder/{folderId}", method = RequestMethod.GET)
    @Operation(summary = "下载文件夹中所有的文件，返回压缩文件")
    public void downloadFolderAsZip(@PathVariable("folderId") String folderId, String fileName,
                                  HttpServletRequest request,
                                  HttpServletResponse response) throws IOException {
        FileFolderInfo folderInfo = fileLibraryManager.getFileFolderInfoById(folderId);
        if(folderInfo == null){
            JsonResultUtils.writeErrorMessageJson(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    getI18nMessage("error.701.field_is_blank", request, "folderId"),
                    response);
            return;
        }

        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        if(!fileLibraryManager.checkWebAccessFolderPower(userInfo, folderInfo, "R")){
            JsonResultUtils.writeErrorMessageJson(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.file_download_folder_denied"),
                    response);
            return;
        }
        if(StringUtils.isBlank(fileName)){
            fileName = folderInfo.getFolderName() + ".zip";
        }
        String tempFilePath = SystemTempFileUtils.getTempFilePath(folderInfo.getFolderId(),
                Integer.parseInt(DatetimeOpt.convertDateToString(DatetimeOpt.currentUtilDate(), "yyMMdd")));
        File file = new File(tempFilePath);
        if (!file.exists()) {  // 用于断点续传 ，同一天内多次下载可能会 下载不到最新的文件，现在过程夸日可能会报错。
            compressFolderFiles(tempFilePath, folderInfo);
        }
        long fileSize = file.length();
        try (InputStream inputStream = Files.newInputStream(file.toPath())) {
            UploadDownloadUtils.downFileRange(request, response,
                    inputStream,
                    fileSize, fileName, request.getParameter("downloadType"), null);
        }
        //FileSystemOpt.deleteFile(file);
    }

    private void compressFile(FileInfo fileInfo, ZipArchiveOutputStream out, String basedir, String[] fileNames, int len) {
        FileStoreInfo storeInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());
        if (storeInfo != null) {
            try (InputStream fis = fileStore.loadFileStream(storeInfo)) {
                String fileName = fileInfo.getFileName();
                int n = 0;
                for (int j = 0; j < len; j++) {
                    if (Strings.CI.equalsAny(fileName, fileNames[j]))
                        n++;
                }
                fileNames[len] = fileName;
                // 文件名重复，压缩会报错
                if (n > 0) {
                    fileName = fileName + "(" + n + "-" + UuidOpt.randomString(4) + ")";
                }
                ZipCompressor.compressFile(fis, fileName, out, basedir);
            } catch (Exception e) {
                logger.info(I18nSupport.getMessage("error.500.file_compress_error"));
            }
        }
    }

    /* 压缩一个目录 */
    private void compressFolder(FileFolderInfo folderInfo, ZipArchiveOutputStream out, String basedir) {
        List<FileInfo> files = fileLibraryManager.listFilesByFolderId(folderInfo.getFolderId());
        if(files !=null && !files.isEmpty()) {
            String [] fileNames = new String[files.size()+1];
            int len=0;
            for (FileInfo fileInfo : files) {
                compressFile(fileInfo, out, basedir, fileNames, len);
                len++;
            }
        }
        List<FileFolderInfo> folders = fileLibraryManager.listSubFoldersByFolderId(folderInfo.getFolderId());
        if(folders != null && !folders.isEmpty()) {
            for (FileFolderInfo folder : folders) {
                compressFolder(folder, out, basedir + folder.getFolderName()+"/");
            }
        }
    }
    private void compressFolderFiles(String zipFilePathName, FileFolderInfo folderInfo) {
        try {
            File zipFile = new File(zipFilePathName);
            try (FileOutputStream fileOutputStream = new FileOutputStream(zipFile);
                 ZipArchiveOutputStream out = ZipCompressor.convertToZipOutputStream(fileOutputStream)) {
                String basedir = "";
                compressFolder(folderInfo, out, basedir);
            }
        } catch (Exception e) {
            throw new ObjectException(e);
        }
    }

    private void compressFiles(String zipFilePathName, String[] fileIds) {
        try {
            File zipFile = new File(zipFilePathName);
            try (FileOutputStream fileOutputStream = new FileOutputStream(zipFile);
                 ZipArchiveOutputStream out = ZipCompressor.convertToZipOutputStream(fileOutputStream)) {
                String basedir = "";
                String [] fileNames = new String[fileIds.length + 1];
                int len=0;
                for (String fileId : fileIds) {
                    FileInfo fileInfo = fileManager.getFileInfoById(fileId);
                    if(fileInfo != null) {
                        compressFile(fileInfo, out, basedir, fileNames, len);
                        len++;
                    }
                }
            }
        } catch (Exception e) {
            throw new ObjectException(e);
        }
    }
}
