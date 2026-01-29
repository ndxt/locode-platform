package net.locode.platform.dde.po;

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
@Table(name = "F_ROLE_POWER")
@Schema(title = "角色操作权限")
public class RolePower implements Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "ROLE_CODE")
    @Schema(title = "角色代码")
    private String roleCode;

    @Id
    @Column(name = "OPT_API_ID")
    @Schema(title = "操作代码")
    private String optApiId;

    @Column(name = "last_updator")
    @Schema(title = "修改人", description = "修改人")
    private String lastUpdator;

    @Column(name = "OPT_SCOPE_CODES")
    @Schema(title = "数据权限[集合]", description = "用逗号隔开的数据范围结合（空 | all 表示全部）")
    private String optScopeCodes;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "更新时间")
    private Date lastUpdateTime;
}
