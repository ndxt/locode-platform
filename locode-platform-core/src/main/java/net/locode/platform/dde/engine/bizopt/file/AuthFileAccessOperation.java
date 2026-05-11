package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.file.service.FileInfoOpt;
import net.locode.platform.framework.common.ResponseData;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.util.List;

@Service("authFileAccessOperation")
public class AuthFileAccessOperation implements BizOperation {

    //private static final Logger logger = LoggerFactory.getLogger(AuthFileAccessOperation.class);
    @Autowired
    private FileInfoOpt fileInfoOpt;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: fileAuth
     * 授予文件访问权限，可以一次授予多个用户，也可以一次授予多个文件
     * userCode: [userCode1, userCode2, ...], // // 可以是单个用户:单个字符串，也可以是多个用户：字符串数组
     * fileId: [fileId1, fileId2, ...], // 可以是单个文件:单个字符串，也可以是多个文件：字符串数组
     * autoDesc : "授权描述"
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
        List<String> users = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "userCode");
        List<String> files = OptNodeParamUtil.getStringListParam(bizOptNode, varTrans, "fileId");
        if(users==null || files==null || users.isEmpty() || files.isEmpty()){
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"userCode or file"}, dataOptContext.getLocale()));
        }
        String author = dataOptContext.getCurrentUserCode();
        String autoDesc = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "autoDesc", "业务端授权");
        for(String user : users){
            for(String fileId : files){
                fileInfoOpt.authFileAccess(fileId, user, author, autoDesc);
            }
        }
        return BizOptUtil.createResponseSuccessData(users.size() * files.size());
    }
}
