package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serializable;
import java.util.List;

@Data
@Schema(title = "角色接口数据权限状态")
public class RoleApiPowerSyncResult implements Serializable {

    private static final long serialVersionUID = 1L;

    @Schema(title = "角色代码")
    private String roleCode;

    @Schema(title = "应用 ID")
    private String applicationId;

    @Schema(title = "应用下完整的角色接口权限")
    private List<RoleApiPowerItem> powers;

    @Schema(title = "当前状态指纹")
    private String fingerprint;
}
