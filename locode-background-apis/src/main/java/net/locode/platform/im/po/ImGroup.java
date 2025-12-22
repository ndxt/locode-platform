package net.locode.platform.im.po;

import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;

@Data
@Entity
@Table(name = "f_im_group")
@Schema(title = "群聊组")
public class ImGroup implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    @Column(name = "GROUP_ID", length = 32)
    @Schema(title = "群ID")
    private String groupId;

    @Size(max = 32)
    @Column(name = "TOP_UNIT", nullable = false, length = 32)
    @Schema(title = "所属租户")
    private String topUnit;

    @NotBlank
    @Size(max = 1)
    @Column(name = "GROUP_TYPE", nullable = false, length = 1)
    @Schema(title = "群类别", description = "W workGroup 工作组群不能删除，不能退出（用户成员在WorkGroup中维护），G Group 普通群")
    private String groupType;

    @NotBlank
    @Size(max = 100)
    @Column(name = "GROUP_NAME", nullable = false, length = 100)
    @Schema(title = "群名称")
    private String groupName;

    @NotBlank
    @Size(max = 32)
    @Column(name = "CREATOR", nullable = false, length = 32)
    @Schema(title = "创建人")
    private String creator;

    @NotNull
    @Column(name = "CREATE_TIME", nullable = false)
    @Schema(title = "创建时间")
    private Date createTime;

    @Size(max = 1000)
    @Column(name = "GROUP_NOTICE", length = 1000)
    @Schema(title = "群公告", description = "群公告/群描述")
    private String groupNotice;

    @Size(max = 32)
    @Column(name = "LAST_UPDATOR", length = 32)
    @Schema(title = "最后修改人")
    private String lastUpdator;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "最后修改时间")
    private Date lastUpdateTime;
}
