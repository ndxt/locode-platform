package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileType;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.compress.archivers.zip.ZipArchiveEntry;
import org.apache.commons.compress.archivers.zip.ZipArchiveOutputStream;
import org.apache.commons.compress.archivers.zip.ZipFile;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.*;

@Service("zipUnzipOperation")
public class ZipUnzipOperation implements BizOperation {
    private static final Logger logger = LoggerFactory.getLogger(ZipUnzipOperation.class);

    @Autowired
    private FileManager fileManager;

    /**
     * type: zip
     * 压缩和解压文件
     * optType : "zip | unzip",
     * fileData :{ // 待解压或者压缩的文件(S)， optType = zip 时，可能是多个文件
     *    "__type__": "variable",
     *    "value": "变量， 数据集就用这个",
     *}，
     * fileName : "压缩后文件名 optType = zip",
     *
     * @param bizModel 业务模型
     * @param bizOptNode 业务操作JSON
     * @param dataOptContext 数据操作上下文
     * @return 压缩文件数据集
     * @throws Exception 压缩失败
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        // zip / unzip
        String optType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "optType", "zip");
        //暂时不支持 加密算法
        //String password = BuiltInOperation.getJsonFieldString(bizOptJson, "password", "");
        if("zip".equals(optType)){
            List<FileDataSet> files = OptNodeParamUtil.getFileListParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "fileData");
            if(files.isEmpty()){
                throw new ObjectException(ObjectException.EMPTY_RESULT_EXCEPTION,
                        I18nSupport.getMessage("dde.604.file_data_fetch_failed", dataOptContext.getLocale()));
            }
            String fileName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "fileName", null);
            if(StringUtils.isBlank(fileName)) {
                fileName = DatetimeOpt.convertDateToString(DatetimeOpt.currentUtilDate(),"yyyyMMDD_HHmm") + ".zip";
            }
            FileDataSet fileDataSet = zipFileDatasetList(fileName, files);
            bizModel.putDataSet(bizOptNode.getId(), fileDataSet.getData());
            return BizOptUtil.createResponseSuccessData(1);
        } else { // unzip
            FileDataSet zipDataset = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "fileData");
            List<Map<String, Object>> filesData = unzipFileDatasetList(zipDataset);
            bizModel.putDataSet(bizOptNode.getId(), filesData);
            return BizOptUtil.createResponseSuccessData(filesData.size());
        }
    }

    public static FileDataSet zipFileDatasetList(String fileName, List<FileDataSet> files) {
        long totalSize = 0;
        // 计算总文件大小并检查限制
        for (FileDataSet ds : files) {
            long fileSize = ds.getFileSize();
            if (fileSize > 0) {
                totalSize += fileSize;
            }
            // 单个文件大小检查可在此添加
        }
        // 检查可用内存
        Runtime runtime = Runtime.getRuntime();
        long availableMemory = runtime.maxMemory() - (runtime.totalMemory() - runtime.freeMemory());
        if (totalSize > availableMemory * 0.8) { // 使用不超过80%可用内存
            throw new ObjectException(ObjectException.DATA_NOT_INTEGRATED,
                    I18nSupport.getMessage("dde.611.insufficient_memory_for_zip"));
        }
        FileDataSet fileDataset = new FileDataSet();
        // 使用临时文件进行流式处理，避免内存溢出
        File tempZipFile = null;
        try {
            tempZipFile = File.createTempFile("zip_", ".tmp");
            try (FileOutputStream fos = new FileOutputStream(tempZipFile);
                 ZipArchiveOutputStream out = new ZipArchiveOutputStream(fos)) {

                out.setEncoding("UTF-8");
                out.setCreateUnicodeExtraFields(ZipArchiveOutputStream.UnicodeExtraFieldPolicy.ALWAYS);
                Map<String, Integer> fileNameMap = new HashMap<>(files.size() + 4);
                // 缓冲区复用
                byte[] buffer = new byte[8192];
                for (FileDataSet ds : files) {
                    try (InputStream inputStream = ds.getFileInputStream()) {
                        if (inputStream == null) {
                            continue;
                        }
                        //添上目录可以层级压缩 如果是从文件系统中下载的文件，需要对路径进行处理，删除掉路径前面相同的部分
                        String fn = ds.getFileNameWithPath();
                        while (fileNameMap.containsKey(fn)) {
                            int copies = fileNameMap.get(fn) + 1;
                            fileNameMap.put(fn, copies);
                            fn = FileType.truncateFileExtNameWithPath(fn) + "(" + copies + ")." +
                                    FileType.getFileExtName(fn);
                        }
                        fileNameMap.put(fn, 1);
                        ZipArchiveEntry zipEntry = new ZipArchiveEntry(fn);
                        out.putArchiveEntry(zipEntry);

                        int len;
                        while ((len = inputStream.read(buffer)) > 0) {
                            out.write(buffer, 0, len);
                        }
                        out.closeArchiveEntry();
                    } catch (Exception e) {
                        throw new ObjectException(ObjectException.DATA_NOT_INTEGRATED,
                                I18nSupport.getMessage("dde.611.zip_file_error", e.getMessage()), e);
                    }
                }
            } catch (IOException e) {
                throw new ObjectException(ObjectException.DATA_NOT_INTEGRATED,
                        I18nSupport.getMessage("dde.611.zip_multiple_files_error", e.getMessage()), e);
            }
            // 将临时文件内容读取到内存中返回
            try (FileInputStream fis = new FileInputStream(tempZipFile);
                 ByteArrayOutputStream outBuf = new ByteArrayOutputStream()) {

                byte[] buffer = new byte[8192];
                int len;
                while ((len = fis.read(buffer)) > 0) {
                    outBuf.write(buffer, 0, len);
                }
                fileDataset.setFileContent(fileName, outBuf.size(), outBuf);
            }

        } catch (IOException e) {
            throw new ObjectException(ObjectException.DATA_NOT_INTEGRATED,
                    I18nSupport.getMessage("dde.611.create_temp_file_failed", e.getMessage()), e);
        } finally {
            // 确保临时文件被删除
            if (tempZipFile != null && tempZipFile.exists()) {
                try {
                    Files.delete(tempZipFile.toPath());
                } catch (IOException e) {
                    // 记录日志但不中断流程
                }
            }
        }
        return fileDataset;
    }

    private static List<Map<String, Object>> unzipFileDatasetList(FileDataSet zipFileDataset) throws IOException {
        //String fileName = tempPath + File.separatorChar + UuidOpt.getUuidAsString32() + ".zip";
        //FileIOOpt.writeInputStreamToFile(zipFileDataset.getFileInputStream(), fileName);
        List<Map<String, Object>> files = new ArrayList<>();
        // 使用 Apache Commons Compress，自动处理编码问题new ZipFile(new File(fileName))
        try (ZipFile zip = ZipFile.builder().setInputStream(zipFileDataset.getFileInputStream())
                .setCharset(StandardCharsets.UTF_8).get()) {
            // 使用 Enumeration 的传统遍历方式
            Enumeration<ZipArchiveEntry> entries = zip.getEntries();
            while (entries.hasMoreElements()) {
                ZipArchiveEntry entry = entries.nextElement();
                String zipEntryName = entry.getName();
                if (entry.isDirectory()) continue;
                try (InputStream in = zip.getInputStream(entry);
                     ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buf1 = new byte[1024];
                    int len;
                    while ((len = in.read(buf1)) > 0) {
                        out.write(buf1, 0, len);
                    }
                    FileDataSet fileDataSet = new FileDataSet(zipEntryName, out.size(), out);
                    files.add(fileDataSet.getData());
                } catch (Exception e) {
                    // 处理单个文件异常，继续处理其他文件
                    logger.error("解压文件报错：{}", e.getMessage(), e);
                }
            }
        }
        return files;
    }

}
