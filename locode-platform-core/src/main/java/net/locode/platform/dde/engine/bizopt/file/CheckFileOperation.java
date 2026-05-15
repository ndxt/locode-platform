package net.locode.platform.dde.engine.bizopt.file;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.CollectionsOpt;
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
            return ResponseData.makeErrorMessage(ResponseData.ERROR_NOT_FOUND,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"file"}, dataOptContext.getLocale()));
        }
        String checkType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "checkType", "fileSize");
        try {
            FileCheckResult checkResult;
            switch (checkType) {
                case "fileSize":
                    checkResult = checkFileSize(bizOptNode, varTrans, fileDataSet, dataOptContext);
                    break;
                case "xmlSchema":
                    checkResult = checkXMLSchema(bizOptNode, varTrans, fileDataSet, dataOptContext);
                    break;
                case "imageSize":
                    checkResult = checkImageSize(bizOptNode, varTrans, fileDataSet, dataOptContext);
                    break;
                case "txtTemplate":
                    checkResult = checkTxtTemplate(bizOptNode, varTrans, fileDataSet, dataOptContext);
                    break;
                case "readability":
                    checkResult = checkReadability(fileDataSet, dataOptContext);
                    break;
                default:
                    logger.error("Unknown check type: {}", checkType);
                    return BizOptUtil.createResponseData(0, 1,
                            ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                            messageSource.getMessage("error.701.unknown_check_type", new String[]{checkType}, dataOptContext.getLocale()));
            }
            bizModel.putDataSet(bizOptNode.getId(), checkResult);
            return checkResult.toResponseData();
        } catch (Exception e) {
            logger.error("Failed to check file: {}", fileDataSet.getFileName(), e);
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_PROCESS_FAILED, e.getMessage());
        }
    }

    private FileCheckResult checkFileSize(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                          FileDataSet fileDataSet, DataOptContext dataOptContext) {
        String fileSizeExpr = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "ruleExpr", null);
        if (fileSizeExpr == null) {
            return FileCheckResult.fail("fileSize", fileDataSet.getFileName(),
                    "ruleExpr parameter is required for fileSize", null);
        }
        long fileSize = fileDataSet.getFileSize();
        FileCheckResult.FileSizeDetail detail = new FileCheckResult.FileSizeDetail(fileSize, fileSizeExpr);
        try {
            Object res = VariableFormula.calculate(fileSizeExpr, CollectionsOpt.createHashMap("fileSize", fileSize));
            if (BooleanBaseOpt.castObjectToBoolean(res, false)) {
                return FileCheckResult.pass("fileSize", fileDataSet.getFileName(),
                        messageSource.getMessage("dde.611.file_size_check_passed", null, dataOptContext.getLocale()), detail);
            } else {
                return FileCheckResult.fail("fileSize", fileDataSet.getFileName(),
                        messageSource.getMessage("dde.611.file_size_not_match",
                                new Object[]{fileSize, fileSizeExpr}, dataOptContext.getLocale()), detail);
            }
        } catch (Exception e) {
            logger.error("Failed to evaluate file size expression: {}", fileSizeExpr, e);
            return FileCheckResult.fail("fileSize", fileDataSet.getFileName(),
                    messageSource.getMessage("dde.611.rule_expr_calc_failed",
                            new Object[]{e.getMessage()}, dataOptContext.getLocale()), detail);
        }
    }

    private FileCheckResult checkXMLSchema(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                           FileDataSet fileDataSet, DataOptContext dataOptContext) {
        FileDataSet schemaFile = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager,
                dataOptContext.getOptApiInfo().getApplicationId(), "schemaFile");
        if (schemaFile == null) {
            return FileCheckResult.fail("xmlSchema", fileDataSet.getFileName(),
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"schemaFile"},
                            dataOptContext.getLocale()), null);
        }
        try (InputStream inputStreamXsd = schemaFile.getFileInputStream()) {
            if (inputStreamXsd == null) {
                return FileCheckResult.fail("xmlSchema", fileDataSet.getFileName(),
                        "Schema file not found: schemaFile", null);
            }
            try (InputStream fileInputStream = fileDataSet.getFileInputStream()) {
                JSONObject jsonObj = XMLSchemaValidationUtil.validate(inputStreamXsd, fileInputStream);
                int code = jsonObj.getIntValue("code", 0);
                String msg = jsonObj.getString("message");
                if (code == 0) {
                    return FileCheckResult.pass("xmlSchema", fileDataSet.getFileName(),
                            msg != null ? msg : "XML Schema 验证通过", jsonObj);
                } else {
                    return FileCheckResult.fail("xmlSchema", fileDataSet.getFileName(),
                            msg != null ? msg : "XML Schema 验证失败", jsonObj);
                }
            }
        } catch (Exception e) {
            logger.error("Failed to validate XML schema for file: {}", fileDataSet.getFileName(), e);
            return FileCheckResult.fail("xmlSchema", fileDataSet.getFileName(),
                    messageSource.getMessage("dde.611.xml_schema_validate_failed",
                            new Object[]{e.getMessage()}, dataOptContext.getLocale()), null);
        }
    }

    private FileCheckResult checkImageSize(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                           FileDataSet fileDataSet, DataOptContext dataOptContext) {
        String imageSizeExpr = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "ruleExpr", null);
        if (imageSizeExpr == null) {
            return FileCheckResult.fail("imageSize", fileDataSet.getFileName(),
                    "ruleExpr parameter is required for imageSize", null);
        }
        try (InputStream inputStream = fileDataSet.getFileInputStream()) {
            ImageInfo imageInfo = getImageInfo(inputStream);
            if (imageInfo == null) {
                return FileCheckResult.fail("imageSize", fileDataSet.getFileName(),
                        messageSource.getMessage("dde.611.cannot_read_image_info", null, dataOptContext.getLocale()), null);
            }
            FileCheckResult.ImageSizeDetail detail = new FileCheckResult.ImageSizeDetail(
                    imageInfo.width, imageInfo.height, imageInfo.dpi, imageSizeExpr);
            Object res = VariableFormula.calculate(imageSizeExpr, CollectionsOpt.createHashMap(
                    "width", imageInfo.width, "height", imageInfo.height, "dpi", imageInfo.dpi));
            if (BooleanBaseOpt.castObjectToBoolean(res, false)) {
                return FileCheckResult.pass("imageSize", fileDataSet.getFileName(),
                        messageSource.getMessage("dde.611.image_size_check_passed", null, dataOptContext.getLocale()), detail);
            } else {
                return FileCheckResult.fail("imageSize", fileDataSet.getFileName(),
                        messageSource.getMessage("dde.611.image_size_not_match",
                                new Object[]{imageInfo.width, imageInfo.height, imageInfo.dpi, imageSizeExpr},
                                dataOptContext.getLocale()), detail);
            }
        } catch (Exception e) {
            logger.error("Failed to check image size for file: {}", fileDataSet.getFileName(), e);
            return FileCheckResult.fail("imageSize", fileDataSet.getFileName(),
                    messageSource.getMessage("dde.611.image_size_check_failed",
                            new Object[]{e.getMessage()}, dataOptContext.getLocale()), null);
        }
    }

    private FileCheckResult checkTxtTemplate(OptNode bizOptNode, BizModelJSONTransform varTrans,
                                             FileDataSet fileDataSet, DataOptContext dataOptContext) {
        FileDataSet templateFile = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager,
                dataOptContext.getOptApiInfo().getApplicationId(), "templateFile");
        if (templateFile == null) {
            return FileCheckResult.fail("txtTemplate", fileDataSet.getFileName(),
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"templateFile"}, dataOptContext.getLocale()), null);
        }
        try (InputStream templateStream = templateFile.getFileInputStream();
             InputStream fileStream = fileDataSet.getFileInputStream()) {
            TxtTemplate.CompareResult result = TxtTemplate.compareWithTemplate(
                    FileIOOpt.readStringFromInputStream(templateStream),
                    FileIOOpt.readStringFromInputStream(fileStream)
            );
            if (result.isMatch()) {
                return FileCheckResult.pass("txtTemplate", fileDataSet.getFileName(), result.getMessage(), result);
            } else {
                return FileCheckResult.fail("txtTemplate", fileDataSet.getFileName(), result.toString(), result);
            }
        } catch (Exception e) {
            logger.error("Failed to check txt template for file: {}", fileDataSet.getFileName(), e);
            return FileCheckResult.fail("txtTemplate", fileDataSet.getFileName(),
                    messageSource.getMessage("dde.611.txt_template_check_failed",
                            new Object[]{e.getMessage()}, dataOptContext.getLocale()), null);
        }
    }

    private FileCheckResult checkReadability(FileDataSet fileDataSet, DataOptContext dataOptContext) {
        String extName = FileType.getFileExtName(fileDataSet.getFileName());
        try (InputStream inputStream = fileDataSet.getFileInputStream()) {
            return checkFileReadability(inputStream, extName, fileDataSet.getFileName());
        } catch (Exception e) {
            logger.error("Failed to check readability for file: {}", fileDataSet.getFileName(), e);
            return FileCheckResult.fail("readability", fileDataSet.getFileName(),
                    messageSource.getMessage("dde.611.readability_check_failed",
                            new Object[]{e.getMessage()}, dataOptContext.getLocale()), extName);
        }
    }

    private FileCheckResult checkFileReadability(InputStream inputStream, String extName, String fileName) throws Exception {
        byte[] data = readAllBytes(inputStream);
        if (data.length == 0) {
            return FileCheckResult.fail("readability", fileName, "文件为空", extName);
        }
        if (extName == null) {
            extName = "";
        }
        String format = extName.toLowerCase();
        return switch (format) {
            case "pdf" -> checkPdfReadability(data, fileName);
            case "jpg", "jpeg" -> checkJpegReadability(data, fileName);
            case "png" -> checkPngReadability(data, fileName);
            case "gif" -> checkGifReadability(data, fileName);
            case "bmp" -> checkBmpReadability(data, fileName);
            case "tiff", "tif" -> checkTiffReadability(data, fileName);
            case "xml" -> checkXmlReadability(data, fileName);
            case "ofd" -> checkOfdReadability(data, fileName);
            case "doc", "xls" -> checkOleReadability(data, fileName);
            case "docx", "xlsx" -> checkZipOfficeReadability(data, fileName);
            default -> FileCheckResult.pass("readability", fileName,
                    "未知文件类型，基础可读", extName);
        };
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

    private static FileCheckResult checkPdfReadability(byte[] data, String fileName) {
        if (data.length < 5) {
            return FileCheckResult.fail("readability", fileName, "PDF文件过小", "PDF");
        }
        String header = new String(data, 0, 5);
        if (!"%PDF-".equals(header)) {
            return FileCheckResult.fail("readability", fileName, "PDF文件头损坏", "PDF");
        }
        int tailStart = Math.max(0, data.length - 1024);
        String tail = new String(data, tailStart, data.length - tailStart);
        if (!tail.contains("%%EOF")) {
            return FileCheckResult.fail("readability", fileName, "PDF文件结尾标记缺失", "PDF");
        }
        if (!tail.contains("startxref")) {
            return FileCheckResult.fail("readability", fileName, "PDF交叉引用表缺失", "PDF");
        }
        return FileCheckResult.pass("readability", fileName, "PDF文件可正常读取", "PDF");
    }

    private static FileCheckResult checkJpegReadability(byte[] data, String fileName) {
        if (data.length < 4) {
            return FileCheckResult.fail("readability", fileName, "JPEG文件过小", "JPEG");
        }
        if ((data[0] & 0xFF) != 0xFF || (data[1] & 0xFF) != 0xD8 || (data[2] & 0xFF) != 0xFF) {
            return FileCheckResult.fail("readability", fileName, "JPEG文件头标识损坏", "JPEG");
        }
        if ((data[data.length - 2] & 0xFF) != 0xFF || (data[data.length - 1] & 0xFF) != 0xD9) {
            return FileCheckResult.fail("readability", fileName, "JPEG文件结尾标识损坏", "JPEG");
        }
        return FileCheckResult.pass("readability", fileName, "JPEG文件可正常读取", "JPEG");
    }

    private static FileCheckResult checkPngReadability(byte[] data, String fileName) {
        if (data.length < 8) {
            return FileCheckResult.fail("readability", fileName, "PNG文件过小", "PNG");
        }
        int[] pngMagic = {0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A};
        for (int i = 0; i < 8; i++) {
            if ((data[i] & 0xFF) != pngMagic[i]) {
                return FileCheckResult.fail("readability", fileName, "PNG文件头标识损坏", "PNG");
            }
        }
        int offset = data.length - 8;
        if (data[offset] != 0x49 || data[offset + 1] != 0x45 || data[offset + 2] != 0x4E || data[offset + 3] != 0x44) {
            return FileCheckResult.fail("readability", fileName, "PNG文件结尾标识损坏", "PNG");
        }
        return FileCheckResult.pass("readability", fileName, "PNG文件可正常读取", "PNG");
    }

    private static FileCheckResult checkGifReadability(byte[] data, String fileName) {
        if (data.length < 6) {
            return FileCheckResult.fail("readability", fileName, "GIF文件过小", "GIF");
        }
        String header = new String(data, 0, 6);
        if (!"GIF87a".equals(header) && !"GIF89a".equals(header)) {
            return FileCheckResult.fail("readability", fileName, "GIF文件头标识损坏", "GIF");
        }
        if (data[data.length - 1] != 0x3B) {
            return FileCheckResult.fail("readability", fileName, "GIF文件结尾标识损坏", "GIF");
        }
        return FileCheckResult.pass("readability", fileName, "GIF文件可正常读取", "GIF");
    }

    private static FileCheckResult checkBmpReadability(byte[] data, String fileName) {
        if (data.length < 6) {
            return FileCheckResult.fail("readability", fileName, "BMP文件过小", "BMP");
        }
        if (data[0] != 0x42 || data[1] != 0x4D) {
            return FileCheckResult.fail("readability", fileName, "BMP文件头标识损坏", "BMP");
        }
        int declaredSize = (data[5] & 0xFF) << 24 | (data[4] & 0xFF) << 16
                | (data[3] & 0xFF) << 8 | (data[2] & 0xFF);
        if (declaredSize > 0 && declaredSize != data.length) {
            return FileCheckResult.fail("readability", fileName, "BMP声明大小与实际不符", "BMP");
        }
        return FileCheckResult.pass("readability", fileName, "BMP文件可正常读取", "BMP");
    }

    private static FileCheckResult checkTiffReadability(byte[] data, String fileName) {
        if (data.length < 4) {
            return FileCheckResult.fail("readability", fileName, "TIFF文件过小", "TIFF");
        }
        boolean le = data[0] == 0x49 && data[1] == 0x49;
        boolean be = data[0] == 0x4D && data[1] == 0x4D;
        if (!le && !be) {
            return FileCheckResult.fail("readability", fileName, "TIFF文件头标识损坏", "TIFF");
        }
        int magic = le
                ? (data[3] & 0xFF) << 8 | (data[2] & 0xFF)
                : (data[2] & 0xFF) << 8 | (data[3] & 0xFF);
        if (magic != 42) {
            return FileCheckResult.fail("readability", fileName, "TIFF魔数校验失败", "TIFF");
        }
        return FileCheckResult.pass("readability", fileName, "TIFF文件可正常读取", "TIFF");
    }

    private static FileCheckResult checkXmlReadability(byte[] data, String fileName) {
        try {
            String content = new String(data, StandardCharsets.UTF_8).trim();
            if (!content.startsWith("<")) {
                return FileCheckResult.fail("readability", fileName, "XML缺少起始标签", "XML");
            }
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(false);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", false);
            factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
            factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
            factory.newDocumentBuilder().parse(new ByteArrayInputStream(data));
            return FileCheckResult.pass("readability", fileName, "XML文件可正常解析", "XML");
        } catch (org.xml.sax.SAXParseException e) {
            return FileCheckResult.fail("readability", fileName,
                    "XML格式错误(行" + e.getLineNumber() + "): " + e.getMessage(), "XML");
        } catch (Exception e) {
            return FileCheckResult.fail("readability", fileName, "XML解析异常: " + e.getMessage(), "XML");
        }
    }

    private static FileCheckResult checkOfdReadability(byte[] data, String fileName) {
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
                return FileCheckResult.fail("readability", fileName, "OFD文件为空ZIP包", "OFD");
            }
            if (!hasDocRoot) {
                return FileCheckResult.fail("readability", fileName, "OFD缺少OFD.xml入口文件", "OFD");
            }
            return FileCheckResult.pass("readability", fileName, "OFD文件可正常读取", "OFD");
        } catch (Exception e) {
            return FileCheckResult.fail("readability", fileName, "OFD解析异常: " + e.getMessage(), "OFD");
        }
    }

    private static FileCheckResult checkOleReadability(byte[] data, String fileName) {
        if (data.length < 8) {
            return FileCheckResult.fail("readability", fileName, "Office文件过小", "OLE");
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
            return FileCheckResult.fail("readability", fileName, "OLE文件头标识损坏", "OLE");
        }
        return FileCheckResult.pass("readability", fileName, "Office文件可正常读取", "OLE");
    }

    private static FileCheckResult checkZipOfficeReadability(byte[] data, String fileName) {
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
                return FileCheckResult.fail("readability", fileName, "Office文件缺少[Content_Types].xml", "OOXML");
            }
            return FileCheckResult.pass("readability", fileName, "Office文件可正常读取", "OOXML");
        } catch (Exception e) {
            return FileCheckResult.fail("readability", fileName, "Office解析异常: " + e.getMessage(), "OOXML");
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
