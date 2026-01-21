package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.report.ExcelExportUtil;
import com.centit.support.report.ExcelImportUtil;
import com.centit.support.report.ExcelReportUtil;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.DataSetOptUtil;
import net.locode.platform.file.service.FileInfoOpt;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.List;
import java.util.Map;


@Service("excelExportOperation")
public class ExcelExportOperation implements BizOperation {

    @Autowired
    private FileInfoOpt fileInfoOpt;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: excelOut
     * 导出Excel文件
     * data:{
     *    "__type__": "variable",
     *    "value": "变量， 数据集就用这个",
     *}，
     * optType : "blank | append | template | jxls",
     * fileName : "excel文件名 optType = blank | template | jxls",
     * toPdf: "true | false 文件是否转换为pdf ",
     * templateFile : "模版文件 optType = template | jxls",
     * excelFile : "已有excel文件 optType = append",
     * mergeCellColumnRange : "合并单元格列范围 2,3, AA-AC 支持枚举和范围设置， 0 和 空表示没有合并的列，optType = blank | append | template "，
     * sheet : "sheetName （文字）或者 sheetIndex（数字） optType = template | append",
     * asTemplate : "true | false 被最加的文件 excelFile 是否作为模版 optType = append",
     * beginRow : "开始行 optType = template 或者 optType = append && asTemplate = true",
     * columnFieldMap : { // optType = blank | append | template"
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "列：列名、 AA 或者 列序号 27; optType = blank key为title标题名"，
     *        value: "属性名",
     *      }
     *    ]
     * }，
     * mergedCellUserUpper : "true | false true 合并单元格使用上一行的值， false 为null",
     * 老版本中有一个编码属性在代码中没有使用到 charset : "utf-8 | gbk | ...",
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 Excel FileDataSet
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        Object writeData = bizOptNode.getParam(varTrans, "data");
        if (writeData == null)
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"data"}, dataOptContext.getLocale()));
        /* optType（生成方式） ： blank, append, template, jxls；*/
        String optType = bizOptNode.getStringParam(varTrans, "optType", "blank");
        Map<String, String> columnFieldMap = bizOptNode.getStringMapParam(varTrans, "columnFieldMap");
        if(!"jxls".equals(optType) && (columnFieldMap == null || columnFieldMap.isEmpty())){
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"columnDescValue"}, dataOptContext.getLocale()));
        }
        String sheetName = bizOptNode.getStringParam(varTrans, "sheetName", "Sheet1");
        boolean transToPdf = bizOptNode.getBooleanParam(varTrans,"toPdf",false);

        String mergeColCell =  bizOptNode.getStringParam(varTrans, "mergeCellColumnRange", null);

        if ("append".equals(optType)) {
            FileDataSet fileDataSet = bizOptNode.getFileParam(varTrans, fileInfoOpt, "excelFile");
            if (fileDataSet == null) {
                return BizOptUtil.createResponseData(0, 1,
                        ResponseData.ERROR_USER_CONFIG,
                        messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"excelFile"}, dataOptContext.getLocale()));
            }
            try (InputStream inputStream = fileDataSet.getFileInputStream()) {
                XSSFWorkbook xssfWorkbook = new XSSFWorkbook(inputStream);
                XSSFSheet sheet = xssfWorkbook.getSheet(sheetName);
                if (sheet == null) {
                    sheet = xssfWorkbook.createSheet(sheetName);
                }

                boolean asTemplate = bizOptNode.getBooleanParam(varTrans,"asTemplate",false);
                List<Map<String, Object>> dataAsList = DataSetOptUtil.objectToDataList(writeData);
                if (asTemplate) {
                    //从第几行开始插入
                    int beginRow = bizOptNode.getIntParam(varTrans, "beginRow",  0);
                    Map<Integer, String> mapInfo = ExcelImportUtil.mapColumnIndex(columnFieldMap);
                    ExcelExportUtil.saveObjectsToExcelSheet(sheet, dataAsList, mapInfo, beginRow, true, mergeColCell);
                } else {
                    //获取表达式信息
                    String[] titles = columnFieldMap.keySet().toArray(new String[0]);
                    String[] fields = columnFieldMap.values().toArray(new String[0]);
                    ExcelExportUtil.generateExcelSheet(sheet, dataAsList, titles, fields);
                }

                ByteArrayOutputStream byteArrayOutputStream = new ByteArrayOutputStream();
                xssfWorkbook.write(byteArrayOutputStream);
                ByteArrayInputStream byteArrayInputStream = new ByteArrayInputStream(byteArrayOutputStream.toByteArray());
                if (transToPdf) {
                    fileDataSet.setFileData(excel2pdf(byteArrayInputStream));
                } else {
                    fileDataSet.setFileData(byteArrayInputStream);
                }
                byteArrayOutputStream.close();
                xssfWorkbook.close();
                bizModel.putDataSet(bizOptNode.getId(), fileDataSet.getData());
                return BizOptUtil.createResponseSuccessData(1);
            }
        }

        String fileName = bizOptNode.getStringParam(varTrans, "fileName", null);
        if (StringUtils.isBlank(fileName)) {
            fileName = DatetimeOpt.convertDateToString(DatetimeOpt.currentUtilDate(), "yyyyMMDD_HHmm");
        }
        if (transToPdf) {
            if (!fileName.endsWith(".pdf")) {
                fileName = (fileName.endsWith(".xlsx") ? fileName.substring(0, fileName.length() - 5) : fileName) + ".pdf";
            }
        } else {
            fileName = fileName.endsWith(".xlsx") ? fileName : fileName + ".xlsx";
        }

        //根据模板生成
        if (StringUtils.equalsAny(optType, "jxls", "template")) {
            FileDataSet fileDataSet = bizOptNode.getFileParam(varTrans, fileInfoOpt, "templateFile");
            if (fileDataSet == null) {
                return BizOptUtil.createResponseData(0, 1,
                        ResponseData.ERROR_FIELD_INPUT_NOT_VALID,
                        messageSource.getMessage("error.701.field_is_blank", new String[]{"excel template"}, dataOptContext.getLocale()));
            }
            ByteArrayOutputStream byteArrayOutputStream = new ByteArrayOutputStream();
            try (InputStream inputStream = fileDataSet.getFileInputStream()) {
                if ("jxls".equals(optType)) {
                    ExcelReportUtil.exportExcel(inputStream, byteArrayOutputStream, DataSetOptUtil.fetchFirstRow(writeData));
                } else {
                    //从第几行开始插入
                    int beginRow = bizOptNode.getIntParam(varTrans, "beginRow",  0);
                    //指定写入第几个sheet中
                    XSSFWorkbook xssfWorkbook = new XSSFWorkbook(inputStream);
                    XSSFSheet sheet = xssfWorkbook.getSheet(sheetName);
                    if (sheet == null) {
                        return BizOptUtil.createResponseData(0, 1,
                                ObjectException.NULL_EXCEPTION,
                                messageSource.getMessage("dde.604.data_source_not_found2", new String[]{sheetName}, dataOptContext.getLocale()));
                    }
                    Map<Integer, String> mapInfo = ExcelImportUtil.mapColumnIndex(columnFieldMap);
                    ExcelExportUtil.saveObjectsToExcelSheet(sheet, DataSetOptUtil.objectToDataList(writeData),
                            mapInfo, beginRow, true, mergeColCell);

                    xssfWorkbook.write(byteArrayOutputStream);
                    xssfWorkbook.close();
                }
            }
            ByteArrayInputStream byteArrayInputStream = new ByteArrayInputStream(byteArrayOutputStream.toByteArray());
            FileDataSet objectToDataSet = transToPdf ?
                    new FileDataSet(fileName, -1, excel2pdf(byteArrayInputStream)) :
                    new FileDataSet(fileName, byteArrayInputStream.available(), byteArrayInputStream);
            bizModel.putDataSet(bizOptNode.getId(), objectToDataSet.getData());
            byteArrayOutputStream.close();
            return BizOptUtil.createResponseSuccessData(1);
        }
        //获取表达式信息
        String[] titles = columnFieldMap.keySet().toArray(new String[0]);
        String[] fields = columnFieldMap.values().toArray(new String[0]);
        InputStream inputStream = ExcelExportUtil.generateExcelStream(sheetName, DataSetOptUtil.objectToDataList(writeData), titles, fields);
        FileDataSet objectToDataSet = transToPdf ? new FileDataSet(fileName,
                -1, excel2pdf(inputStream)) : new FileDataSet(fileName, inputStream.available(), inputStream);
        bizModel.putDataSet(bizOptNode.getId(), objectToDataSet.getData());
        return BizOptUtil.createResponseSuccessData(1);
    }

    private OutputStream excel2pdf(InputStream in) {
        OutputStream outPdf = new ByteArrayOutputStream();
        com.centit.support.office.OfficeToPdf.excel2Pdf(in, outPdf);
        return outPdf;
    }
}
