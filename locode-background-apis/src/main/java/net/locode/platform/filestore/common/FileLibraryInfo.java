package net.locode.platform.filestore.common;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.*;
import lombok.Data;
import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "F_file_library_info")
@Schema(title = "文件库信息", description="一个应用对应两个 文件库 1，开发资源， 2，应用附件")
public class FileLibraryInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "library_id")
    @Schema(title = "库id", description = "库id")
    private String libraryId;

    @Column(name = "library_name")
    @Schema(title = "库名称", description = "库名称")
    private String libraryName;

    @Column(name = "library_type")
    @Schema(title = "类别(个人、组织、项目)", description = "类别(个人、组织、项目)")
    private String libraryType;

    @Column(name = "create_user")
    @Schema(title = "创建人", description = "创建人")
    private String createUser;

    @Column(name = "create_time")
    @Schema(title = "创建时间", description = "创建时间")
    private Date createTime;

    @Column(name = "own_unit")
    @Schema(title = "所属机构", description = "所属机构")
    private String ownUnit;

    @Column(name = "own_user")
    @Schema(title = "所属人员", description = "所属人员")
    private String ownUser;

    @Column(name = "is_create_folder")
    @Schema(title = "是否可以创建子目录", description = "是否可以创建子目录")
    private String isCreateFolder;

    @Column(name = "is_upload")
    @Schema(title = "是否可以上传文件", description = "是否可以上传文件")
    private String isUpload;

    @Column(name = "auth_code")
    @Schema(title = "验证码", description = "验证码")
    private String authCode;

    @Column(name = "update_user")
    @Schema(title = "修改人", description = "修改人")
    private String updateUser;

    @Column(name = "update_time")
    @Schema(title = "修改时间", description = "修改时间")
    private Date updateTime;

    public void copyNotNull(FileLibraryInfo fileLibrary) {
        if (fileLibrary.getLibraryId() != null) {
            libraryId = fileLibrary.getLibraryId();
        }
        if (fileLibrary.getLibraryName() != null) {
            libraryName = fileLibrary.getLibraryName();
        }
        if (fileLibrary.getLibraryType() != null) {
            libraryType = fileLibrary.getLibraryType();
        }
        if (fileLibrary.getCreateUser() != null) {
            createUser = fileLibrary.getCreateUser();
        }
    }

}
