package net.locode.platform.dde.engine.bizopt.file;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.IOptApiInfo;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.file.po.FileFolderInfo;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.po.FileLibraryInfo;
import net.locode.platform.file.service.FileFolderManager;
import net.locode.platform.file.service.FileLibraryManager;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.file.utils.FileLibraryPaths;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.io.InputStream;

@Service("saveFileOperation")
public class SaveFileOperation implements BizOperation {

    private static final String DEFAULT_FOLDER_PATH = "attachments";

    @Autowired
    private FileManager fileManager;

    @Autowired
    private FileLibraryManager fileLibraryManager;

    @Autowired
    private FileFolderManager fileFolderManager;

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
     *    fileContent: "文件内容",
     *    folderPath: "项目文件库内目录，默认 attachments"
     * }
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        IOptApiInfo apiInfo = dataOptContext.getOptApiInfo();
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);
        FileDataSet fileData = OptNodeParamUtil.getFileParam(
                bizOptNode, varTrans, fileManager, apiInfo.getApplicationId(), "fileInfo");
        if (fileData == null) {
            return BizOptUtil.createResponseData(0, 1,
                    ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found", null, dataOptContext.getLocale()));
        }
        FileInfo fileInfo = new FileInfo();
        fileInfo.setFileName(fileData.getFileName());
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
        fileInfo.setFileCatalog("C");
        fileInfo.setFileState("N");
        fileInfo.setLastUpdator(dataOptContext.getCurrentUserCode());
        try (InputStream inputStream = fileData.getFileInputStream()) {
            bindTargetFolder(fileInfo, fileData.getFolderPath());
            fileInfo.setFileId(fileManager.saveFile(fileInfo, inputStream));
        }
        bizModel.putDataSet(bizOptNode.getId(), fileInfo);
        return BizOptUtil.createResponseSuccessData(1);
    }

    private void bindTargetFolder(FileInfo fileInfo, String requestedPath) {
        String folderPath = FileLibraryPaths.normalizeFolderPath(
                StringUtils.defaultIfBlank(requestedPath, DEFAULT_FOLDER_PATH));
        FileLibraryInfo library = fileLibraryManager.getFileLibraryInfoById(fileInfo.getLibraryId());
        if (library == null || Boolean.TRUE.equals(library.getIsDeleted())) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.file_library_not_found"));
        }
        if (!Strings.CS.equals(library.getLibraryId(), fileInfo.getLibraryId())
                || !Strings.CS.equals(library.getTopUnit(), fileInfo.getTopUnit())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.file_upload_denied"));
        }
        FileFolderInfo folder = fileFolderManager.getFileFolderByPath(library, folderPath);
        if (folder == null) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                    I18nSupport.getMessage("error.604.file_folder_not_found"));
        }
        if (!Strings.CS.equals(library.getLibraryId(), folder.getLibraryId())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.file_upload_denied"));
        }
        if (StringUtils.isNotBlank(fileInfo.getFileId())) {
            FileInfo existing = fileManager.getFileInfoById(fileInfo.getFileId());
            if (existing == null || !Strings.CS.equals(library.getLibraryId(), existing.getLibraryId())
                    || !Strings.CS.equals(library.getTopUnit(), existing.getTopUnit())) {
                throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                        I18nSupport.getMessage("error.403.file_modify_denied"));
            }
        }
        fileInfo.setFolderPath(fileFolderManager.getFileFolderPath(folder));
        fileInfo.setFolderId(folder.getFolderId());
    }
}
