package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.json.JSONTransformer;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.file.service.FileInfoOpt;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.ResourceInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.net.ftp.FTPClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

@Service("ftpUploadOperation")
public class FtpUploadOperation extends FtpOperationUtil implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(FtpUploadOperation.class);

    @Autowired
    private FileInfoOpt fileInfoOpt;

    /**
     * 上传文件到 FTP 服务器
     * serverId : "FTP 服务器资源ID String",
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

        String ftpServiceId = bizOptNode.getStringParam(varTrans, "ftpService", null);
        if (StringUtils.isBlank(ftpServiceId)) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    dataOptContext.getI18nMessage("dde.604.data_source_not_found2", "ftpService"));
        }
        ResourceInfo ftpService = metaDataCache.getResourceInfo(ftpServiceId);
        if (ftpService == null) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    dataOptContext.getI18nMessage("dde.604.data_source_not_found2", "serverId"));
        }
        FileDataSet fileData = bizOptNode.getFileParam(varTrans, fileInfoOpt, "file");
        if (fileData == null) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    dataOptContext.getI18nMessage("dde.604.data_source_not_found2", "file"));
        }
        String filePath = bizOptNode.getStringParam(varTrans, "filePath", null);
        try {
            FTPClient ftpClient = getFtp(ftpService);
            String fileName = fileData.getFileName();
            if(StringUtils.isNotBlank(filePath)) {
                boolean changeDir = ftpClient.changeWorkingDirectory(filePath);
                //这个标记changeDir切换目录是哦服成功，如果不成功需要在文件名上添加路径，否则位置不对
                if (!changeDir && !"/".equals(filePath)) {
                    if (filePath.endsWith("/")) {// || filePath.endsWith("\\")
                        fileName = filePath + fileName;
                    } else {
                        fileName = filePath + "/" + fileName;
                    }
                }
            }
            boolean uploaded = ftpClient.storeFile(fileName, fileData.getFileInputStream());

            if (!uploaded) {
                logger.error("Failed to upload file: {} to FTP path: {}", fileData.getFileName(), filePath);
                return BizOptUtil.createResponseData(0, 1,
                        ResponseData.ERROR_PROCESS_FAILED,
                        dataOptContext.getI18nMessage("error.upload.failed"));
            }
            bizModel.putDataSet(bizOptNode.getId(), fileData.getData());
            return BizOptUtil.createResponseSuccessData(1);
        } catch (Exception e) {
            logger.error("FTP upload error: {}", e.getMessage(), e);
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_PROCESS_FAILED, e.getMessage());
        }
    }
}
