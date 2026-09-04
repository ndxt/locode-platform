package net.locode.platform.dde.engine.bizopt.file;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

@Service("loadFileOperation")
public class LoadFileOperation implements BizOperation {

    //private static final Logger logger = LoggerFactory.getLogger(AuthFileAccessOperation.class);
    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: fileLoad
     * 加载文件, 可以一次加载多个文件
     * fileId: [fileId1, fileId2, ...],  // 可以是单个文件:单个字符串，也可以是多个文件：字符串数组
     * isPreview: "true | false, 是否是获取预览文件， 默认值为false",
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 文件（列表）数据
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        List<String> files = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "fileId");
        if(files==null || files.isEmpty()){
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"fileId"}, dataOptContext.getLocale()));
        }
        boolean isPreview = OptNodeParamUtil.getBooleanParam(bizOptNode, varTrans, "isPreview", false);
        List<JSONObject> fileInfos = new ArrayList<>(files.size());
        dataOptContext.recordCurrentInputCount(files.size());
        dataOptContext.checkInputRows(files.size());
        String topUnit = dataOptContext.fetchTopUnit();
        for(String fileId : files){
            dataOptContext.checkExecutionAllowed();
            JSONObject fileInfo = isPreview ? fileManager.loadPreviewFileContent(topUnit, fileId)
                    : fileManager.loadFileContent(topUnit, fileId);
            if(fileInfo!=null) {
                fileInfos.add(fileInfo);
            }
        }
        if(fileInfos.isEmpty()){
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"fileIds"}, dataOptContext.getLocale()));
        }
        if(fileInfos.size()==1){
            JSONObject output = fileInfos.get(0);
            long outputBytes = fileSize(output);
            if (outputBytes < 0 && dataOptContext.hasMaxBytesLimit()) {
                throw new ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
                    I18nSupport.getMessage("dde.703.fileload_file_size_unknown"));
            }
            dataOptContext.markOutputChecked(output, 1, Math.max(0L, outputBytes));
            bizModel.putDataSet(bizOptNode.getId(), fileInfos.get(0));
        }else{
            long outputBytes = totalFileSize(fileInfos);
            if (outputBytes < 0 && dataOptContext.hasMaxBytesLimit()) {
                throw new ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
                    I18nSupport.getMessage("dde.703.fileload_file_size_unknown"));
            }
            dataOptContext.markOutputChecked(fileInfos, fileInfos.size(), Math.max(0L, outputBytes));
            bizModel.putDataSet(bizOptNode.getId(), fileInfos);
        }
        return BizOptUtil.createResponseSuccessData(fileInfos.size());
    }

    private static long fileSize(JSONObject fileInfo) {
        return fileInfo == null || !fileInfo.containsKey(ConstantValue.FILE_SIZE)
            ? -1L : fileInfo.getLongValue(ConstantValue.FILE_SIZE);
    }

    private static long totalFileSize(List<JSONObject> fileInfos) {
        long size = 0L;
        for (JSONObject fileInfo : fileInfos) {
            long fileSize = fileSize(fileInfo);
            if (fileSize < 0) {
                return -1L;
            }
            size += fileSize;
        }
        return size;
    }
}
