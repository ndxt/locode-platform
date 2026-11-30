package net.locode.platform.file.utils;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileMD5Maker;
import com.centit.support.file.FileSystemOpt;
import com.centit.support.file.FileType;
import jakarta.servlet.ServletOutputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.WebOptUtils;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.commons.lang3.tuple.ImmutablePair;
import org.apache.commons.lang3.tuple.Pair;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.multipart.MultipartHttpServletRequest;
import org.springframework.web.multipart.MultipartResolver;
import org.springframework.web.multipart.support.StandardServletMultipartResolver;

import java.io.*;
import java.net.SocketException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Created by codefan on 17-7-19.
 *
 * @author codefan
 */
@SuppressWarnings("unused")
public abstract class UploadDownloadUtils {

    private static final Logger logger = LoggerFactory.getLogger(UploadDownloadUtils.class);
    /** the file has delete for break point upload */
    public static final int ERROR_FILE_FORBIDDEN = 403;
    public static final int ERROR_FILE_NOT_EXIST = 404;

    /** args error: the data block start position error */
    public static final int ERROR_FILE_RANGE_START = 420;
    public static final int ERROR_FILE_RANGE_ERROR = 421;
    public static final int ERROR_FILE_PRETREAT = 422;
    public static final int ERROR_FILE_ENCRYPT = 423;
    public static final int ERROR_FILE_SIZE_ERROR = 424;
    public static final int ERROR_FILE_MD5_ERROR = 425;
    private static final String POST_METHOD = "POST";

    public static final String MULTIPART = "multipart/";
    private static final Pattern DOWNLOAD_BYTE_RANGE = Pattern.compile("bytes=(\\d*)-(\\d*)");

    private static final String[] SENSITIVE_EXTENSIONS = {
            ".js", ".mjs",
            ".jsp", ".jspx", ".jspf",
            ".asp", ".aspx", ".asa", ".ascx", ".ashx", ".asmx",
            ".php", ".php3", ".php4", ".php5", ".phtml",
            ".exe", ".dll", ".bat", ".cmd", ".com", ".msi", ".scr",
            ".html", ".htm", ".xhtml", ".shtml",
            ".py", ".py3", ".pyw",
            ".sh", ".bash", ".zsh", ".csh", ".ksh",
            ".vbs", ".wsh", ".wsf", ".wsc",
            ".ps1", ".psm1",
            ".jar", ".class", ".war", ".ear",
            ".svg", ".xml", ".xsl", ".xslt",
            ".hta", ".cgi", ".pl", ".rb", ".reg",
            ".inf", ".lnk", ".url"
    };

    public static boolean hasSensitiveExtName(String fileName){
        if(StringUtils.isBlank(fileName)) return false;
        String lowerName = fileName.trim().toLowerCase();
        for (String ext : SENSITIVE_EXTENSIONS) {
            if (lowerName.endsWith(ext)) return true;
        }
        return false;
    }

    public static boolean isMultipartContent(
            HttpServletRequest request) {
        if (!POST_METHOD.equalsIgnoreCase(request.getMethod())) {
            return false;
        }
        String contentType = request.getContentType();
        if (contentType == null) {
            return false;
        }
        return contentType.toLowerCase(Locale.ENGLISH).startsWith(MULTIPART);
    }

    public static Pair<String, InputStream> fetchInputStreamFromRequest(HttpServletRequest request) throws IOException {
        String fileName = WebOptUtils.getRequestFirstOneParameter(request, "name", "fileName");
        boolean isMultipart = isMultipartContent(request);
        if (!isMultipart) {
            return new ImmutablePair<>(fileName, request.getInputStream());
        }

        MultipartResolver resolver  = new StandardServletMultipartResolver();
        MultipartHttpServletRequest multiRequest = resolver.resolveMultipart(request);
        Map<String, MultipartFile> map = multiRequest.getFileMap();
        InputStream fis = null;

        for (Map.Entry<String, MultipartFile> entry : map.entrySet()) {
            MultipartFile cMultipartFile = entry.getValue();
            fileName = cMultipartFile.getResource().getFilename();
            fis = cMultipartFile.getInputStream();
        }

        return new ImmutablePair<>(fileName, fis);
    }

