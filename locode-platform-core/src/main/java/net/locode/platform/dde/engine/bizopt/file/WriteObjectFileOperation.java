package net.locode.platform.dde.engine.bizopt.file;

import com.alibaba.fastjson2.JSON;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.xml.XMLObject;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

/**
 * type: objWrite
     * 生成对象文件操作
 * 将业务对象转换为文件（JSON、XML等格式）
 * @author codefan@sina.com
 */
@Service("writeObjectFileOperation")
public class WriteObjectFileOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(WriteObjectFileOperation.class);

    @Autowired
    private MessageSource messageSource;

    /**
     * 将对象数据转换为文件
     * data: "数据源，可以是任何对象",
     * fileType: "文件类型，如 json、xml，默认为 json； String",
     * fileName: "动态的文件名模版； String",
     * rootName: "XML 根节点名称，仅 fileType=xml 时有效, 默认值为object； String",
     * addTypeAttr: "XML 是否添加类型属性，默认 false； Boolean",
     * fieldAsKeyAttr: "XML 字段是否作为key属性，默认 false； Boolean",
     * flattenArray: "XML 是否扁平化处理数组，默认 false； Boolean",
     * ignoreNullValue: "XML 是否忽略null值，true时值为null的字段不生成标签，false时输出空标签；默认 false； Boolean",
     * prettyFormat: "XML 是否格式化输出，true时缩进换行便于阅读；默认 true； Boolean"
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 文件数据集
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        // 获取数据源
        Object data = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        if (data == null) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"data"}, dataOptContext.getLocale()));
        }
        // 获取文件类型，默认为 json
        String fileType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "fileType", "json");
        byte[] objBytes;
        try {
            if ("xml".equalsIgnoreCase(fileType)) {
                // XML 格式转换
                String rootName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "rootName", "object");
                boolean addTypeAttr = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "addTypeAttr", true);
                boolean fieldAsKey = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "fieldAsKeyAttr", false);
                boolean flattenArray = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "flattenArray", false);
                boolean ignoreNullValue = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "ignoreNullValue", false);
                boolean prettyFormat = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "prettyFormat", true);
                objBytes = XMLObject.objectToXMLString(rootName, data, addTypeAttr, fieldAsKey, flattenArray,ignoreNullValue, prettyFormat).getBytes();
            } else {
                // JSON 格式转换（默认）
                if (data instanceof String str) {
                    objBytes = str.getBytes();
                } else if (data instanceof byte[]) {
                    objBytes = (byte[]) data;
                } else {
                    objBytes = JSON.toJSONString(data).getBytes();
                }
            }
        } catch (Exception e) {
            logger.error("Failed to convert object to {} format", fileType, e);
            return BizOptUtil.createResponseData(0, 0,
                    ResponseData.ERROR_PROCESS_FAILED,
                    "Failed to convert object to " + fileType + " format: " + e.getMessage());
        }
        // 生成文件名
        String fileName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "fileName", null);
        if (StringUtils.isBlank(fileName)) {
            fileName = DatetimeOpt.convertDateToString(DatetimeOpt.currentUtilDate(), "yyyyMMdd_HHmm")
                    + "." + fileType;
        } else if (!fileName.endsWith("."+fileType)) {
            fileName = fileName + "."+fileType;
        }
        // 创建文件数据集
        //ByteArrayInputStream inputStream = new ByteArrayInputStream(objBytes);
        FileDataSet fileDataSet = new FileDataSet(fileName, objBytes.length, objBytes);
        bizModel.putDataSet(bizOptNode.getId(), fileDataSet.getData());
        logger.info("Successfully created {} file: {}, size: {} bytes", fileType, fileName, objBytes.length);
        return BizOptUtil.createResponseSuccessData(objBytes.length);
    }
}
