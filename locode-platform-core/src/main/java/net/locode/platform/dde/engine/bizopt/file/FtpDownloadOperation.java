package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.net.ftp.FTPClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;

@Service("ftpDownloadOperation")
public class FtpDownloadOperation extends FtpOperationUtil implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(FtpDownloadOperation.class);

    @Autowired
    private MessageSource messageSource;

    /**
     * type: ftpDownload
     * 从 FTP 服务器下载文件
     * ftpServerId : "FTP 服务器资源ID String",
     * filePath : "FTP 服务器上的文件路径 String 模板，默认为根目录 /",
     * fileName : "要下载的文件名 String 模板"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 下载的文件
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        String ftpServiceId = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "ftpServerId", null);
        if (StringUtils.isBlank(ftpServiceId)) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"ftpServerId"}, dataOptContext.getLocale()));
        }
        DataService ftpService = metaDataCache.getDataService(ftpServiceId);
        if (ftpService == null) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"ftpServerId"}, dataOptContext.getLocale()));
        }
        String filePath = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "filePath", null);
        String fileName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "fileName", null);
        if (StringUtils.isBlank(fileName)) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"fileName"}, dataOptContext.getLocale()));
        }

        try {
            long nodeTimeout = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "timeOut", -1);
            long resourceTimeout = com.centit.support.algorithm.NumberBaseOpt.castObjectToLong(
                ftpService.getExtProp("timeout"), -1L);
            long effectiveTimeout = dataOptContext.effectiveTimeoutMillis(nodeTimeout, resourceTimeout);
            dataOptContext.checkExecutionAllowed();
            FTPClient ftpClient = getFtp(ftpService, effectiveTimeout);
            try {
                String fullFileName = FtpOperationUtil.mergeFileName(ftpService, filePath, fileName);
                ByteArrayOutputStream outputStream = new ByteArrayOutputStream();
                long maxBytes = dataOptContext.getExecutionLimits() == null
                    ? -1L : dataOptContext.getExecutionLimits().getMaxBytes();
                OutputStream boundedOutput = new OutputStream() {
                    @Override
                    public void write(int value) throws IOException {
                        ensureCapacity(1);
                        outputStream.write(value);
                    }

                    @Override
                    public void write(byte[] bytes, int offset, int length) throws IOException {
                        ensureCapacity(length);
                        outputStream.write(bytes, offset, length);
                    }

                    private void ensureCapacity(int length) throws IOException {
                        if (maxBytes >= 0 && outputStream.size() > maxBytes - length) {
                            throw new IOException("DDE FTP 文件大小超过限额");
                        }
                    }
                };
                boolean retrieved = ftpClient.retrieveFile(fullFileName, boundedOutput);
                if (!retrieved) {
                    logger.error("Failed to download file: {} from FTP path: {}", fileName, filePath);
                    return BizOptUtil.createResponseData(0, 1,
                            ResponseData.ERROR_PROCESS_FAILED,
                            messageSource.getMessage("error.download.failed", null, dataOptContext.getLocale()));
                }

                FileDataSet fileDataSet = new FileDataSet(fileName, outputStream.size(), outputStream);
                dataOptContext.markOutputChecked(fileDataSet.getData(), 1, outputStream.size());
                //fileDataSet.setFieldValue("changeDir", changeDir);
                bizModel.putDataSet(bizOptNode.getId(), fileDataSet.getData());
                return BizOptUtil.createResponseSuccessData(1);
            } finally {
                FtpOperationUtil.closeFtp(ftpClient);
            }
        } catch (IOException e) {
            logger.error("FTP download error: {}", e.getMessage(), e);
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_PROCESS_FAILED, e.getMessage());
        }
    }
}