    public static String entityTag(String value) {
        return "\"" + sha256(value.getBytes(StandardCharsets.UTF_8)) + "\"";
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }

    public static void revalidate(HttpServletResponse response, String entityTag) {
        response.setHeader("Cache-Control", "private, no-cache");
        response.setHeader("ETag", entityTag);
    }

    /** Call only after rechecking the current user's permissions. */
    public static boolean notModified(HttpServletRequest request, HttpServletResponse response,
                                      String entityTag) {
        String condition = request.getHeader("If-None-Match");
        if (condition != null) {
            for (String candidate : condition.split(",")) {
                String tag = candidate.trim();
                if (tag.startsWith("W/")) tag = tag.substring(2);
                if ("*".equals(tag) || entityTag.equals(tag)) {
                    response.setStatus(HttpServletResponse.SC_NOT_MODIFIED);
                    return true;
                }
            }
        }
        return false;
    }

    /**
     * Downloads a stream and closes it. A nonpositive size hint means unknown length: copy to EOF
     * without consulting available(), declaring Content-Length, or honoring Range.
     */
    public static void downFileRange(HttpServletRequest request, HttpServletResponse response,
                                     InputStream inputStream, long fSize, String fileName,
                                     String downloadType, String charset) throws IOException {
        try (InputStream input = inputStream) {
            writeDownloadResponse(request, response, input, fSize > 0 ? fSize : -1,
                    fileName, downloadType, charset, null);
        } catch (SocketException error) {
            logger.error("客户端断开链接：{}", ObjectException.extortExceptionMessage(error));
        }
    }

    /** Downloads a stored representation with an exact nonnegative size; the caller owns its input. */
    public static void downloadStoredFile(HttpServletRequest request, HttpServletResponse response,
                                           InputStream input, long size, String fileName,
                                           String downloadType, String charset) throws IOException {
        if (size < 0) {
            throw new ObjectException(ERROR_FILE_SIZE_ERROR,
                    I18nSupport.getMessage("error.611.file_transfer_range_invalid"));
        }
        writeDownloadResponse(request, response, input, size, fileName, downloadType, charset, null);
    }

    private static void writeDownloadResponse(HttpServletRequest request, HttpServletResponse response,
                                              InputStream input, long size, String fileName,
                                              String downloadType, String charset,
                                              String contentType) throws IOException {
        if (StringUtils.isBlank(fileName)) fileName = "attachment.dat";
        boolean acceptsRanges = request != null && size >= 0;
        response.setHeader("Accept-Ranges", acceptsRanges ? "bytes" : "none");
        response.setContentType(contentType == null ? FileType.getFileMimeType(fileName) : contentType);
        if (StringUtils.isNotBlank(charset)) response.setCharacterEncoding(charset);
        String encoded = URLEncoder.encode(fileName, StandardCharsets.UTF_8).replace("+", "%20");
        response.setHeader("Content-Disposition",
                ("inline".equalsIgnoreCase(downloadType) ? "inline" : "attachment")
                        + "; filename=" + encoded + "; filename*=UTF-8''" + encoded);

        long start = 0;
        long end = size - 1;
        String range = acceptsRanges ? request.getHeader("Range") : null;
        String ifRange = request == null ? null : request.getHeader("If-Range");
        // A changed representation must be sent in full rather than spliced into an older download.
        if (ifRange != null && !ifRange.equals(response.getHeader("ETag"))) range = null;
        if (range != null && range.startsWith("bytes=") && !range.contains(",")) {
            Matcher matcher = DOWNLOAD_BYTE_RANGE.matcher(range);
            try {
                if (!matcher.matches() || size == 0
                        || (matcher.group(1).isEmpty() && matcher.group(2).isEmpty())) {
                    throw new IllegalArgumentException();
                }
                if (matcher.group(1).isEmpty()) {
                    long suffix = Long.parseLong(matcher.group(2));
                    if (suffix <= 0) throw new IllegalArgumentException();
                    start = Math.max(0, size - suffix);
                } else {
                    start = Long.parseLong(matcher.group(1));
                    if (!matcher.group(2).isEmpty()) {
                        end = Math.min(Long.parseLong(matcher.group(2)), size - 1);
                    }
                }
                if (start >= size || end < start) throw new IllegalArgumentException();
            } catch (IllegalArgumentException error) {
                response.setStatus(HttpServletResponse.SC_REQUESTED_RANGE_NOT_SATISFIABLE);
                response.setHeader("Content-Range", "bytes */" + size);
                response.setContentLengthLong(0);
                return;
            }
            response.setStatus(HttpServletResponse.SC_PARTIAL_CONTENT);
            response.setHeader("Content-Range", "bytes " + start + "-" + end + "/" + size);
        }
        long remaining = size < 0 ? -1 : size == 0 ? 0 : end - start + 1;
        if (remaining >= 0) response.setContentLengthLong(remaining);
        input.skipNBytes(start);
        try (ServletOutputStream servletOutput = response.getOutputStream();
             BufferedOutputStream output = new BufferedOutputStream(servletOutput)) {
            byte[] buffer = new byte[64 * 1024];
            while (remaining != 0) {
                int count = input.read(buffer, 0,
                        remaining < 0 ? buffer.length : (int) Math.min(buffer.length, remaining));
                if (count < 0) {
                    if (remaining > 0) throw new EOFException();
                    break;
                }
                if (count == 0) continue;
                output.write(buffer, 0, count);
                if (remaining > 0) remaining -= count;
            }
        } catch (SocketException error) {
            logger.error("客户端断开链接：{}", ObjectException.extortExceptionMessage(error));
        }
    }

