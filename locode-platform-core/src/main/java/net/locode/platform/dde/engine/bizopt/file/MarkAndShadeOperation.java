package net.locode.platform.dde.engine.bizopt.file;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileIOOpt;
import com.centit.support.file.FileType;
import com.centit.support.image.ImageOpt;
import com.centit.support.office.PdfUtil;
import com.centit.support.office.Watermark4Pdf;
import com.itextpdf.text.Image;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.awt.*;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

@Service("markAndShadeOperation")
public class MarkAndShadeOperation implements BizOperation {

    //private static final Logger logger = LoggerFactory.getLogger(WaterMarkOperation.class);

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: markShade
     * 添加水印：给文件(s) 添加水印或者底纹
     * optType : "imageText | pdfText | pdfImage | textShade ",
     * fileData :{ // 需要添加水印文件(S)，目前仅支持图片和pdf
     *    "__type__": "variable",
     *    "value": "变量， 数据集就用这个",
     *}，
     * //-- 以下是 optType = pdfImage 给pdf添加图片水印 时的参数
     * imageFile ："图片文件"，
     * x : "float 水印图片的X坐标，比例值-1 ～ 1 之间，0.5为pdf页面中心",
     * y : "float 水印图片的Y坐标，比例值-1 ～ 1 之间 0.5为pdf页面中心",
     * width : "float 水印图片的宽度，<0 为原始图片宽度 , 0~1之间为缩放比例， &bg;1 为实际值 ",
     * height : "float 水印图片的高度，<0 为原始图片高度 , 0~1之间为缩放比例， &bg;1 为实际值",
     * opacity : "float 水印图片的透明度，0~1之间",
     * page : "int 水印图片的所在页码，-1为所有页面都添加水印，0~N为指定页码添加水印",
     * //-- 以下是 optType = imageText 给图片文件(s)添加文字(S)水印
     * fontType : "string 水印字体",
     * fontSize : "string 水印字体大小",
     * color : "string 水印颜色",
     * textList : [
     *  { x: "x坐标",
     *    y: "y坐标",
     *    text: "文字"}
     *  ],
     * //-- 以下是 optType = pdfText 给pdf添加文字水印
     * fontType : "string 水印字体 这个暂时无效",
     * fontSize : "string 水印字体大小",
     * color : "string 水印颜色",
     * rotation : "string 水印旋转角度",
     * opacity : "string 水印透明度",
     * text : "string 水印文字",
     * isRepeat : "true | false 水印是否重复",
     * //-- 以下是 optType = textShade 给pdf中的文字添加底色
     * color : "string 水印颜色",
     * text : "文字列表，可以是单个文字，也可以是一个文字列表"
     * @param bizModel 业务模型
     * @param bizOptNode 业务操作JSON
     * @param dataOptContext 数据操作上下文
     * @return 添加水印后的文件(S)
     * @throws Exception 压缩失败
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        List<FileDataSet> files = OptNodeParamUtil.getFileListParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "fileData");
        if (files == null || files.isEmpty()){
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"fileData"}, dataOptContext.getLocale()));
        }
        // imageText / pdfText / pdfImage
        String optType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "optType", "unknown");
        if("imageText".equalsIgnoreCase(optType)){
            return addImageWaterMark(bizModel,varTrans, bizOptNode, files, dataOptContext);
        } else if("pdfText".equalsIgnoreCase(optType)){
            return addPdfWaterMark(bizModel,varTrans, bizOptNode, files, dataOptContext);
        } else if("pdfImage".equalsIgnoreCase(optType)){
            return addImage2Pdf(bizModel, varTrans, bizOptNode, files, dataOptContext);
        } else if("textShade".equalsIgnoreCase(optType)){
            return addPdfShade(bizModel, varTrans, bizOptNode, files, dataOptContext);
        } else {
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.FUNCTION_NOT_SUPPORT,
                    messageSource.getMessage("dde.613.file_type_not_support", null, dataOptContext.getLocale()));
        }
    }

    private void checkFileType(String fileType, String[] fileTypes){
        if(StringUtils.isNotBlank(fileType) || Strings.CI.equalsAny(fileType, fileTypes )){
           return;
        }
        throw new ObjectException(ObjectException.FUNCTION_NOT_SUPPORT,
                I18nSupport.getMessage("dde.613.file_type_not_support_type", fileType));
    }

    private ResponseData addImage2Pdf(BizModel bizModel, BizModelJSONTransform varTrans, OptNode bizOptNode,
                                      List<FileDataSet> files, DataOptContext dataOptContext) throws Exception{
        //获取参数
        int  page = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "page", -1);
        float  x = OptNodeParamUtil.getFloatParam(bizOptNode, varTrans, "x", 0.5f);
        float  y = OptNodeParamUtil.getFloatParam(bizOptNode, varTrans, "y", 0.5f);
        float  w = OptNodeParamUtil.getFloatParam(bizOptNode, varTrans, "width", -1f);
        float  h = OptNodeParamUtil.getFloatParam(bizOptNode, varTrans, "height", -1f);
        float opacity = OptNodeParamUtil.getFloatParam(bizOptNode, varTrans, "opacity", 0.5f);
        FileDataSet imageFile = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "imageFile");
        if (imageFile == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.img_file_not_found", null, dataOptContext.getLocale()));
        }
        Image image;
        try (InputStream inputStream = imageFile.getFileInputStream()) {
            image = Watermark4Pdf.createPdfImage(FileIOOpt.readBytesFromInputStream(inputStream));
        }
        List<Object> imagePdfFiles = new ArrayList<>();
        for (FileDataSet fileDataSet : files){
            checkFileType(fileDataSet.getFileType(), new String[]{"pdf"});
            ByteArrayOutputStream pdfFile = new ByteArrayOutputStream();
            try (InputStream inputStream = fileDataSet.getFileInputStream()) {
                Watermark4Pdf.addImage2Pdf(inputStream, pdfFile, page, image, opacity, x, y, w, h);
            }
            FileDataSet pdfDataset = new FileDataSet(fileDataSet.getFileName(),
                    pdfFile.size(), pdfFile);
            pdfDataset.setFolderPath(fileDataSet.getFolderPath());
            imagePdfFiles.add(pdfDataset.getData());
        }
        if(imagePdfFiles.size() == 1){
            bizModel.putDataSet(bizOptNode.getId(), imagePdfFiles.get(0));
        }else{
            bizModel.putDataSet(bizOptNode.getId(), imagePdfFiles);
        }
        return BizOptUtil.createResponseSuccessData(imagePdfFiles.size());
    }

    private ResponseData addImageWaterMark(BizModel bizModel, BizModelJSONTransform varTrans, OptNode bizOptNode,
                                           List<FileDataSet> files, DataOptContext dataOptContext) throws IOException {
        //获取参数 BufferedImage image, String waterMark, String fontType, Color color, int size, float x, float y
        String fontType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"fontType", "宋体");
        int fontSize = OptNodeParamUtil.getIntParam(bizOptNode, varTrans,"fontSize", 14);
        //文字默认为黑色
        Color markColor = OptNodeParamUtil.getColorParam(bizOptNode, varTrans, "color", Color.BLACK);
        JSONArray textArray = OptNodeParamUtil.getArrayParam(bizOptNode, varTrans,"textList");
        List<ImageOpt.ImageTextInfo> textList = new ArrayList<>();
        if(textArray!=null) {
            for (Object obj : textArray){
                if(obj instanceof JSONObject textObj){
                    String text = textObj.getString("text");
                    textList.add(ImageOpt.createImageText(textObj.getFloatValue("x"),
                            textObj.getFloatValue("y"), text ));
                }
            }
        }
        List<Object> imageFiles = new ArrayList<>();
        for (FileDataSet fileDataSet : files){
            String imageType = FileType.getFileExtName(fileDataSet.getFileName());
            if(StringUtils.isBlank(imageType)){
                imageType = "png";
            }else {
                imageType = imageType.toLowerCase();
            }
            checkFileType(imageType, new String[]{"png", "jpg", "jpeg", "gif"});
            ByteArrayOutputStream imageFile = new ByteArrayOutputStream();
            try (InputStream inputStream = fileDataSet.getFileInputStream()) {
                if(ImageOpt.addTextToImage(inputStream, imageType, imageFile,
                        fontType, markColor, fontSize, textList)) {
                    FileDataSet imageDataset = new FileDataSet(fileDataSet.getFileName(),
                            imageFile.size(), imageFile);
                    imageDataset.setFolderPath(fileDataSet.getFolderPath());
                    imageFiles.add(imageDataset.getData());
                }
            }
        }
        if(imageFiles.size() == 1){
            bizModel.putDataSet(bizOptNode.getId(), imageFiles.get(0));
        }else{
            bizModel.putDataSet(bizOptNode.getId(), imageFiles);
        }
        return BizOptUtil.createResponseSuccessData(imageFiles.size());
    }

    private ResponseData addPdfWaterMark(BizModel bizModel, BizModelJSONTransform varTrans, OptNode bizOptNode,
                                         List<FileDataSet> files, DataOptContext dataOptContext) throws IOException {
        //获取参数
        String waterMark = OptNodeParamUtil.getStringParam(bizOptNode, varTrans,"text", null);
        float opacity =  OptNodeParamUtil.getFloatParam(bizOptNode, varTrans, "opacity", 0.5f);
        float rotation = OptNodeParamUtil.getFloatParam(bizOptNode, varTrans, "rotation", -45f);
        float fontSize = OptNodeParamUtil.getFloatParam(bizOptNode, varTrans, "fontSize", 14f);
        boolean isRepeat= OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isRepeat", false);
        if (StringUtils.isBlank(waterMark)){
            UserInfo userDetails = dataOptContext.getCurrentUser();
            waterMark = userDetails.getUserCode() + "-" + DatetimeOpt.currentDatetime();
        }
        List<Object> pdfFiles = new ArrayList<>();
        for (FileDataSet fileDataSet : files){
            checkFileType(fileDataSet.getFileType(), new String[]{"pdf"});
            ByteArrayOutputStream pdfFile = new ByteArrayOutputStream();
            try (InputStream inputStream = fileDataSet.getFileInputStream()) {
                Watermark4Pdf.addWatermark4Pdf(inputStream, pdfFile, waterMark, opacity, rotation, fontSize, isRepeat);
            }

            FileDataSet pdfDataset = new FileDataSet(fileDataSet.getFileName(),
                    pdfFile.size(), pdfFile);
            pdfDataset.setFolderPath(fileDataSet.getFolderPath());
            pdfFiles.add(pdfDataset.getData());
        }
        if(pdfFiles.size() == 1){
            bizModel.putDataSet(bizOptNode.getId(), pdfFiles.get(0));
        }else{
            bizModel.putDataSet(bizOptNode.getId(), pdfFiles);
        }
        return BizOptUtil.createResponseSuccessData(pdfFiles.size());
    }

    private ResponseData addPdfShade(BizModel bizModel, BizModelJSONTransform varTrans, OptNode bizOptNode,
                                         List<FileDataSet> files, DataOptContext dataOptContext) throws Exception{
        //获取参数
        List<String> keyWords = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans,"text");
        Color shadeColor =  OptNodeParamUtil.getColorParam(bizOptNode, varTrans, "color", Color.YELLOW);
        List<Object> pdfFiles = new ArrayList<>();
        for (FileDataSet fileDataSet : files){
            checkFileType(fileDataSet.getFileType(), new String[]{"pdf"});
            ByteArrayOutputStream pdfFile = new ByteArrayOutputStream();
            try (InputStream inputStream = fileDataSet.getFileInputStream()) {
                PdfUtil.pdfHighlightKeywords(inputStream, pdfFile, keyWords, shadeColor, "");//加密的pdf需要传入密码
            }
            FileDataSet pdfDataset = new FileDataSet(fileDataSet.getFileName(),
                    pdfFile.size(), pdfFile);
            pdfDataset.setFolderPath(fileDataSet.getFolderPath());
            pdfFiles.add(pdfDataset.getData());
        }
        if(pdfFiles.size() == 1){
            bizModel.putDataSet(bizOptNode.getId(), pdfFiles.get(0));
        }else{
            bizModel.putDataSet(bizOptNode.getId(), pdfFiles);
        }
        return BizOptUtil.createResponseSuccessData(pdfFiles.size());
    }

}
