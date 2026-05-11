package net.locode.platform.dde.engine.bizopt.file;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.file.FileIOOpt;
import com.centit.support.report.JsonDocxContext;
import fr.opensagres.xdocreport.core.XDocReportException;
import fr.opensagres.xdocreport.document.IXDocReport;
import fr.opensagres.xdocreport.document.images.ByteArrayImageProvider;
import fr.opensagres.xdocreport.document.registry.XDocReportRegistry;
import fr.opensagres.xdocreport.template.IContext;
import fr.opensagres.xdocreport.template.TemplateEngineKind;
import fr.opensagres.xdocreport.template.formatter.FieldsMetadata;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.*;
import java.util.Map;

@Service("docReportOperation")
public class DocReportOperation  implements BizOperation {

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: report
     * 生成格式化文书（报告）
     * data:{
     *    "__type__": "variable",
     *    "value": "变量， 数据集就用这个",
     *}，
     * fileName : "文书文件名",
     * templateFile : "模版文件word模版文件.docx",
     * toPdf: "true | false 文件是否转换为pdf ",
     * pictures: { //图片MAP
     *     "图片字段名": "图片数据集"
     * }
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 格式化文书（docx、pdf文件）
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        FileDataSet templateFile = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "templateFile");
        if (templateFile == null) {
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                    messageSource.getMessage("error.701.field_is_blank", new String[]{"template file(docx)"}, dataOptContext.getLocale()));
        }
        boolean transToPdf = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans,"toPdf",false);
        String fileName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "fileName", null);
        if(transToPdf){
            if(! StringUtils.endsWithIgnoreCase(fileName, ".pdf")) {
                fileName = fileName +".pdf";
            }
        } else {
            if(! StringUtils.endsWithIgnoreCase(fileName, ".docx")) {
                fileName = fileName +".docx";
            }
        }
        Map<String, Object> pictures = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "pictures");
        Object data = OptNodeParamUtil.getParam(bizOptNode, varTrans, "data");
        JSONObject docData = null;
        if(data instanceof JSONObject jsonObject){
            docData = jsonObject;
        } else {
            Map<String, Object> docMap = DataSetOptUtil.fetchFirstRow(data);
            if(docMap != null){
                docData = JSONObject.from(docMap);
            }
        }
        if(docData == null){
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"data"}, dataOptContext.getLocale()));
        }

        ByteArrayInputStream in = generateWord(varTrans, docData, templateFile, pictures, dataOptContext.getOptApiInfo().getApplicationId());
        FileDataSet dataSet = transToPdf? new FileDataSet(fileName,
                -1, word2Pdf(in)) : new FileDataSet(fileName, -1, in);
        bizModel.putDataSet(bizOptNode.getId(), dataSet.getData());
        return BizOptUtil.createResponseSuccessData(1);
    }

    private FieldsMetadata getFieldsMetadata(BizModelJSONTransform varTrans, Map<String, Object> pictures, JSONObject docData, String applicationId) throws Exception {
        FieldsMetadata metadata = new FieldsMetadata();
        if (pictures != null) {
            int i = 0;
            for (Map.Entry<String, Object> map : pictures.entrySet()) {
                i++;
                addImageMeta(varTrans, metadata, docData, map.getValue(), map.getKey(), "image_" + i, applicationId);
            }
        }
        return metadata;
    }

    private void addImageMeta(BizModelJSONTransform varTrans, FieldsMetadata metadata, JSONObject docData, Object fileIdOrDataset,
                              String imageName, String placeholder, String applicationId) throws Exception {
        FileDataSet fileDataSet = OptNodeParamUtil.fetchFileDataSet(varTrans, fileManager, applicationId, fileIdOrDataset, false);
        if(fileDataSet==null) return;
        metadata.addFieldAsImage(imageName, placeholder);
        //书签，数据集+img_+图片字段
        try (InputStream inputStream = fileDataSet.getFileInputStream()) {
            docData.put(placeholder, new ByteArrayImageProvider(FileIOOpt.readBytesFromInputStream(inputStream)));
        }
    }

    private ByteArrayInputStream generateWord(BizModelJSONTransform varTrans, JSONObject docData,
                                              FileDataSet templateFile, Map<String, Object> pictures, String applicationId) throws Exception {
        // 准备图片元数据
        FieldsMetadata metadata = getFieldsMetadata(varTrans, pictures, docData, applicationId);
        try (InputStream in = templateFile.getFileInputStream()) {
            // 1) Load ODT file and set Velocity template engine and cache it to the registry
            IXDocReport report = XDocReportRegistry.getRegistry().loadReport(in, TemplateEngineKind.Freemarker, false);
            // 2) Create Java model context
            IContext context = new JsonDocxContext(docData);
            report.setFieldsMetadata(metadata);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            report.process(context, out);
            return new ByteArrayInputStream(out.toByteArray());
        } catch (IOException | XDocReportException e) {
            throw new ObjectException(ResponseData.ERROR_PROCESS_FAILED, e.getMessage());
        }
    }

    private OutputStream word2Pdf(InputStream in) {
        OutputStream outPdf = new ByteArrayOutputStream();
        com.centit.support.office.OfficeToPdf.word2Pdf(in, outPdf, "docx");
        return outPdf;
    }
}