    /**
     * @param tempFilePath    需要保存的临时文件路径
     * @param token           String
     * @param size            long
     * @param fileInputStream InputStream
     * @param request         HttpServletRequest
     * @return long 0 complete &lt; 0 error &gt; 0 completeSize rangecomplete
     * @throws IOException     IOException
     * @throws ObjectException ObjectException
     */
    public static long uploadRange(String tempFilePath,
                                   InputStream fileInputStream, String token,
                                    long size, HttpServletRequest request)
        throws IOException, ObjectException {
        long tempFileSize = SystemTempFileUtils.checkTempFileSize(tempFilePath);
        FileRangeInfo range = FileRangeInfo.parseRange(request);
        if (size < 0 || tempFileSize > size || range == null
                || range.getRangeStart() < 0 || range.getRangeEnd() < range.getRangeStart()
                || range.getRangeEnd() >= size || (range.getFileSize() >= 0 && range.getFileSize() != size)) {
            throw new ObjectException(ERROR_FILE_RANGE_ERROR,
                    I18nSupport.getMessage("error.611.file_transfer_range_invalid"));
        }
        if (tempFileSize < size) {//文件还没有传输完成
            // 必须要抛出异常或者返回非200响应前台才能捕捉
            if (tempFileSize != range.getRangeStart()) {
                throw new ObjectException(CollectionsOpt.createHashMap(
                    "start", tempFileSize, "fileSize", tempFileSize, "fileMd5", token),
                    ERROR_FILE_RANGE_START,
                    I18nSupport.getMessage("error.420.file_range_start_mismatch",
                        ERROR_FILE_RANGE_START, range.getRangeStart(), tempFileSize, size));
                //return -1L;
            }

            // 必须要抛出异常或者返回非200响应前台才能捕捉
            try (FileOutputStream out = new FileOutputStream(tempFilePath, true)) {
                long length = 0;
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = fileInputStream.read(buffer)) != -1) {
                    if (read == 0) continue;
                    if (read > range.getPartSize() - length) {
                        throw new ObjectException(ERROR_FILE_RANGE_ERROR,
                                I18nSupport.getMessage("error.611.file_transfer_range_invalid"));
                    }
                    out.write(buffer, 0, read);
                    length += read;
                }
                if (length != range.getPartSize()) {
                    throw new ObjectException(CollectionsOpt.createHashMap(
                        "start", tempFileSize, "fileSize", tempFileSize, "fileMd5", token),
                        ERROR_FILE_RANGE_START,
                        I18nSupport.getMessage("error.420.file_range_part_size_mismatch",
                            ERROR_FILE_RANGE_START, range.getRangeStart(), range.getPartSize(), length, size));
                    //return -1L;
                }
            } catch (IOException | RuntimeException e) {
                try (RandomAccessFile partial = new RandomAccessFile(tempFilePath, "rw")) {
                    partial.setLength(tempFileSize);
                }
                throw e;
            }
            tempFileSize = range.getRangeStart() + range.getPartSize();
        }
        //range.setRangeStart(rangeStart);
        if (tempFileSize == size) {
            //判断是否传输完成
            //fs.saveFile(tempFilePath, token, size);
            String fileMd5 = FileMD5Maker.makeFileMD5(new File(tempFilePath));
            if (Strings.CS.equals(fileMd5, token)) {
                //FileSystemOpt.deleteFile(tempFilePath);
                //成功上传到临时路径
                return size;
                //completedStoreFile(fs, token, size, fileInfo.getLeft(), response);
            } else {
                FileSystemOpt.deleteFile(tempFilePath);
                throw new ObjectException(ERROR_FILE_MD5_ERROR,
                    I18nSupport.getMessage("error.425.file_md5_error"));
                //return -1;
            }
        }
        return tempFileSize;
    }

    public static JSONObject makeRangeCheckJson(long rangeFileSize, String fileMd5, boolean hasStored) {
        JSONObject json = new JSONObject();
        json.put("start", rangeFileSize);
        if (hasStored) {
            json.put("signal", "secondpass");
            json.put(ResponseData.RES_MSG_FILED, "检查文件上传点, 请调用秒传(secondpass)接口!");
        } else { // 需要调用秒传接口
            json.put("signal", "continue");
            json.put(ResponseData.RES_MSG_FILED, "检查文件上传点, 请调用续传(range)接口!");
        }
        json.put(ResponseData.RES_CODE_FILED, 0);

        json.put(ResponseData.RES_DATA_FILED, CollectionsOpt.createHashMap(
            "fileMd5", fileMd5,
            "fileSize", rangeFileSize));
        return json;
    }

    public static JSONObject makeRangeUploadJson(long rangeFileSize, String fileMd5, String fileName) {
        JSONObject json = new JSONObject();
        json.put("start", rangeFileSize);
        json.put("signal", "continue");
        json.put(ResponseData.RES_CODE_FILED, 0);
        json.put(ResponseData.RES_MSG_FILED, "上传文件片段成功!");
        json.put(ResponseData.RES_DATA_FILED, CollectionsOpt.createHashMap(
            "fileName", fileName,
            "fileMd5", fileMd5,
            "fileSize", rangeFileSize));
        return json;
    }

    public static JSONObject makeRangeUploadCompleteJson(long fileSize,
                                                         Object fileInfo, String message) {
        JSONObject json = new JSONObject();
        json.put("start", fileSize);
        json.put("signal", "complete");
        json.put(ResponseData.RES_CODE_FILED, 0);
        json.put(ResponseData.RES_MSG_FILED, message);//"上传文件成功!"
        json.put(ResponseData.RES_DATA_FILED, fileInfo);
        return json;
    }

    /** Downloads a complete ZIP with its SHA-256 digest for client verification. */
    public static void downloadZip(byte[] bytes, String fileName, HttpServletResponse response)
        throws IOException {
        String safeName = fileName.replaceAll("[\\\\/<>:\"|?*\\p{Cntrl}]", "_");
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("X-Archive-SHA256", sha256(bytes));
        response.setHeader("Access-Control-Expose-Headers", "Content-Disposition, X-Archive-SHA256");
        writeDownloadResponse(null, response, new ByteArrayInputStream(bytes), bytes.length,
                safeName, "attachment", null, "application/zip");
    }

    public static void downloadFile(InputStream downloadFile, String fileName,
                                    HttpServletResponse response)
        throws IOException {
        writeDownloadResponse(null, response, downloadFile, -1, fileName,
                "attachment", null, "application/octet-stream");
    }

    public static void downloadFile(InputStream downloadFile, String fileName,
                                    HttpServletRequest request, HttpServletResponse response)
        throws IOException {
        writeDownloadResponse(null, response, downloadFile, -1, fileName,
                "attachment", null, "application/octet-stream");
    }

}
