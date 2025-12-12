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
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.resource.po.ResourceInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.net.ftp.FTPClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

@Service("ftpDownloadOperation")
public class FtpDownloadOperation extends FtpOperationUtil implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(FtpDownloadOperation.class);

    /**
     * 从 FTP 服务器下载文件
     * serverId : "FTP 服务器资源ID String",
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

        String ftpServiceId = bizOptNode.getStringParam(varTrans, "serverId", null);
        if (StringUtils.isBlank(ftpServiceId)) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    dataOptContext.getI18nMessage("dde.604.data_source_not_found2", "serverId"));
        }
        ResourceInfo ftpService = metaDataCache.getResourceInfo(ftpServiceId);
        if (ftpService == null) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    dataOptContext.getI18nMessage("dde.604.data_source_not_found2", "serverId"));
        }
        String filePath = bizOptNode.getStringParam(varTrans, "filePath", null);
        String fileName = bizOptNode.getStringParam(varTrans, "fileName", null);
        if (StringUtils.isBlank(fileName)) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    dataOptContext.getI18nMessage("dde.604.data_source_not_found2", "fileName"));
        }

        try {
            FTPClient ftpClient = getFtp(ftpService);
            String pathEncoding = StringBaseOpt.castObjectToString(ftpService.getExtProp("pathEncoding"));
            if (StringUtils.isNotBlank(pathEncoding)) {
                if(StringUtils.isNotBlank(filePath)) {
                    filePath = new String(filePath.getBytes(pathEncoding), StandardCharsets.ISO_8859_1);
                }
                fileName = new String(fileName.getBytes(pathEncoding), StandardCharsets.ISO_8859_1);
            }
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
            ByteArrayOutputStream outputStream = new ByteArrayOutputStream();

            boolean retrieved = ftpClient.retrieveFile(fileName, outputStream);
            if (!retrieved) {
                logger.error("Failed to download file: {} from FTP path: {}", fileName, filePath);
                return BizOptUtil.createResponseData(0, 1,
                        ResponseData.ERROR_PROCESS_FAILED,
                        dataOptContext.getI18nMessage("error.download.failed"));
            }

            FileDataSet fileDataSet = new FileDataSet(fileName, outputStream.size(), outputStream);
            //fileDataSet.setFieldValue("changeDir", changeDir);
            bizModel.putDataSet(bizOptNode.getId(), fileDataSet.getData());
            return BizOptUtil.createResponseSuccessData(1);
        } catch (IOException e) {
            logger.error("FTP download error: {}", e.getMessage(), e);
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_PROCESS_FAILED, e.getMessage());
        }
    }
}
