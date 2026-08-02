package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.common.ObjectException;
import com.centit.support.file.CsvFileIO;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.*;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.ResponseData;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.InputStream;
import java.util.List;
import java.util.Map;

/**
 * type: csvRead
     * 读取 CSV 文件操作
 * @author codefan@sina.com
 */
@Service("readCsvOperation")
public class ReadCsvOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(ReadCsvOperation.class);

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * 读取 CSV 文件并解析为数据集
     * file: "CSV 文件数据源",
     * charset : "UTF-8 | GBK | GB2312 CSV 文件编码",
     * firstRowAsHeader : "true | false 是否第一行是标题行",
     * header: "column1,column2,column3 CSV 文件的列名，多个列用逗号分隔 ",
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果
     * @throws Exception 处理异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        dataOptContext.recordCurrentInputCount(0);
        dataOptContext.recordCurrentTruncated(false);
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        FileDataSet fileDataSet = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "file");
        if (fileDataSet == null) {
            logger.error("CSV file not found for parameter 'file'");
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"file"}, dataOptContext.getLocale()));
        }

        dataOptContext.checkExecutionAllowed();
        InputStream rawInputStream = fileDataSet.getFileInputStream();
        if (rawInputStream == null) {
                logger.error("Failed to get input stream from CSV file: {}", fileDataSet.getFileName());
                return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                        messageSource.getMessage("dde.604.data_source_not_found2", new String[]{fileDataSet.getFileName()}, dataOptContext.getLocale()));
        }
        try (InputStream inputStream = new DdeDeadlineInputStream(rawInputStream, dataOptContext)) {
            List<String> headers = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "header");
            boolean firstRowAsHeader = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "firstRowAsHeader",
                    headers==null || headers.isEmpty());
            if(!firstRowAsHeader && (headers==null || headers.isEmpty())){
                return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR,
                        messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"header"}, dataOptContext.getLocale()));
            }
            String charset = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "charset", "UTF-8");
            try {
                List<Map<String, Object>> resultData = CsvFileIO.readDataFromInputStream(inputStream,
                        firstRowAsHeader, headers,  charset);
                dataOptContext.recordCurrentInputCount(resultData.size());
                dataOptContext.checkInputRows(resultData.size());
                dataOptContext.checkOutputForPublication(resultData, resultData.size());
                bizModel.putDataSet(bizOptNode.getId(), resultData);
                //logger.debug("Successfully loaded CSV file: {}, rows: {}", fileDataSet.getFileName(), resultData.size());
                return BizOptUtil.createResponseSuccessData(DataSetOptUtil.fetchDataSize(resultData));
            } catch (Exception e) {
                logger.error("Failed to parse CSV file: {}", fileDataSet.getFileName(), e);
                return BizOptUtil.createResponseData(0, 1,
                        ResponseData.ERROR_PROCESS_FAILED,
                        messageSource.getMessage("error.process.failed", new String[]{e.getMessage()}, dataOptContext.getLocale()));

            }
        }
    }
}
