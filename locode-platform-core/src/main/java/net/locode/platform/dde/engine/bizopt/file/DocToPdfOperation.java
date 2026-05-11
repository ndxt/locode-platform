package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.common.ObjectException;
import com.centit.support.file.FileIOOpt;
import com.centit.support.file.FileType;
import com.centit.support.office.OfdUtil;
import com.centit.support.office.OfficeToPdf;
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
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * type: toPdf
     * 将 word、excel、html、ppt、ofd 转换为 pdf
 */
@Service("docToPdfOperation")
public class DocToPdfOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(DocToPdfOperation.class);

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * 将文档转换为 PDF 文件
     * file: "文件数据源，支持 doc、docx、xls、xlsx、ofd、pdf 等格式， 可以是一个文件，也可以是多个文件",
     * fileType: "文件类型，如 doc、docx、xls、xlsx，当文件名没有扩展名时使用 String"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 PDF 文件或文件列表
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        List<FileDataSet> fileDataList = OptNodeParamUtil.getFileListParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "file");
        if (fileDataList == null || fileDataList.isEmpty()) {
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"file"}, dataOptContext.getLocale()));
        }

        String fileType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "fileType", null);
        List<Map<String, Object>> pdfFileList = new ArrayList<>();
        for (FileDataSet fileDataSet : fileDataList) {
            if (fileDataSet == null) {
                continue;
            }
            try {
                String extName = FileType.getFileExtName(fileDataSet.getFileName());
                if (StringUtils.isBlank(extName)) {
                    extName = fileType;
                }
                ByteArrayOutputStream pdfFile = new ByteArrayOutputStream();
                if (convertFileToPdf(fileDataSet, extName, pdfFile)) {
                    FileDataSet pdfDataset = new FileDataSet(FileType.truncateFileExtNameWithPath(fileDataSet.getFileName()) + ".pdf",
                            pdfFile.size(), pdfFile);
                    pdfDataset.setFolderPath(fileDataSet.getFolderPath());
                    pdfFileList.add(pdfDataset.getData());
                }
            } catch (Exception e) {
                logger.error("Failed to convert file: {}", fileDataSet.getFileName(), e);
            }
        }
        if(pdfFileList.size() == 1){
            bizModel.putDataSet(bizOptNode.getId(), pdfFileList.get(0));
        }else {
            bizModel.putDataSet(bizOptNode.getId(), pdfFileList);
        }
        return BizOptUtil.createResponseSuccessData(pdfFileList.size());
    }

    private boolean convertFileToPdf(FileDataSet fileDataSet, String extName, ByteArrayOutputStream pdfFile) throws IOException {
        if (StringUtils.isBlank(extName)) {
            return false;
        }
        try (InputStream inputStream = fileDataSet.getFileInputStream()) {
            if ("doc".equalsIgnoreCase(extName) || "docx".equalsIgnoreCase(extName)) {
                OfficeToPdf.word2Pdf(inputStream, pdfFile, extName.toLowerCase());
            } else if ("xls".equalsIgnoreCase(extName) || "xlsx".equalsIgnoreCase(extName)) {
                OfficeToPdf.excel2Pdf(inputStream, pdfFile);
            } else if ("ofd".equalsIgnoreCase(extName)) {
                OfdUtil.ofd2Pdf(inputStream, pdfFile);
            } else if ("pdf".equalsIgnoreCase(extName)) {
                FileIOOpt.writeInputStreamToOutputStream(inputStream, pdfFile);
            } else {
                return false;
            }
        }
        return true;
    }
}
