package net.locode.platform.framework.certification;

import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dto.ApiClientPrincipal;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;

import java.util.List;

/**
 * API Client 对 DDE 业务 API 的租户、应用和角色边界判定。
 */
public abstract class ApiClientAuthorization {

    public static boolean isAllowed(ApiClientPrincipal principal, String topUnit, String applicationId,
                                    List<String> needRoles) {
        if (principal == null
                || !Strings.CS.equals(principal.getTopUnit(), topUnit)
                || ( StringUtils.isNotBlank(principal.getApplicationId()) && !Strings.CS.equals(principal.getApplicationId(), applicationId) )
                || needRoles == null
                || needRoles.isEmpty()) {
            return false;
        }
        return needRoles.contains(ConstValueRepo.ROLE_CODE_ANONYMOUS)
                || needRoles.contains(ConstValueRepo.ROLE_CODE_LOGGED_IN)
                || needRoles.contains(principal.getRoleCode());
    }

    private ApiClientAuthorization() {
        throw new IllegalStateException("工具类不能实例化");
    }
}
