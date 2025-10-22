package net.locode.platform.file.po;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_file_folder_info")
@Schema(title = "文件目录信息", description="文件目录信息")
public class FileFolderInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Column(name = "library_id")
    @Schema(title = "库id", description = "库id")
    private String libraryId;

    @Id
    @Column(name = "folder_id")
    @Schema(title = "文件夹id", description = "文件夹id")
    private String folderId;

    @Column(name = "parent_folder")
    @Schema(title = "上级文件夹", description = "上级文件夹")
    private String parentFolder;

    @Column(name = "folder_path")
    @Schema(title = "文件夹路径", description = "文件夹路径")
    private String folderPath;

    @Column(name = "is_create_folder")
    @Schema(title = "是否可以创建子目录", description = "是否可以创建子目录")
    private String isCreateFolder;

    @Column(name = "is_upload")
    @Schema(title = "是否可以上传文件", description = "是否可以上传文件")
    private String isUpload;

    @Column(name = "auth_code")
    @Schema(title = "验证码", description = "验证码")
    private String authCode;

    @Column(name = "folder_name")
    @Schema(title = "文件夹名称", description = "文件夹名称")
    private String folderName;

    @Column(name = "creator")
    @Schema(title = "创建人", description = "创建人")
    private String creator;

    @Column(name = "create_time")
    @Schema(title = "创建时间", description = "创建时间")
    private Date createTime;

    @Column(name = "last_updator")
    @Schema(title = "修改人", description = "修改人")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "修改时间", description = "修改时间")
    private Date lastUpdateTime;

    @Column(name = "folder_status")
    @Schema(title = "文件夹状态", description = "是否隐藏")
    private String folderStatus;
}