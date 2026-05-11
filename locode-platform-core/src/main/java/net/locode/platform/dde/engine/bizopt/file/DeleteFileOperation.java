package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.ResponseData;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.List;

@Service("deleteFileOperation")
public class DeleteFileOperation implements BizOperation {

    //private static final Logger logger = LoggerFactory.getLogger(DeleteFileOperation.class);

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: fileDelete
     * 删除文件，删除不可恢复，物理删除
     * fileId: [fileId1, fileId2, ...], // 可以是单个文件:单个字符串，也可以是多个文件：字符串数组
     *
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果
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
        String libraryId = dataOptContext.getOptApiInfo().getApplicationId();
        for(String fileId : files){
            fileManager.deleteFile(libraryId, fileId);
        }
        return BizOptUtil.createResponseSuccessData(files.size());
    }
}
