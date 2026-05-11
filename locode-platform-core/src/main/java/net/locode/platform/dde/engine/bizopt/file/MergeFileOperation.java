package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.common.ObjectException;
import com.centit.support.office.PdfUtil;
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
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * type: fileMerge
     * 合并 图片文件、pdf文档、 文本文件
 */
@Service("mergeFileOperation")
public class MergeFileOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(MergeFileOperation.class);

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * 合并文件操作
     * file: "文件数据源，可以是一个文件，也可以是多个文件",
     * fileType: "文件类型，pdf、txt、jpeg 等 String 目前支持 pdf",
     * fileName: "合并后的文件名 String"
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 合并后的文件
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
        // 文件类型 pdf、 txt、 jpeg ; 目前支持 pdf
        String fileType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "fileType", "pdf");
        if ("pdf".equals(fileType)) {
            try {
                String fileName = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "fileName", "");
                if (StringUtils.isBlank(fileName)) {
                    fileName = DatetimeOpt.convertDateToString(DatetimeOpt.currentUtilDate(), "yyyyMMdd_HHmmss") + ".pdf";
                }

                ByteArrayOutputStream bytesOS = new ByteArrayOutputStream();
                List<InputStream> osPdfs = new ArrayList<>();
                try {
                    for (FileDataSet file : fileDataList) {
                        if (file != null) {
                            InputStream inputStream = file.getFileInputStream();
                            if (inputStream != null) {
                                osPdfs.add(inputStream);
                            }
                        }
                    }
                    if (osPdfs.isEmpty()) {
                        return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                                messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"file"}, dataOptContext.getLocale()));
                    }
                    PdfUtil.mergePdfFiles(bytesOS, osPdfs);
                    FileDataSet mergedFile = new FileDataSet(fileName, bytesOS.size(), bytesOS);
                    bizModel.putDataSet(bizOptNode.getId(), mergedFile.getData());
                    return BizOptUtil.createResponseSuccessData(1);
                } finally {
                    for (InputStream inputStream : osPdfs) {
                        try {
                            inputStream.close();
                        } catch (Exception e) {
                            logger.warn("Failed to close input stream", e);
                        }
                    }
                }
            } catch (Exception e) {
                logger.error("Failed to merge PDF files", e);
                return BizOptUtil.createResponseData(0, 0,
                        ResponseData.ERROR_PROCESS_FAILED, e.getMessage());
            }
        }
        return BizOptUtil.createResponseSuccessData(0);
    }
}
