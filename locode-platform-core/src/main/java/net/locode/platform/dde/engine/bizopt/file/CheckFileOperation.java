package net.locode.platform.dde.engine.bizopt.file;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.VariableFormula;
import com.centit.support.file.FileIOOpt;
import com.centit.support.file.FileType;
import com.centit.support.file.TxtTemplate;
import com.centit.support.xml.XMLSchemaValidationUtil;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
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
import javax.xml.parsers.DocumentBuilderFactory;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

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
     * checkType: "检查类型：fileSize(文件大小) | xmlSchema(XML Schema) | imageSize(图片尺寸) ｜ txtTemplate（Txt文件模版） ｜ readability（文件可读性）",
     * ruleExpr: "规则表达式，用于 fileSize (变量fileSize) 和 imageSize （变量 width、height、dpi ）",
     * schemaFile: "XSD Schema 文件，用于 xmlSchema"
     * templateFile: "Txt Template 文件，用于 txtTemplate"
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
                case "txtTemplate":
                    responseData = checkTxtTemplate(bizOptNode, varTrans, fileDataSet, dataOptContext);
                    break;
                case "readability":
                    responseData = checkReadability(fileDataSet, dataOptContext);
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
            return responseData;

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
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"schemaFile"}, dataOptContext.getLocale()));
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

    private ResponseData checkTxtTemplate(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                          FileDataSet fileDataSet, DataOptContext dataOptContext) {
        FileDataSet templateFile = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager,
                dataOptContext.getOptApiInfo().getApplicationId(), "templateFile");
        if (templateFile == null) {
            return ResponseData.makeErrorMessage(ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"templateFile"}, dataOptContext.getLocale()));
        }

        try (InputStream templateStream = templateFile.getFileInputStream();
             InputStream fileStream = fileDataSet.getFileInputStream()) {
            TxtTemplate.CompareResult result = TxtTemplate.compareWithTemplate(
                    FileIOOpt.readStringFromInputStream(templateStream),
                    FileIOOpt.readStringFromInputStream(fileStream)
            );
            if (result.isMatch()) {
                return ResponseData.makeSuccessResponse(result.getMessage());
            } else {
                return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, result.toString());
            }
        } catch (Exception e) {
            logger.error("Failed to check txt template for file: {}", fileDataSet.getFileName(), e);
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED,
                    messageSource.getMessage("dde.611.txt_template_check_failed",
                            new Object[]{e.getMessage()}, dataOptContext.getLocale()));
        }
    }

    private ResponseData checkReadability(FileDataSet fileDataSet, DataOptContext dataOptContext) {
        String extName = FileType.getFileExtName(fileDataSet.getFileName());
        try (InputStream inputStream = fileDataSet.getFileInputStream()) {
            return checkFileReadability(inputStream, extName);
        } catch (Exception e) {
            logger.error("Failed to check readability for file: {}", fileDataSet.getFileName(), e);
            return ResponseData.makeErrorMessage(ResponseData.ERROR_PROCESS_FAILED,
                    messageSource.getMessage("dde.611.readability_check_failed",
                            new Object[]{e.getMessage()}, dataOptContext.getLocale()));
        }
    }

    private ResponseData checkFileReadability(InputStream inputStream, String extName) throws Exception {
        byte[] data = readAllBytes(inputStream);
        if (data.length == 0) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "文件为空");
        }
        if (extName == null) {
            extName = "";
        }
        switch (extName.toLowerCase()) {
            case "pdf":
                return checkPdfReadability(data);
            case "jpg":
            case "jpeg":
                return checkJpegReadability(data);
            case "png":
                return checkPngReadability(data);
            case "gif":
                return checkGifReadability(data);
            case "bmp":
                return checkBmpReadability(data);
            case "tiff":
            case "tif":
                return checkTiffReadability(data);
            case "xml":
                return checkXmlReadability(data);
            case "ofd":
                return checkOfdReadability(data);
            case "doc":
            case "xls":
                return checkOleReadability(data);
            case "docx":
            case "xlsx":
                return checkZipOfficeReadability(data);
            default:
                return ResponseData.makeSuccessResponse("未知文件类型，基础可读");
        }
    }

    private static byte[] readAllBytes(InputStream is) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = is.read(buf)) != -1) {
            bos.write(buf, 0, n);
        }
        return bos.toByteArray();
    }

    private static ResponseData checkPdfReadability(byte[] data) {
        if (data.length < 5) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "PDF文件过小");
        }
        String header = new String(data, 0, 5);
        if (!"%PDF-".equals(header)) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "PDF文件头损坏");
        }
        int tailStart = Math.max(0, data.length - 1024);
        String tail = new String(data, tailStart, data.length - tailStart);
        if (!tail.contains("%%EOF")) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "PDF文件结尾标记缺失");
        }
        if (!tail.contains("startxref")) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "PDF交叉引用表缺失");
        }
        return ResponseData.makeSuccessResponse("PDF文件可正常读取");
    }

    private static ResponseData checkJpegReadability(byte[] data) {
        if (data.length < 4) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "JPEG文件过小");
        }
        if ((data[0] & 0xFF) != 0xFF || (data[1] & 0xFF) != 0xD8 || (data[2] & 0xFF) != 0xFF) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "JPEG文件头标识损坏");
        }
        if ((data[data.length - 2] & 0xFF) != 0xFF || (data[data.length - 1] & 0xFF) != 0xD9) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "JPEG文件结尾标识损坏");
        }
        return ResponseData.makeSuccessResponse("JPEG文件可正常读取");
    }

    private static ResponseData checkPngReadability(byte[] data) {
        if (data.length < 8) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "PNG文件过小");
        }
        int[] pngMagic = {0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A};
        for (int i = 0; i < 8; i++) {
            if ((data[i] & 0xFF) != pngMagic[i]) {
                return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "PNG文件头标识损坏");
            }
        }
        int offset = data.length - 8;
        if (data[offset] != 0x49 || data[offset + 1] != 0x45 || data[offset + 2] != 0x4E || data[offset + 3] != 0x44) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "PNG文件结尾标识损坏");
        }
        return ResponseData.makeSuccessResponse("PNG文件可正常读取");
    }

    private static ResponseData checkGifReadability(byte[] data) {
        if (data.length < 6) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "GIF文件过小");
        }
        String header = new String(data, 0, 6);
        if (!"GIF87a".equals(header) && !"GIF89a".equals(header)) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "GIF文件头标识损坏");
        }
        if (data[data.length - 1] != 0x3B) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "GIF文件结尾标识损坏");
        }
        return ResponseData.makeSuccessResponse("GIF文件可正常读取");
    }

    private static ResponseData checkBmpReadability(byte[] data) {
        if (data.length < 6) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "BMP文件过小");
        }
        if (data[0] != 0x42 || data[1] != 0x4D) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "BMP文件头标识损坏");
        }
        int declaredSize = (data[5] & 0xFF) << 24 | (data[4] & 0xFF) << 16
                | (data[3] & 0xFF) << 8 | (data[2] & 0xFF);
        if (declaredSize > 0 && declaredSize != data.length) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "BMP声明大小与实际不符");
        }
        return ResponseData.makeSuccessResponse("BMP文件可正常读取");
    }

    private static ResponseData checkTiffReadability(byte[] data) {
        if (data.length < 4) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "TIFF文件过小");
        }
        boolean le = data[0] == 0x49 && data[1] == 0x49;
        boolean be = data[0] == 0x4D && data[1] == 0x4D;
        if (!le && !be) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "TIFF文件头标识损坏");
        }
        int magic = le
                ? (data[3] & 0xFF) << 8 | (data[2] & 0xFF)
                : (data[2] & 0xFF) << 8 | (data[3] & 0xFF);
        if (magic != 42) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "TIFF魔数校验失败");
        }
        return ResponseData.makeSuccessResponse("TIFF文件可正常读取");
    }

    private static ResponseData checkXmlReadability(byte[] data) {
        try {
            String content = new String(data, StandardCharsets.UTF_8).trim();
            if (!content.startsWith("<")) {
                return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "XML缺少起始标签");
            }
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(false);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", false);
            factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
            factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
            factory.newDocumentBuilder().parse(new ByteArrayInputStream(data));
            return ResponseData.makeSuccessResponse("XML文件可正常解析");
        } catch (org.xml.sax.SAXParseException e) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR,
                    "XML格式错误(行" + e.getLineNumber() + "): " + e.getMessage());
        } catch (Exception e) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR,
                    "XML解析异常: " + e.getMessage());
        }
    }

    private static ResponseData checkOfdReadability(byte[] data) {
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(data))) {
            boolean hasEntry = false;
            boolean hasDocRoot = false;
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                hasEntry = true;
                String name = entry.getName();
                if ("OFD.xml".equals(name) || name.endsWith("/OFD.xml")) {
                    hasDocRoot = true;
                }
                zis.closeEntry();
            }
            if (!hasEntry) {
                return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "OFD文件为空ZIP包");
            }
            if (!hasDocRoot) {
                return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "OFD缺少OFD.xml入口文件");
            }
            return ResponseData.makeSuccessResponse("OFD文件可正常读取");
        } catch (Exception e) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR,
                    "OFD解析异常: " + e.getMessage());
        }
    }

    private static ResponseData checkOleReadability(byte[] data) {
        if (data.length < 8) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "Office文件过小");
        }
        long oleMagic = 0xE11AB1A1E011CFD0L;
        long fileMagic = ((long)(data[0] & 0xFF))
                | ((long)(data[1] & 0xFF) << 8)
                | ((long)(data[2] & 0xFF) << 16)
                | ((long)(data[3] & 0xFF) << 24)
                | ((long)(data[4] & 0xFF) << 32)
                | ((long)(data[5] & 0xFF) << 40)
                | ((long)(data[6] & 0xFF) << 48)
                | ((long)(data[7] & 0xFF) << 56);
        if (fileMagic != oleMagic) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR, "OLE文件头标识损坏");
        }
        return ResponseData.makeSuccessResponse("Office文件可正常读取");
    }

    private static ResponseData checkZipOfficeReadability(byte[] data) {
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(data))) {
            boolean hasContentTypes = false;
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if ("[Content_Types].xml".equals(entry.getName())) {
                    hasContentTypes = true;
                }
                zis.closeEntry();
            }
            if (!hasContentTypes) {
                return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR,
                        "Office文件缺少[Content_Types].xml");
            }
            return ResponseData.makeSuccessResponse("Office文件可正常读取");
        } catch (Exception e) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_VALIDATE_ERROR,
                    "Office解析异常: " + e.getMessage());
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
