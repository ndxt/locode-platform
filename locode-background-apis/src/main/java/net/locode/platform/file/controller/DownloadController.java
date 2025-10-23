package net.locode.platform.file.controller;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.*;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileType;
import com.centit.support.office.Watermark4Pdf;
import com.centit.support.security.Md5Encoder;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileStoreInfo;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.service.FileStore;
import net.locode.platform.file.utils.FileIOUtils;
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
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

import java.io.*;
import java.net.URLEncoder;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.zip.ZipOutputStream;

/**
 * 下周文件，预览文件接口
 * 下载文件、预览文件、批量下载文件、下载文件夹
 * @author codefan@sina.com
 */
@Controller
@RequestMapping("/download")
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
        downloadFile(fileInfo, fileStoreInfo, request, response);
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
        boolean canView = false;
        try {
            if (StringUtils.equalsAnyIgnoreCase(fileInfo.getFileType(),
                "txt",/* "html", "htm",*/ "csv", "pdf", "xml") && StringUtils.isBlank(fileInfo.getPreviewFileMd5())) {
                FileStoreInfo fileStoreInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());

                if(fileStoreInfo.getFileSize() == 0){
                    UploadDownloadUtils.downloadFile(new ByteArrayInputStream(new byte[0]) , fileInfo.getFileName(), response);
                    return ;
                }

                String charset = null;
                if (StringUtils.equalsAnyIgnoreCase(fileInfo.getFileType(),
                    "txt", "csv")) {
                    try(InputStream is = FileIOUtils.getFileStream(fileStore, fileStoreInfo)) {
                        if(is!=null)
                            charset = new AutoDetectReader(is).getCharset().name();
                    }
                }
                try(InputStream is = FileIOUtils.getFileStream(fileStore, fileStoreInfo)) {
                    UploadDownloadUtils.downFileRange(request, response, is,
                        fileStoreInfo.getFileSize(), fileInfo.getFileName(), "inline", charset);
                }
                canView = true;
            } else if (StringUtils.isNotBlank(fileInfo.getPreviewFileMd5())) {
                FileStoreInfo attachedFileStoreInfo = fileManager.getFileStoreInfoById(fileInfo.getPreviewFileMd5());

                if (attachedFileStoreInfo != null && attachedFileStoreInfo.getFileSize() > 0) {
                    try(InputStream is = FileIOUtils.getFileStream(fileStore, attachedFileStoreInfo)) {
                        UploadDownloadUtils.downFileRange(request, response, is,
                            attachedFileStoreInfo.getFileSize(),
                            FileType.truncateFileExtName(fileInfo.getFileName())
                                + "." + fileInfo.getPreviewType(),
                            "inline", null);
                    }
                    canView = true;
                } else {
                    canView = FileIOUtils.reGetPdf(fileId, request, response, fileInfo,
                            fileStore, createPdfOpt, fileManager);
                }
            } else {
                canView = FileIOUtils.reGetPdf(fileId, request, response, fileInfo,
                        fileStore, createPdfOpt, fileManager);
            }
            if (!canView) {
                FileStoreInfo fileStoreInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());

                if(fileStoreInfo.getFileSize() == 0){
                    UploadDownloadUtils.downloadFile(new ByteArrayInputStream(new byte[0]) , fileInfo.getFileName(), response);
                    return ;
                }
                try(InputStream is = FileIOUtils.getFileStream(fileStore, fileStoreInfo)) {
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
     *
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

        InputStream inputStream = null;
        long fileSize;
        boolean singleNotZip = BooleanBaseOpt.castObjectToBoolean(request.getParameter("singleNotZip"), false);
        // 如果只下载一个文件则 不压缩
        if (fileIds.length == 1 && singleNotZip) {
            FileInfo fileInfo = fileManager.getFileInfoById(fileIds[0]);
            FileStoreInfo fileStoreInfo = fileManager.getFileStoreInfoById(fileInfo.getFileMd5());
            fileSize = fileStoreInfo.getFileSize();
            String filePath = fileStoreInfo.getFileStorePath();
            fileName = fileInfo.getFileName();
            inputStream = fileStore.loadFileStream(filePath);
        } else {
            StringBuilder fileIdSb = new StringBuilder();
            Arrays.sort(fileIds, String::compareTo);
            for (String fid : fileIds) {
                fileIdSb.append(fid);
            }
            // 用所有的fileid（排序）的md5 作为文件名保存在临时目录中
            // 如果临时目录中已经有对应的文件直接下载，如果没有 打包下载
            String fileId = Md5Encoder.encode(fileIdSb.toString());
            String tempFilePath = SystemTempFileUtils.getTempFilePath(fileId, 1024);
            File file = new File(tempFilePath);
            if (!file.exists()) {
                int len = fileIds.length;
                String[] fileUrls = new String[len];
                String[] fileNames = new String[len];
                int j = 0;
                for (int i = 0; i < len; i++) {
                    FileInfo si = fileManager.getFileInfoById(fileIds[i]);
                    FileStoreInfo fileStoreInfo = fileManager.getFileStoreInfoById(si.getFileMd5());
                    if (si != null) {
                        fileUrls[j] = fileStoreInfo.getFileStorePath();
                        fileNames[j] = si.getFileName();
                        j++;
                    }
                }
                if (j == 0) {
                    JsonResultUtils.writeErrorMessageJson(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        getI18nMessage("error.701.field_is_blank", request, "fileIds"),
                        response);
                    return;
                }
                compressFiles(tempFilePath, fileUrls, fileNames, j);
            }
            file = new File(tempFilePath);
            fileSize = file.length();
            inputStream = Files.newInputStream(file.toPath());
        }

        UploadDownloadUtils.downFileRange(request, response,
            inputStream,
            fileSize, fileName, request.getParameter("downloadType"), null);
    }

    @RequestMapping(value = "/folder/{folderId}", method = RequestMethod.GET)
    @Operation(summary = "批量下载文件，返回压缩文件")
    public void downloadFolderAsZip(@PathVariable("folderId") String folderId,
                                  HttpServletRequest request,
                                  HttpServletResponse response) throws IOException {

    }

    private void downloadFile(FileInfo fileInfo, FileStoreInfo fileStoreInfo,
                                     HttpServletRequest request, HttpServletResponse response) throws IOException {
        if (null != fileInfo && fileStoreInfo != null) {
            if(fileStoreInfo.getFileSize() == 0){
                UploadDownloadUtils.downloadFile(new ByteArrayInputStream(new byte[0]) , fileInfo.getFileName(), response);
                return ;
            }

            try(InputStream is = FileIOUtils.getFileStream(fileStore, fileStoreInfo)) {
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
    }

    private void compressFiles(String zipFilePathName, String[] fileUrls, String[] fileNames, int len) {
        try {
            File zipFile = new File(zipFilePathName);
            FileOutputStream fileOutputStream = new FileOutputStream(zipFile);

            ZipOutputStream out = ZipCompressor.convertToZipOutputStream(fileOutputStream);
            // new ZipOutputStream(cos);
            String basedir = "";

            for (int i = 0; i < len; i++) {
                try (InputStream fis = fileStore.loadFileStream(fileUrls[i])) {
                    String fileName = fileNames[i];
                    int n=0;
                    for(int j=0; j<i; j++){
                        if(StringUtils.equalsAnyIgnoreCase(fileName, fileNames[j]))
                            n++;
                    }
                    if(n>0){
                        fileName = fileName +"("+n+")";
                    }
                    ZipCompressor.compressFile(fis, fileName, out, basedir);
                } catch (Exception e) {
                    logger.info("获取文件" + fileUrls[i] + "出错！");
                }
            }
            out.close();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }
}
