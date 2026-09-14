package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serializable;
import java.util.List;

@Data
@Schema(title = "角色功能与接口权限同步请求")
public class RoleApiPowerSyncRequest implements Serializable {

    private static final long serialVersionUID = 1L;

    @Schema(title = "前端当前可管理的接口 ID",
        description = "只替换此集合内的权限，菜单权限和集合外权限保持不变")
    private List<String> managedApiIds;

    @Schema(title = "本次管理的模块 ID", description = "只替换此集合内的 M 权限；未加载或过滤的模块不受影响")
    private List<String> managedModuleIds;

    @Schema(title = "同步后的接口权限")
    private List<RoleApiPowerItem> powers;

    @Schema(title = "读取状态时返回的指纹",
        description = "后台在角色锁内校验；不一致表示权限已被其他会话修改")
    private String expectedFingerprint;
}
