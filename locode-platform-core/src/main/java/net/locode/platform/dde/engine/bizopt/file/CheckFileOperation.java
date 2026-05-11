package net.locode.platform.dde.engine.bizopt.file;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.VariableFormula;
import com.centit.support.xml.XMLSchemaValidationUtil;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.HttpReceiveJSON;
import net.locode.platform.framework.common.ResponseData;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;
import org.w3c.dom.NamedNodeMap;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.metadata.IIOMetadata;
import javax.imageio.stream.ImageInputStream;
import java.awt.image.BufferedImage;
import java.io.InputStream;
import java.util.Iterator;

/**
 * type: fileCheck
     * 文件合法性检查操作
 * 支持文件大小、XML Schema、图片尺寸等多种检查类型
 */
@Service("checkFileOperation")
public class CheckFileOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(CheckFileOperation.class);

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * 文件合法性检查
     * file: "文件数据源",
     * checkType: "检查类型：fileSize(文件大小) | xmlSchema(XML Schema) | imageSize(图片尺寸)",
     * ruleExpr: "规则表达式，用于 fileSize (变量fileSize) 和 imageSize （变量 width、height、dpi ）",
     * schemaFile: "Schema 文件ID，用于 xmlSchema"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 检查结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        FileDataSet fileDataSet = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "file");
        if (fileDataSet == null) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"file"}, dataOptContext.getLocale()));
        }
        String checkType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "checkType", "fileSize");
        ResponseData responseData = null;
        try {
            switch (checkType) {
                case "fileSize":
                    responseData = checkFileSize(bizOptNode, varTrans, fileDataSet, dataOptContext);
                    break;
                case "xmlSchema":
                    responseData = checkXMLSchema(bizOptNode, varTrans, fileDataSet, dataOptContext);
                    break;
                case "imageSize":
                    responseData = checkImageSize(bizOptNode, varTrans, fileDataSet, dataOptContext);
                    break;
                default:
                    logger.error("Unknown check type: {}", checkType);
                    return BizOptUtil.createResponseData(0, 1,
                            ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.unknown_check_type", new String[]{checkType}, dataOptContext.getLocale()));
            }

            if (responseData == null) {
                return BizOptUtil.createResponseData(0, 1, 500,
                        messageSource.getMessage("dde.611.unknown_file_check_operation", null, dataOptContext.getLocale()));
            }

            bizModel.putDataSet(bizOptNode.getId(), responseData);
            return BizOptUtil.createResponseSuccessData(1);

        } catch (Exception e) {
            logger.error("Failed to check file: {}", fileDataSet.getFileName(), e);
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_PROCESS_FAILED, e.getMessage());
        }
    }

    private ResponseData checkFileSize(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                         FileDataSet fileDataSet, DataOptContext dataOptContext) {
        String fileSizeExpr = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "ruleExpr", null);
        if (fileSizeExpr == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "ruleExpr parameter is required for fileSize");
        }

        try {
            Object res = VariableFormula.calculate(fileSizeExpr,
                    CollectionsOpt.createHashMap("fileSize", fileDataSet.getFileSize()));

            if (BooleanBaseOpt.castObjectToBoolean(res, false)) {
                return ResponseData.makeSuccessResponse();
            } else {
                return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR,
                        messageSource.getMessage("dde.611.file_size_not_match",
                                new Object[]{fileDataSet.getFileSize(), fileSizeExpr}, dataOptContext.getLocale()));
            }
        } catch (Exception e) {
            logger.error("Failed to evaluate file size expression: {}", fileSizeExpr, e);
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED,
                    messageSource.getMessage("dde.611.rule_expr_calc_failed",
                            new Object[]{e.getMessage()}, dataOptContext.getLocale()));
        }
    }

    private ResponseData checkXMLSchema(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                        FileDataSet fileDataSet, DataOptContext dataOptContext) {
        FileDataSet schemaFile = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "schemaFile");
        if (schemaFile == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"schemaFileId"}, dataOptContext.getLocale()));
        }

        try (InputStream inputStreamXsd = schemaFile.getFileInputStream()) {
            if (inputStreamXsd == null) {
                return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                        "Schema file not found: schemaFile");
            }
            try (InputStream fileInputStream = fileDataSet.getFileInputStream()) {
                JSONObject jsonObj = XMLSchemaValidationUtil.validate(inputStreamXsd, fileInputStream);
                return HttpReceiveJSON.valueOf(jsonObj).toResponseData();
            }
        } catch (Exception e) {
            logger.error("Failed to validate XML schema for file: {}", fileDataSet.getFileName(), e);
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED,
                    messageSource.getMessage("dde.611.xml_schema_validate_failed",
                            new Object[]{e.getMessage()}, dataOptContext.getLocale()));
        }
    }

    private ResponseData checkImageSize(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                         FileDataSet fileDataSet, DataOptContext dataOptContext) {
        String imageSizeExpr = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "ruleExpr", null);
        if (imageSizeExpr == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    "ruleExpr parameter is required for imageSize");
        }

        try (InputStream inputStream = fileDataSet.getFileInputStream()) {
            ImageInfo imageInfo = getImageInfo(inputStream);
            if (imageInfo == null) {
                return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR,
                        messageSource.getMessage("dde.611.cannot_read_image_info", null, dataOptContext.getLocale()));
            }

            Object res = VariableFormula.calculate(imageSizeExpr, CollectionsOpt.createHashMap(
                    "width", imageInfo.width, "height", imageInfo.height, "dpi", imageInfo.dpi));

            if (BooleanBaseOpt.castObjectToBoolean(res, false)) {
                return ResponseData.makeSuccessResponse();
            } else {
                return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR,
                        messageSource.getMessage("dde.611.image_size_not_match",
                                new Object[]{imageInfo.width, imageInfo.height, imageInfo.dpi, imageSizeExpr},
                                dataOptContext.getLocale()));
            }
        } catch (Exception e) {
            logger.error("Failed to check image size for file: {}", fileDataSet.getFileName(), e);
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED,
                    messageSource.getMessage("dde.611.image_size_check_failed",
                            new Object[]{e.getMessage()}, dataOptContext.getLocale()));
        }
    }

    private ImageInfo getImageInfo(InputStream inputStream) {
        try {
            BufferedImage image = ImageIO.read(inputStream);
            if (image != null) {
                ImageInfo info = new ImageInfo();
                info.width = image.getWidth();
                info.height = image.getHeight();
                info.dpi = 72;
                try(ImageInputStream iis = ImageIO.createImageInputStream(inputStream)) {
                    Iterator<ImageReader> readers = ImageIO.getImageReaders(iis);
                    if (readers.hasNext()) {
                        ImageReader reader = readers.next();
                        reader.setInput(iis);
                        IIOMetadata metadata = reader.getImageMetadata(0);
                        if (metadata != null) {
                            info.dpi = parseStandardDpi(metadata);
                        }
                    }
                }
                return info;
            }
        } catch (Exception e) {
            logger.error("Failed to read image info", e);
        }
        return null;
    }

    private static class ImageInfo {
        int width;
        int height;
        int dpi;
    }

    private int parseStandardDpi(IIOMetadata metadata) {
        try {
            Node root = metadata.getAsTree("javax_imageio_1.0");
            NodeList childNodes = root.getChildNodes();

            for (int i = 0; i < childNodes.getLength(); i++) {
                Node node = childNodes.item(i);
                if ("Dimension".equals(node.getNodeName())) {
                    return parseDimensionNode(node);
                }
            }
        } catch (Exception e) {
            logger.debug("Failed to parse DPI from metadata", e);
        }
        return 72;
    }

    private int parseDimensionNode(Node dimensionNode) {
        try {
            NodeList dimensionNodes = dimensionNode.getChildNodes();
            double pixelSizeX = 0.28;
            double pixelSizeY = 0.28;

            for (int j = 0; j < dimensionNodes.getLength(); j++) {
                Node dimNode = dimensionNodes.item(j);
                if ("HorizontalPixelSize".equals(dimNode.getNodeName())) {
                    NamedNodeMap attrs = dimNode.getAttributes();
                    Node value = attrs.getNamedItem("value");
                    if (value != null) {
                        pixelSizeX = Double.parseDouble(value.getNodeValue());
                    }
                } else if ("VerticalPixelSize".equals(dimNode.getNodeName())) {
                    NamedNodeMap attrs = dimNode.getAttributes();
                    Node value = attrs.getNamedItem("value");
                    if (value != null) {
                        pixelSizeY = Double.parseDouble(value.getNodeValue());
                    }
                }
            }

            int dpiX = (int) Math.round(25.4 / pixelSizeX);
            int dpiY = (int) Math.round(25.4 / pixelSizeY);

            return (dpiX + dpiY) / 2;
        } catch (Exception e) {
            return 72;
        }
    }
}
