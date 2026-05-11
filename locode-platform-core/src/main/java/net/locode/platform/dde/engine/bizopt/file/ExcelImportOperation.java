package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.algorithm.StringRegularOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.report.ExcelImportUtil;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.InputStream;
import java.util.List;
import java.util.Map;


@Service("excelImportOperation")
public class ExcelImportOperation implements BizOperation {

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: excelIn
     * 读取Excel文件中的数据
     * excelFile : "excel文件",
     * sheet : "sheetName （文字）或者 sheetIndex（数字）",
     * beginRow : "开始行",
     * endRow : "结束行",
     * headerInRow : "true | false 标题是否在行头"
     * headerRow : "标题行 headerInRow = true"
     * beginColumn : "开始列 headerInRow = true"",
     * endColumn : "结束列 headerInRow = true",
     * columnFieldMap : { // 列字段映射 headerInRow = false"
     *    "__type__": "list-as-map",
     *    "value": [
     *     {  key: "列：列名 AA 或者 列需要 27"，
     *        value: "属性名",
     *      }
     *    ]
     * }，
     * mergedCellUserUpper : "true | false true 合并单元格使用上一行的值， false 为null"
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 数据列表
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        FileDataSet excelFile = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(),"excelFile");
        if (excelFile == null){
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found", null, dataOptContext.getLocale()));
        }

        String sheetName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "sheet", null);
        int sheetIndex = -1;
        if(StringUtils.isBlank(sheetName)){
            sheetIndex = 0;
        }else if(StringRegularOpt.isDigit(sheetName)){
            sheetIndex = Integer.parseInt(sheetName);
        }

        try (InputStream inputStream = excelFile.getFileInputStream()) {
            int beginRow = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "beginRow", 0);
            int endRow = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "endRow", 0);
            boolean mergedCellUserUpper = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans,
                    "mergedCellUserUpper", false);
            boolean headerInRow = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "headerInRow", true);
            List<Map<String, Object>> datas;
            if(headerInRow){
                int beginColumn = ExcelImportUtil.mapColumnIndex(OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "beginColumn", "0"));
                int endColumn = ExcelImportUtil.mapColumnIndex(OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "endColumn", "0"));
                int headerRow =  OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "headerRow", 0);

                if(mergedCellUserUpper){
                    datas = sheetIndex == -1?
                            ExcelImportUtil.loadMapFromExcelSheetUseMergeCell(inputStream, sheetName, headerRow,beginRow,endRow,beginColumn,endColumn):
                            ExcelImportUtil.loadMapFromExcelSheetUseMergeCell(inputStream,sheetIndex,headerRow,beginRow,endRow,beginColumn,endColumn);
                } else {
                    datas =  sheetIndex == -1?
                            ExcelImportUtil.loadMapFromExcelSheet(inputStream,sheetName,headerRow,beginRow,endRow,beginColumn,endColumn):
                            ExcelImportUtil.loadMapFromExcelSheet(inputStream,sheetIndex,headerRow,beginRow,endRow,beginColumn,endColumn);
                }

            } else {
                Map<String, String> headers = OptNodeParamUtil.getStringMapParam(bizOptNode, varTrans, "columnFieldMap");
                if(headers ==null || headers.isEmpty()){
                    datas = sheetIndex == -1?
                            ExcelImportUtil.loadMapFromExcelSheetUseIndexAsKey(inputStream, sheetName, beginRow, endRow, mergedCellUserUpper) :
                            ExcelImportUtil.loadMapFromExcelSheetUseIndexAsKey(inputStream, sheetIndex, beginRow, endRow, mergedCellUserUpper);
                } else {
                    Map<Integer, String> headDesc = ExcelImportUtil.mapColumnIndex(headers);
                    if (mergedCellUserUpper) {
                        datas = sheetIndex == -1?
                                ExcelImportUtil.loadMapFromExcelSheetUseMergeCell(inputStream, sheetName, headDesc, beginRow, endRow) :
                                ExcelImportUtil.loadMapFromExcelSheetUseMergeCell(inputStream, sheetIndex, headDesc, beginRow, endRow);
                    } else {
                        datas = sheetIndex == -1?
                                ExcelImportUtil.loadMapFromExcelSheet(inputStream, sheetName, headDesc, beginRow, endRow) :
                                ExcelImportUtil.loadMapFromExcelSheet(inputStream, sheetIndex, headDesc, beginRow, endRow);
                    }
                }
            }
            if(datas==null){
                return BizOptUtil.createResponseData(0, 1,
                        ResponseData.ERROR_POSTCONDITION_FAILED,
                        messageSource.getMessage("dde.705.no_data_was_generated", null, dataOptContext.getLocale()));
            }
            bizModel.putDataSet(bizOptNode.getId(), datas);
            return BizOptUtil.createResponseSuccessData(datas.size());
        }
    }

}
