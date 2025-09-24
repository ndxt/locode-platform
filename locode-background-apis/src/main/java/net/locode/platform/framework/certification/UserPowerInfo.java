package net.locode.platform.framework.certification;

import java.util.List;
import java.util.Map;

public record UserPowerInfo(List<String> userRoles,
                           Map<String, String> userGroupRoles) {
}
