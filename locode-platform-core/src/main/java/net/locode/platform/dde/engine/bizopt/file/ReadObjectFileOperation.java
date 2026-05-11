package net.locode.platform.dde.engine.bizopt.file;

import com.alibaba.fastjson2.JSON;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileIOOpt;
import com.centit.support.xml.XMLObject;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.InputStream;

/**
 * type: objRead
     * 读取对象文件操作
 * 支持从文件中读取 JSON 或 XML 格式的对象数据
 *
 * @author codefan@sina.com
 */
@Service("readObjectFileOperation")
public class ReadObjectFileOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(ReadObjectFileOperation.class);

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * 读取对象文件（JSON 或 XML 格式）
     * file: "文件数据源，支持 JSON 和 XML 格式",
     * fileType: "文件类型，json 或 xml，默认为 json"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 解析后的对象数据
     * @throws Exception 处理异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        // 获取文件参数（从 file 参数获取）
        FileDataSet fileDataSet = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "file");
        if (fileDataSet == null) {
            logger.error("File data source not found: file");
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"file"}, dataOptContext.getLocale()));
        }
        // 获取文件类型参数，默认为 json
        String fileType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "fileType", "json");
        try (InputStream inputStream = fileDataSet.getFileInputStream()) {
            if (inputStream == null) {
                logger.error("File input stream is null for file: {}", fileDataSet.getFileName());
                return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                        messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"file"}, dataOptContext.getLocale()));
            }
            // 读取文件内容为字符串
            String objString = FileIOOpt.readStringFromInputStream(inputStream);
            if (StringUtils.isBlank(objString)) {
                //logger.warn("File content is empty: {}", fileDataSet.getFileName());
                bizModel.putDataSet(bizOptNode.getId(), null);
                return BizOptUtil.createResponseSuccessData(0);
            }
            // 根据文件类型解析内容
            Object simpleDataSet;
            if ("xml".equalsIgnoreCase(fileType)) {
                simpleDataSet = XMLObject.xmlStringToObject(objString);
                //logger.debug("Successfully parsed XML file: {}", fileDataSet.getFileName());
            } else {
                simpleDataSet = JSON.parse(objString);
                //logger.debug("Successfully parsed JSON file: {}", fileDataSet.getFileName());
            }
            bizModel.putDataSet(bizOptNode.getId(), simpleDataSet);
            return BizOptUtil.createResponseSuccessData(1);

        } catch (IOException e) {
            logger.error("Failed to read object file: {}", fileDataSet.getFileName(), e);
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_PROCESS_FAILED,
                    messageSource.getMessage("error.file_read_failed", new String[]{fileDataSet.getFileName()}, dataOptContext.getLocale()));
        } catch (Exception e) {
            logger.error("Failed to parse object file: {}", fileDataSet.getFileName(), e);
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_PROCESS_FAILED,
                    messageSource.getMessage("error.file_parse_failed", new String[]{fileDataSet.getFileName()}, dataOptContext.getLocale()));
        }
    }
}
