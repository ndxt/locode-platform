package net.locode.platform.file.po;
import com.centit.support.file.FileType;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "F_file_info")
@Schema(title = "文件信息")
public class FileInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "file_id")
    @Schema(title = "文件ID")
    private String fileId;

    @Column(name = "file_md5")
    @Schema(title = "文件MD5编码", description = "文件MD5编码")
    private String fileMd5;

    @Column(name = "file_name")
    @Schema(title = "原始文件名称", description = "原始文件名称")
    private String fileName;

    @Column(name = "folder_id")
    @Schema(title = "文件夹id", description = "文件夹id")
    private String folderId;

    @Column(name = "file_type")
    @Schema(title = "文件后缀名", description = "文件后缀名")
    private String fileType;

    @Column(name = "file_Desc")
    @Schema(title = "文件内容描述")
    private String fileDesc;

    @Column(name = "file_state")
    @Schema(title = "C : 正在上传  N : 正常 Z:空文件 F:文件上传失败", description = "C : 正在上传  N : 正常 Z:空文件 F:文件上传失败")
    private String fileState;

    @Column(name = "download_times")
    @Schema(title = "下载次数")
    private Long downloadTimes;

    @Column(name = "opt_id")
    @Schema(title = "模块，或者表", description = "模块，或者表")
    private String optId;

    @Column(name = "opt_method")
    @Schema(title = "方法，或者字段", description = "方法，或者字段")
    private String optMethod;

    @Column(name = "opt_tag")
    @Schema(title = "一般用于关联到业务主体", description = "一般用于关联到业务主体")
    private String optTag;

    @Column(name = "creator")
    @Schema(title = "创建人")
    private String creator;

    @Column(name = "create_time")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "index_state")
    @Schema(title = "N ：不需要索引 S：等待索引 I：已索引 F:索引失败", description = "N ：不需要索引 S：等待索引 I：已索引 F:索引失败")
    private String indexState;

    @Column(name = "encrypt_type")
    @Schema(title = "N : 没有加密   Z：zipFile    D:DES加密", description = "N : 没有加密   Z：zipFile    D:DES加密")
    private String encryptType;

    @Column(name = "file_owner")
    @Schema(title = "文件属主")
    private String fileOwner;

    @Column(name = "file_unit")
    @Schema(title = "文件所属机构")
    private String fileUnit;

    @Column(name = "attached_store_path")
    @Schema(title = "附属文件存储路径")
    private String attachedStorePath;

    @Column(name = "attached_file_md5")
    @Schema(title = "附属文件MD5")
    private String attachedFileMd5;

    @Column(name = "attached_type")
    @Schema(title = "附属文件类别：N :   没有  T：缩略图  P： pdf只读文件", description = "附属文件类别：N :   没有  T：缩略图  P： pdf只读文件")
    private String attachedType;

    @Column(name = "auth_code")
    @Schema(title = "验证码", description = "验证码")
    private String authCode;

    @Column(name = "parent_folder")
    @Schema(title = "所属文件夹id", description = "所属文件夹id")
    private String parentFolder;

    @Column(name = "library_id")
    @Schema(title = "库id", description = "库id")
    private String libraryId;

    @Column(name = "app_id")
    @Schema(title = "关联应用ID")
    private String appId;

    @Column(name = "file_catalog")
    @Schema(title = "A:应用B:组件C:运行", description = "A:应用B:组件C:运行")
    private String fileCatalog;


    public void setFileName(String fileName) {
        this.fileName = fileName;
        if (StringUtils.isNotBlank(fileName)) {
            String fileExtName = FileType.getFileExtName(fileName);
            if(StringUtils.isNotBlank(fileExtName)) {
                fileType = fileExtName;
            }
        }
    }

    public Long addDownloadTimes() {
        if (this.downloadTimes == null) {
            downloadTimes = 1L;
        } else {
            downloadTimes += 1;
        }
        return downloadTimes;
    }


    public void copyNotNullProperty(FileInfo other) {
        if (StringUtils.isNotBlank(other.getFileMd5())) {
            this.fileMd5 = other.getFileMd5();
        }

        if (StringUtils.isNotBlank(other.getFileId())) {
            this.fileId = other.getFileId();
        }

        if (StringUtils.isNotBlank(other.getFileState())) {
            this.fileState = other.getFileState();
        }

        if (StringUtils.isNotBlank(other.getFileName())) {
            this.fileName = other.getFileName();
        }

        if (StringUtils.isNotBlank(other.getFileType())) {
            this.fileType = other.getFileType();
        }
        /**
         * C : 正在上传  N : 正常 Z:空文件 F:文件上传失败  D:已删除
         */
        if (StringUtils.isNotBlank(other.getFileState())) {
            this.fileState = other.getFileState();
        }
        if (StringUtils.isNotBlank(other.getFileDesc())) {
            this.fileDesc = other.getFileDesc();
        }
        //this.indexState = other.getIndexState();
        //this.downloadTimes = other.getDownloadTimes();
        if (StringUtils.isNotBlank(other.getAppId())) {
            this.appId = other.getAppId();
        }
        if (StringUtils.isNotBlank(other.getOptId())) {
            this.optId = other.getOptId();
        }
        if (StringUtils.isNotBlank(other.getOptMethod())) {
            this.optMethod = other.getOptMethod();
        }
        if (StringUtils.isNotBlank(other.getOptTag())) {
            this.optTag = other.getOptTag();
        }
        if (other.getCreator() != null) {
            this.creator = other.getCreator();
        }
        if (other.getCreateTime() != null) {
            this.createTime = other.getCreateTime();
        }

        if (StringUtils.isNotBlank(other.getFileOwner())) {
            this.fileOwner = other.getFileOwner();
        }

        if (StringUtils.isNotBlank(other.getFileUnit())) {
            this.fileUnit = other.getFileUnit();
        }
        if (StringUtils.isNotBlank(other.getParentFolder())) {
            this.parentFolder = other.getParentFolder();
        }
        if (StringUtils.isNotBlank(other.getLibraryId())) {
            this.libraryId = other.getLibraryId();
        }
        if (StringUtils.isNotBlank(other.getFileMd5())) {
            this.fileMd5 = other.getFileMd5();
        }
    }

}
