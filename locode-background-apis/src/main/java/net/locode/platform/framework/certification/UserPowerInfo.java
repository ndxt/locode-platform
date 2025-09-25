package net.locode.platform.framework.certification;

import com.centit.support.common.LeftRightPair;

import java.util.List;
import java.util.Map;

public record UserPowerInfo(List<String> userRoles,
                           Map<String, LeftRightPair<String, String>> userGroupRoles) {
}
