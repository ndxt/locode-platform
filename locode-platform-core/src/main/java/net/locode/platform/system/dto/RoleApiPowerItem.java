package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serializable;

@Data
@Schema(title = "角色功能权限项")
public class RoleApiPowerItem implements Serializable {

    private static final long serialVersionUID = 1L;

    @Schema(title = "权限类型", description = "A：接口；M：模块菜单")
    private String powerType;

    @Schema(title = "权限目标 ID", description = "A 存接口 ID，M 存模块 ID")
    private String optApiId;

    @Schema(title = "数据范围代码",
        description = "空 = 未启用数据范围（放开）；all = 显式全量（放开）；"
            + "逗号分隔的 OPT_SCOPE_CODE 列表 = 启用对应的数据范围（多角色/多范围取并集），每个 code 必须已在 F_OPT_DATA_SCOPE 定义")
    private String optScopeCodes;
}
