package net.locode.platform.framework.certification;

import com.centit.support.common.LeftRightPair;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.util.List;
import java.util.Map;
import java.util.Set;

@Data
@Schema(title = "用户所在租户的权限")
public class UserPowerInfo {
    @Schema(title = "用户所在租户的应用角色")
    private final List<String> userRoles;
    @Schema(title = "用户所在租户的显示关联的应用")
    private final Set<String> applications;
    @Schema(title = "用户所在租户工作组，和租户代码相同的组为租户管理员，其他的为项目组")
    private final Map<String, GroupRole> userGroupRoles;

    public UserPowerInfo(List<String> userRoles, Set<String> applications,
                         Map<String, GroupRole> userGroupRoles) {
        this.userRoles = userRoles;
        this.applications = applications;
        this.userGroupRoles = userGroupRoles;
    }


}
