package net.locode.platform.file.po;

import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "F_file_library_info")
@Schema(title = "文件库信息", description="一个应用对应一个 文件库  1，开发资源， 2，应用附件")
public class FileLibraryInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "library_id")
    @Schema(title = "库id", description = "库id")
    @ValueGenerator(strategy = GeneratorType.RANDOM_ID, value = "7:L")
    private String libraryId;

    @Column(name = "library_name")
    @Schema(title = "库名称", description = "库名称")
    private String libraryName;

    @Column(name = "library_type")
    @Schema(title = "类别(个人、组织、项目)", description = "类别(个人 P、组织 U 、项目 I)")
    private String libraryType;

    @Column(name = "top_unit")
    @Schema(title = "所属租户", description = "是否可以上传文件")
    private String topUnit;

    @Column(name = "creator")
    @Schema(title = "创建人", description = "创建人")
    private String creator;

    @Column(name = "create_time")
    @Schema(title = "创建时间", description = "创建时间")
    private Date createTime;

    @Column(name = "own_unit")
    @Schema(title = "所属机构", description = "所属机构")
    private String ownUnit;

    @Column(name = "own_user")
    @Schema(title = "所属人员", description = "所属人员")
    private String ownUser;

    @Column(name = "is_deleted")
    @Schema(title = "是否已删除")
    private Boolean isDeleted;

    @Column(name = "last_updator")
    @Schema(title = "修改人", description = "修改人")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "修改时间", description = "修改时间")
    private Date lastUpdateTime;
}
