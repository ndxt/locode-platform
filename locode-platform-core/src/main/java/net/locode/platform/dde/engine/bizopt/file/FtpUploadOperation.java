package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DdeDeadlineInputStream;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.DataService;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.net.ftp.FTPClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.InputStream;

@Service("ftpUploadOperation")
public class FtpUploadOperation extends FtpOperationUtil implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(FtpUploadOperation.class);

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: ftpUpload
     * 上传文件到 FTP 服务器
     * ftpServerId : "FTP 服务器资源ID String",
     * file : "文件数据源",
     * filePath : "FTP 服务器上的目标路径 String 模板，默认为根目录 /"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 上传状态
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
        FileDataSet fileData = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "file");
        if (fileData == null) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"file"}, dataOptContext.getLocale()));
        }
        String filePath = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "filePath", null);
        try {
            long nodeTimeout = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "timeOut", -1);
            long resourceTimeout = com.centit.support.algorithm.NumberBaseOpt.castObjectToLong(
                ftpService.getExtProp("timeout"), -1L);
            long effectiveTimeout = dataOptContext.effectiveTimeoutMillis(nodeTimeout, resourceTimeout);
            dataOptContext.checkExecutionAllowed();
            FTPClient ftpClient = getFtp(ftpService, effectiveTimeout);
            try {
                String fullFileName = FtpOperationUtil.mergeFileName(ftpService, filePath, fileData.getFileName());
                boolean uploaded;
                try (InputStream inputStream = fileData.getFileInputStream()) {
                    uploaded = ftpClient.storeFile(fullFileName,
                        new DdeDeadlineInputStream(inputStream, dataOptContext));
                }
                if (!uploaded) {
                    logger.error("Failed to upload file: {} to FTP path: {}", fileData.getFileName(), filePath);
                    return BizOptUtil.createResponseData(0, 1,
                            ResponseData.ERROR_PROCESS_FAILED,
                            messageSource.getMessage("error.upload.failed", null, dataOptContext.getLocale()));
                }
                bizModel.putDataSet(bizOptNode.getId(), fileData.getData());
                return BizOptUtil.createResponseSuccessData(1);
            } finally {
                FtpOperationUtil.closeFtp(ftpClient);
            }
        } catch (Exception e) {
            logger.error("FTP upload error: {}", e.getMessage(), e);
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_PROCESS_FAILED, e.getMessage());
        }
    }
}
