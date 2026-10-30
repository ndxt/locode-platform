package net.locode.platform.dde.po;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

import java.util.Date;

@Data
@Entity
@Table(name = "F_ROLE_POWER")
@Schema(title = "角色操作权限")
public class RolePower {

    public static final String POWER_TYPE_API = "A";
    public static final String POWER_TYPE_MODULE = "M";

    /** An empty scope has the same native meaning as no scope, including module grants. */
    public static String normalizeScope(String scope) {
        return scope == null || scope.isBlank() ? null : scope;
    }

    @Id
    @Column(name = "ROLE_CODE")
    @Schema(title = "角色代码")
    private String roleCode;

    @Id
    @Column(name = "OPT_API_ID")
    @Schema(title = "权限目标ID", description = "POWER_TYPE=A 时为接口ID，M 时为模块ID")
    private String optApiId;

    @Column(name = "POWER_TYPE")
    @Schema(title = "权限类型", description = "A：接口，M：模块菜单")
    private String powerType;

    @Column(name = "last_updator")
    @Schema(title = "修改人", description = "修改人")
    private String lastUpdator;

    @Column(name = "OPT_SCOPE_CODES")
    @Schema(title = "数据权限集合", description = "仅 A 有效；逗号分隔数据范围代码，空表示未启用，all 表示显式全量；M 必须为空")
    private String optScopeCodes;

    @Column(name = "LAST_UPDATE_TIME")
    @Schema(title = "更新时间")
    private Date lastUpdateTime;
}
