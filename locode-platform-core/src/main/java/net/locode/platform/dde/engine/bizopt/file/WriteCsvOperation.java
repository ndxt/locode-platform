package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.file.CsvFileIO;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.List;
import java.util.Map;

/**
 * type: csvWrite
     * 生成CSV文件节点信息
 * 将数据集转换为 CSV 文件格式
 *
 * @author codefan@sina.com
 */
@Service("writeCsvOperation")
public class WriteCsvOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(WriteCsvOperation.class);

    @Autowired
    private MessageSource messageSource;

    /**
     * 将数据集转换为 CSV 文件
     * data: "数据源，支持列表或单个对象",
     * fileName: "CSV 文件名（可选，支持模板变量）",
     * charset : "UTF-8 | GBK | GB2312 CSV 文件编码",
     * firstRowAsHeader : "true | false 是否第一行是标题行",
     * header: "column1,column2,column3 CSV 文件的列名，多个列用逗号分隔, 可以为空，如果为空使用对象的属性名 ",
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 CSV 文件
     * @throws Exception 处理异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        // 获取数据源，参数名称从 source 改为 data
        Object dataSource = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        if (dataSource == null) {
            logger.error("Data source not found for parameter 'data'");
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"data"}, dataOptContext.getLocale()));
        }
        // 转换为数据列表
        List<Map<String, Object>> dataList = DataSetOptUtil.objectToDataList(dataSource);
        // 生成文件名
        String fileName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "fileName", null);
        if (StringUtils.isBlank(fileName)) {
            fileName = DatetimeOpt.convertDateToString(DatetimeOpt.currentUtilDate(), "yyyyMMdd_HHmm") + ".csv";
        } else if (!fileName.endsWith(".csv")) {
            fileName = fileName + ".csv";
        }
        boolean firstRowAsHeader = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "firstRowAsHeader", true);
        String charset = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "charset", "UTF-8");
        List<String> headers = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "header");
        try {
            // 创建 CSV 数据流，使用 bizOptNode.getCallParams() 传递配置参数
            ByteArrayOutputStream byteArrayOutputStream = new ByteArrayOutputStream();
            CsvFileIO.saveData2OutputStream(dataList, byteArrayOutputStream, firstRowAsHeader, headers, charset);
            InputStream inputStream = new ByteArrayInputStream(byteArrayOutputStream.toByteArray());
            // 创建文件数据集
            FileDataSet fileDataSet = new FileDataSet(fileName, inputStream.available(), inputStream);
            bizModel.putDataSet(bizOptNode.getId(), fileDataSet.getData());
            // logger.debug("Successfully created CSV file: {}, rows: {}", fileName, dataList.size());
            return BizOptUtil.createResponseSuccessData(dataList.size());
        } catch (Exception e) {
            logger.error("Failed to create CSV file: {}", fileName, e);
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_PROCESS_FAILED,
                    messageSource.getMessage("error.process.failed", new String[]{e.getMessage()}, dataOptContext.getLocale()));

        }
    }
}
