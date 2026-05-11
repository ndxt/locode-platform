package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.InputStream;

@Service("saveFileOperation")
public class SaveFileOperation implements BizOperation {

    //private static final Logger logger = LoggerFactory.getLogger(SaveFileOperation.class);

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    /**
     * type: fileSave
     * 将文件保存到文件服务其中
     * fileInfo : {
     *    fileName: "文件名",
     *    fileId: "文件ID",
     *    fileMd5: "文件MD5",
     *    fileDesc: "文件描述",
     *    fileUnit: "文件所属机构",
     *    fileOwner: "文件属主",
     *    fileType: "文件后缀名",
     *    fileSize: "文件大小",
     *    fileContent: "文件内容"
     * }
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        FileDataSet fileData = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager, dataOptContext.getOptApiInfo().getApplicationId(), "fileInfo");
        if (fileData == null) {
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found", null, dataOptContext.getLocale()));
        }
        FileInfo fileInfo = new FileInfo();
        fileInfo.setFileName(fileData.getFileName());
        IOptApiInfo apiInfo = dataOptContext.getOptApiInfo();
        fileInfo.setLibraryId(apiInfo.getApplicationId());
        fileInfo.setTopUnit(apiInfo.getTopUnit());
        // 设置文件所属应用，模块，操作标识 applicationId, libraryId 在这种情况下重复
        fileInfo.setApplicationId(apiInfo.getApplicationId());
        fileInfo.setModuleId(apiInfo.getModuleId());
        fileInfo.setFileSize(fileData.getFileSize());
        String fileOwner = StringUtils.isBlank(fileData.getFieldString("fileOwner")) ?
                dataOptContext.getCurrentUserCode() : fileData.getFieldString("fileOwner");
        fileInfo.setFileOwner(fileOwner);
        fileInfo.setFileId(fileData.getFieldString("fileId"));
        fileInfo.setOptTag(fileData.getFieldString("optTag"));
        fileInfo.setFileMd5(fileData.getFieldString("fileMd5"));
        fileInfo.setFileType(fileData.getFieldString("fileType"));
        fileInfo.setFileDesc(fileData.getFieldString("fileDesc"));
        fileInfo.setFileUnit(fileData.getFieldString("fileUnit"));
        fileInfo.setFolderPath(fileData.getFieldString("folderPath"));
        fileInfo.setFileCatalog("C");
        fileInfo.setFileState("N");
        fileInfo.setCreator(dataOptContext.getCurrentUserCode());
        String fileId;
        try (InputStream inputStream = fileData.getFileInputStream()) {
            fileId = fileManager.saveFile(fileInfo, inputStream);
        }
        fileInfo.setFileId(fileId);
        bizModel.putDataSet(bizOptNode.getId(), fileInfo);
        return BizOptUtil.createResponseSuccessData(1);
    }
}
