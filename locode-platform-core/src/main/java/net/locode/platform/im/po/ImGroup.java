package net.locode.platform.im.po;

import com.centit.support.database.orm.GeneratorTime;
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

    @Column(name = "TOP_UNIT", nullable = false, length = 32)
    @Schema(title = "所属租户")
    private String topUnit;

    @Column(name = "GROUP_TYPE", nullable = false, length = 1)
    @Schema(title = "群类别", description = "W workGroup 工作组群不能删除，不能退出（用户成员在WorkGroup中维护），U 组织架构群 ,G Group 普通群")
    private String groupType;

    @Column(name = "GROUP_NAME", nullable = false, length = 100)
    @Schema(title = "群名称")
    private String groupName;

    @Column(name = "CREATOR", nullable = false, length = 32)
    @Schema(title = "创建人")
    private String creator;

    @Column(name = "CREATE_TIME", nullable = false)
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "GROUP_NOTICE", length = 1000)
    @Schema(title = "群公告", description = "群公告/群描述")
    private String groupNotice;

    @Column(name = "is_deleted")
    @Schema(title = "是否已删除")
    private Boolean isDeleted;

    @Column(name = "LAST_UPDATOR", length = 32)
    @Schema(title = "最后修改人")
    private String lastUpdator;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "最后修改时间")
    private Date lastUpdateTime;
}
