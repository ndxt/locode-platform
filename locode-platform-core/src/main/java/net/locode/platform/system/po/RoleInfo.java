package net.locode.platform.system.po;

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
@Table(name = "F_ROLE_INFO")
@Schema(title = "角色信息")
public class RoleInfo implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "ROLE_CODE")
    @Schema(title = "角色代码")
    @ValueGenerator(strategy = GeneratorType.RANDOM_ID, value = "7:R")
    private String roleCode;

    @Column(name = "ROLE_NAME")
    @Schema(title = "角色名称")
    private String roleName;

    @Column(name = "ROLE_TYPE")
    @Schema(title = "角色类别", description = "角色的类别 F:系统内置的 G:全局的  " +
            " D: 租户（机构）角色  S:业务系统角色  A:虚拟的，代表全部，用于查询")
    private String roleType;

    @Column(name = "TOP_UNIT")
    @Schema(title = "所属租户")
    private String topUnit;

    @Column(name = "APPLICATION_ID")
    @Schema(title = "业务系统ID")
    private String applicationId;

    @Column(name = "ROLE_DESC")
    @Schema(title = "角色说明")
    private String roleDesc;

    @Column(name = "creator")
    @Schema(title = "创建人")
    private String creator;

    @Column(name = "create_time")
    @Schema(title = "创建时间")
    private Date createTime;

    @Column(name = "last_updator")
    @Schema(title = "最后更新人")
    private String lastUpdator;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;
}
