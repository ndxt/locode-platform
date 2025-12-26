package net.locode.platform.framework.certification;

import com.centit.support.common.LeftRightPair;

import java.util.List;
import java.util.Map;
import java.util.Set;

public record UserPowerInfo(List<String> userRoles, Set<String> applications,
                           Map<String, LeftRightPair<String, String>> userGroupRoles) {
}
