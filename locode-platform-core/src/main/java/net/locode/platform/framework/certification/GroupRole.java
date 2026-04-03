package net.locode.platform.framework.certification;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

@Data
public class GroupRole {
    @Schema(title = "角色")
    private String roleCode;
    @Schema(title = "参数")
    private String params;

    static public GroupRole of (String roleCode, String params){
        GroupRole groupRole = new GroupRole();
        groupRole.setRoleCode(roleCode);
        groupRole.setParams(params);
        return groupRole;
    }
}
