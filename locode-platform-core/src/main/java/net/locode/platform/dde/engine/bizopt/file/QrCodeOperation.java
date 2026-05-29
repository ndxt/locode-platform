package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.image.ImageOpt;
import com.centit.support.image.QrCodeConfig;
import com.centit.support.image.QrCodeGenerator;
import com.centit.support.json.JSONTransformer;
import com.centit.support.office.ImagesToPdf;
import com.google.zxing.WriterException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Service("qrCodeOperation")
public class QrCodeOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(QrCodeOperation.class);

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: qrCode
     * 创建二维码文件：可以是多文件，也可以合并成 pdf，或者多个二维码一个图片
     * data:{
     *    "__type__": "variable",
     *    "value": "变量， 数据集就用这个",
     *}，
     * fileType : "single | allInOne | pdf",
     * qrsEachRow : "每行显示的二维码数量 int,  fileType = allInOne",
     * fileName : "动态的  二维码文件名模版 String",
     * content : "动态的 二维码的内容模版 String ",
     * height : "高 int 二维码的边长，目前只有正方形的二维码",
     * padding : "边距 int 二维码边框的空白边距，单位像素，值越小越dense",
     * topText : "动态的 二维码上方的文字模版 String ",
     * topTextFontSize : "二维码上方文字的字体大小 int",
     * topTextFontType : "二维码上方文字的字体类型 String",
     * topTextColor : "二维码上方文字的颜色 String",
     * downText : "动态的 二维码下方的文字模版 String ",
     * downTextFontSize : "二维码下方文字的字体大小 int",
     * downTextFontType : "二维码下方文字的字体类型 String",
     * downTextColor : "二维码下方文字颜色 Color",
     * offColor : "二维码的背景色 Color",
     * onColor : "二维码的色块颜色 Color",
     * frameColor : "二维码边框颜色 Color",
     * logoImage : "二维码中间的logo图片 文件"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 二维码图片文件，或者pdf 文件
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        Object qrData = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        if (qrData == null)
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"data"}, dataOptContext.getLocale()));

        String contentTemplate = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"content", null);
        if (StringUtils.isBlank(contentTemplate))
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"content"}, dataOptContext.getLocale()));

        String fileType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "fileType", "single");
        String topTextTemplate = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"topText", null);
        String downTextTemplate = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"downText", null);
        String fileNameTemplate = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"fileName", null);
        QrCodeConfig qrCodeConfig = loadQrCodeConfig(varTrans, bizOptNode, dataOptContext.getOptApiInfo().getApplicationId());

        List<LeftRightPair<String, BufferedImage>> imageList = new ArrayList<>();
        for(Map<String, Object> rowData : DataSetOptUtil.objectToDataList(qrData)){
            String content = StringBaseOpt.castObjectToString(JSONTransformer.transformer(contentTemplate, rowData));
            if(StringUtils.isBlank(content)) continue;
            qrCodeConfig.setTopText(StringBaseOpt.castObjectToString(JSONTransformer.transformer(topTextTemplate, rowData)));
            qrCodeConfig.setDownText(StringBaseOpt.castObjectToString(JSONTransformer.transformer(downTextTemplate, rowData)));
            qrCodeConfig.setContent(content);
            try {
                BufferedImage bufferedImage = QrCodeGenerator.createQRImage(qrCodeConfig);
                String fileName = StringBaseOpt.castObjectToString(JSONTransformer.transformer(fileNameTemplate, rowData));
                fileName = StringUtils.isNotBlank(fileName) ? ( fileName.endsWith(".jpg") || fileName.endsWith(".png") ?
                        fileName : fileName + ".jpg")  : System.currentTimeMillis() + ".jpg";
                imageList.add(LeftRightPair.of(fileName, bufferedImage));
            }catch (IOException | WriterException e){
                logger.error(e.getMessage());
            }
        }
        if(imageList.isEmpty()){
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"data"}, dataOptContext.getLocale()));
        }

        if("single".equals(fileType)){ // 每个二维码创建一个文件
            if(imageList.size() == 1){
                try (InputStream inputStream = ImageOpt.imageToInputStream(imageList.get(0).getRight())) {
                    FileDataSet fileDataSet = new FileDataSet(
                            imageList.get(0).getLeft(),  inputStream.available(),inputStream);
                    bizModel.putDataSet(bizOptNode.getId(), fileDataSet.getData());
                }
            } else {
                List<Map<String, Object>> qrFiles = new ArrayList<>();
                for (LeftRightPair<String, BufferedImage> image : imageList) {
                    try (InputStream inputStream = ImageOpt.imageToInputStream(image.getRight())) {
                        FileDataSet fileDataSet = new FileDataSet(
                                image.getLeft(), inputStream.available(), inputStream);
                        qrFiles.add(fileDataSet.getData());
                    }
                }
                bizModel.putDataSet(bizOptNode.getId(), qrFiles);
            }
            return BizOptUtil.createResponseSuccessData(imageList.size());
        }

        BizModelJSONTransform varTrans2 = new BizModelJSONTransform(bizModel, qrData);
        String fileName = StringBaseOpt.castObjectToString(JSONTransformer.transformer(fileNameTemplate, varTrans2));
        if("pdf".equals(fileType)){ // 图片合并为 pdf
            try (ByteArrayOutputStream byteArrayOutputStream = new ByteArrayOutputStream()) {
                ImagesToPdf.bufferedImagesToA4SizePdf(
                        CollectionsOpt.mapCollectionToList(imageList, LeftRightPair::getRight), byteArrayOutputStream);
                String pdfFileName = StringUtils.isNotBlank(fileName) ? ( fileName.endsWith(".pdf") ? fileName : fileName + ".pdf")
                        : System.currentTimeMillis() + ".pdf";
                try (InputStream inputStream = new ByteArrayInputStream(byteArrayOutputStream.toByteArray())) {
                    FileDataSet fileDataSet = new FileDataSet(pdfFileName, inputStream.available(), inputStream);
                    bizModel.putDataSet(bizOptNode.getId(), fileDataSet.getData());
                    return BizOptUtil.createResponseSuccessData(1);
                }
            } catch (IOException e) {
                logger.error(e.getMessage(), e);
                return BizOptUtil.createResponseData(0, 1,
                        ResponseData.ERROR_PROCESS_FAILED, e.getMessage());
            }
        } else { // allInOne 图片合并为一个 大的 jpg 合并时每行几个二维码
            int qrEachRow = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "qrsEachRow", 2);
            int whiteSpace = qrCodeConfig.getPadding()>0 ? qrCodeConfig.getPadding() * 5 : 10;
            BufferedImage mergeIamge = ImageOpt.mergeImages(
                    CollectionsOpt.mapCollectionToList(imageList, LeftRightPair::getRight), qrEachRow, whiteSpace);
            String qrCodeFileName = StringUtils.isNotBlank(fileName) ?
                    ( fileName.endsWith(".jpg") || fileName.endsWith(".png") ?
                            fileName : fileName + ".jpg") : System.currentTimeMillis() + ".jpg";
            FileDataSet fileDataSet = new FileDataSet();
            try (InputStream inputStream = ImageOpt.imageToInputStream(mergeIamge)) {
                fileDataSet.setFileContent(qrCodeFileName, inputStream.available(), inputStream);
            }
            bizModel.putDataSet(bizOptNode.getId(), fileDataSet.getData());
            return BizOptUtil.createResponseSuccessData(1);
        }
    }

    //构建生成二维码参数
    private QrCodeConfig loadQrCodeConfig(BizModelJSONTransform varTrans, OptNode bizOptNode, String applicationId){
        QrCodeConfig config = new QrCodeConfig();

        int	height = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "height", 200);
        config.setQrHeight(height);
        config.setQrWidth(height);//正方形的二维码
        config.setPadding(OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "padding", 4));
        //.setTopText(topText)
        config.setTopTextFontSize(OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "topTextFontSize", 14));
        config.setTopTextFontType(OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "topTextFontType", "宋体"));
        config.setTopTextColor(OptNodeParamUtil.getColorParam(bizOptNode, varTrans, "topTextColor", Color.BLACK));
        //.setDownText(downText)
        config.setDownTextFontSize(OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "downTextFontSize", 12));
        config.setDownTextFontType(OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"downTextFontType","宋体"));
        config.setDownTextColor(OptNodeParamUtil.getColorParam(bizOptNode, varTrans, "downTextColor", Color.BLACK));
        config.setOffColor(OptNodeParamUtil.getColorParam(bizOptNode, varTrans, "offColor", Color.white).getRGB());
        config.setOnColor(OptNodeParamUtil.getColorParam(bizOptNode, varTrans,"onColor", Color.black).getRGB());
        config.setFrameColor(OptNodeParamUtil.getColorParam(bizOptNode, varTrans,"frameColor", Color.white));

        FileDataSet logoImageFile = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager, applicationId, "logoImage");
        if(logoImageFile!=null){
            try (InputStream inputStream = logoImageFile.getFileInputStream()) {
                if (inputStream != null) {
                    BufferedImage logoImage = ImageIO.read(inputStream);
                    config.setLogoImage(logoImage);
                }
            } catch (IOException e) {
                logger.error(e.getMessage());
            }
        }

        return config;
    }
}
