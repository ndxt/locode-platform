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
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.utils.AbstractOfficeToPdf;
import net.locode.platform.file.utils.SystemTempFileUtils;
import net.locode.platform.file.utils.UploadDownloadUtils;
import net.locode.platform.framework.common.JsonResultUtils;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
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
import java.util.zip.ZipOutputStream;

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
    protected FileStore fileStore;

    @RequestMapping(value = "/file/{fileId}", method = RequestMethod.GET)
    @Operation(summary = "根据权限下载文件，可以传入authCode分享码")
    public void downloadFile(@PathVariable("fileId") String fileId, HttpServletRequest request,
                                         HttpServletResponse response) throws IOException {
        FileInfo fileInfo = fileManager.getFileInfoById(fileId);
        if(fileInfo == null){
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_NOT_EXIST, "找不到对应的文件");
        }
        UserInfo userInfo = SessionDataUtils.getSessionUser(request);
        boolean writeLog = fileManager.checkWebAccessFilePower(userInfo, fileInfo);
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
            fileManager.writeDownloadFileLog(fileInfo, userInfo, request);
        }
    }

    @RequestMapping(value = "/preview/{fileId}", method = RequestMethod.GET)
    @Operation(summary = "根据权限预览文件，可以传入authCode分享码")
    public void previewFile(@PathVariable("fileId") String fileId, HttpServletRequest request,
                            HttpServletResponse response){
        // 设置缓存控制头，例如 "Cache-Control: public, max-age=604800" //一周 604800 一个与 3794400
        response.setHeader("Cache-Control", "public, max-age=604800");
        FileInfo fileInfo = fileManager.getFileInfoById(fileId);
        if(fileInfo == null){
            throw new ObjectException(UploadDownloadUtils.ERROR_FILE_NOT_EXIST, "找不到对应的文件");
        }
        UserInfo userInfo = SessionDataUtils.getSessionUser(request);
        boolean writeLog = fileManager.checkWebAccessFilePower(userInfo, fileInfo);
        boolean haveReturnViewFile = false;
        try {
            if (StringUtils.equalsAnyIgnoreCase(fileInfo.getFileType(), // 可以预览的文件格式
                "txt", "html", "htm", "csv", "pdf", "xml","jpg", "png", "jpeg",
                   "mpga" ,"mid" , "mp3", "mp4","mpg", "flv", "h261", "h263", "h264", "mov"
                        ) && StringUtils.isBlank(fileInfo.getPreviewFileMd5())) {
                FileStoreInfo fileStoreInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());

                if(fileStoreInfo.getFileSize() == 0){
                    UploadDownloadUtils.downloadFile(new ByteArrayInputStream(new byte[0]) , fileInfo.getFileName(), response);
                    return ;
                }

                String charset = null;
                if (StringUtils.equalsAnyIgnoreCase(fileInfo.getFileType(),
                    "txt", "csv")) {
                    try(InputStream is = fileStore.loadFileStream(fileStoreInfo)) {
                        if(is!=null)
                            charset = new AutoDetectReader(is).getCharset().name();
                    }
                }
                try(InputStream is = fileStore.loadFileStream(fileStoreInfo)) {
                    UploadDownloadUtils.downFileRange(request, response, is,
                        fileStoreInfo.getFileSize(), fileInfo.getFileName(), "inline", charset);
                }
                haveReturnViewFile = true;
            } else if (StringUtils.isNotBlank(fileInfo.getPreviewFileMd5())) { // 可以转换到pdf的文件
                FileStoreInfo attachedFileStoreInfo = fileManager.getFileStoreInfoById(fileInfo.getPreviewFileMd5());
                if (attachedFileStoreInfo != null && attachedFileStoreInfo.getFileSize() > 0) {
                    try(InputStream is = fileStore.loadFileStream(attachedFileStoreInfo)) {
                        UploadDownloadUtils.downFileRange(request, response, is,
                            attachedFileStoreInfo.getFileSize(),
                            FileType.truncateFileExtName(fileInfo.getFileName())
                                + "." + fileInfo.getPreviewType(),
                            "inline", null);
                    }
                    haveReturnViewFile = true;
                } else {
                    haveReturnViewFile = createPdfFile(fileInfo, request, response);
                }
            } else {
                haveReturnViewFile = createPdfFile(fileInfo, request, response);
            }
            if (!haveReturnViewFile) {
                FileStoreInfo fileStoreInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());

                if(fileStoreInfo.getFileSize() == 0){
                    UploadDownloadUtils.downloadFile(new ByteArrayInputStream(new byte[0]) , fileInfo.getFileName(), response);
                    return ;
                }
                try(InputStream is =fileStore.loadFileStream(fileStoreInfo)) {
                UploadDownloadUtils.downFileRange(request, response, is,
                    fileStoreInfo.getFileSize(),
                    fileInfo.getFileName(),
                    "inline", null);
                }
            }
            if(writeLog && userInfo!=null) {
                fileManager.writeDownloadFileLog(fileInfo, userInfo, request);
            }
        } catch (Exception e) {
            JsonResultUtils.writeErrorMessageJson(e.getMessage(), response);
        }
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
            boolean writeLog = fileManager.checkWebAccessFilePower(userInfo, fileInfo);
            FileStoreInfo fileStoreInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());
            long fileSize = fileStoreInfo.getFileSize();
            fileName = fileInfo.getFileName();
            InputStream inputStream = fileStore.loadFileStream(fileStoreInfo);
            UploadDownloadUtils.downFileRange(request, response,
                    inputStream,
                    fileSize, fileName, request.getParameter("downloadType"), null);
            if(writeLog && userInfo!=null) {
                fileManager.writeDownloadFileLog(fileInfo, userInfo, request);
            }
            return;
        }
        StringBuilder fileIdSb = new StringBuilder();
        Arrays.sort(fileIds, String::compareTo);
        for (String fid : fileIds) { // 检查权限
            FileInfo fileInfo = fileManager.getFileInfoById(fid);
            fileManager.checkWebAccessFilePower(userInfo, fileInfo);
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
        InputStream inputStream = Files.newInputStream(file.toPath());

        UploadDownloadUtils.downFileRange(request, response,
            inputStream,
            fileSize, fileName, request.getParameter("downloadType"), null);
        //FileSystemOpt.deleteFile(file);
    }

    @RequestMapping(value = "/folder/{folderId}", method = RequestMethod.GET)
    @Operation(summary = "下载文件夹中所有的文件，返回压缩文件")
    public void downloadFolderAsZip(@PathVariable("folderId") String folderId, String fileName,
                                  HttpServletRequest request,
                                  HttpServletResponse response) throws IOException {
        FileFolderInfo folderInfo = fileManager.getFileFolderInfoById(folderId);
        if(folderInfo == null){
            JsonResultUtils.writeErrorMessageJson(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    getI18nMessage("error.701.field_is_blank", request, "folderId"),
                    response);
            return;
        }

        UserInfo userInfo = SessionDataUtils.assertGetSessionUser(request);
        if(!fileManager.checkWebAccessFolderPower(userInfo, folderInfo, "R")){
            JsonResultUtils.writeErrorMessageJson(ResponseData.ERROR_FORBIDDEN,
                    "用户没有权限下载文件夹中的文件",
                    response);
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
        InputStream inputStream = Files.newInputStream(file.toPath());

        UploadDownloadUtils.downFileRange(request, response,
                inputStream,
                fileSize, fileName, request.getParameter("downloadType"), null);
        //FileSystemOpt.deleteFile(file);
    }

    private void compressFile(FileInfo fileInfo, ZipOutputStream out, String basedir, String[] fileNames, int len) {
        FileStoreInfo storeInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());
        if (storeInfo != null) {
            try (InputStream fis = fileStore.loadFileStream(storeInfo)) {
                String fileName = fileInfo.getFileName();
                int n = 0;
                for (int j = 0; j < len; j++) {
                    if (StringUtils.equalsAnyIgnoreCase(fileName, fileNames[j]))
                        n++;
                }
                fileNames[len] = fileName;
                // 文件名重复，压缩会报错
                if (n > 0) {
                    fileName = fileName + "(" + n + "-" + UuidOpt.randomString(4) + ")";
                }
                ZipCompressor.compressFile(fis, fileName, out, basedir);
            } catch (Exception e) {
                logger.info("压缩获取文件出错！");
            }
        }
    }

    /* 压缩一个目录 */
    private void compressFolder(FileFolderInfo folderInfo, ZipOutputStream out, String basedir) {
        List<FileInfo> files = fileManager.listFilesByFolderId(folderInfo.getFolderId());
        if(files !=null && !files.isEmpty()) {
            String [] fileNames = new String[files.size()+1];
            int len=0;
            for (FileInfo fileInfo : files) {
                compressFile(fileInfo, out, basedir, fileNames, len);
                len++;
            }
        }
        List<FileFolderInfo> folders = fileManager.listSubFoldersByFolderId(folderInfo.getFolderId());
        if(folders != null && !folders.isEmpty()) {
            for (FileFolderInfo folder : folders) {
                compressFolder(folder, out, basedir + folder.getFolderName()+"/");
            }
        }
    }
    private void compressFolderFiles(String zipFilePathName, FileFolderInfo folderInfo) {
        try {
            File zipFile = new File(zipFilePathName);
            FileOutputStream fileOutputStream = new FileOutputStream(zipFile);
            ZipOutputStream out = ZipCompressor.convertToZipOutputStream(fileOutputStream);
            // new ZipOutputStream(cos);
            String basedir = "";
            compressFolder(folderInfo, out, basedir);
            out.close();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private void compressFiles(String zipFilePathName, String[] fileIds) {
        try {
            File zipFile = new File(zipFilePathName);
            FileOutputStream fileOutputStream = new FileOutputStream(zipFile);
            ZipOutputStream out = ZipCompressor.convertToZipOutputStream(fileOutputStream);
            // new ZipOutputStream(cos);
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
            out.close();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    public boolean createPdfFile(FileInfo fileInfo, HttpServletRequest request,  HttpServletResponse response) {
        try {
            FileStoreInfo fileStoreInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());
            File originalTempFile = fileStore.getFile(fileStoreInfo);
            String pdfTmpFile = SystemTempFileUtils.getTempDirectory() + fileInfo.getFileMd5() + "1.pdf";
            if (AbstractOfficeToPdf.office2Pdf(fileInfo.getFileType(), originalTempFile.getPath(), pdfTmpFile)) {
                FileStoreInfo pdfFileInfo = fileStore.saveFile(pdfTmpFile, false);
                fileInfo.setPreviewFileMd5(pdfFileInfo.getFileMd5());
                fileInfo.setPreviewType("pdf");
                fileManager.updateFileInfo(fileInfo);
                fileManager.saveFileStoreInfo(pdfFileInfo);
                try(InputStream is = fileStore.loadFileStream(pdfFileInfo)) {
                    UploadDownloadUtils.downFileRange(request, response, is,
                            pdfFileInfo.getFileSize(),
                            FileType.truncateFileExtName(fileInfo.getFileName())
                                    + ".pdf",// + newFileInfo.getAttachedType(),
                            "inline", null);
                }
                return true;
            }
            return false;
        } catch (IOException e) {
            logger.error("生成PDF文件出错！" + e.getMessage());
        }
        return false;
    }
}
