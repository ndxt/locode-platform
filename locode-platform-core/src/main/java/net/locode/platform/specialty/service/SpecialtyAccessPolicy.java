package net.locode.platform.specialty.service;

import jakarta.servlet.http.HttpServletRequest;
import net.locode.platform.framework.certification.ApiClientAuthenticationContext;
import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.session.SessionDataUtils;
import net.locode.platform.specialty.dto.SpecialtyActor;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.McpAccessTokenManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;

/** System tenant resource administrators maintain both templates and domain knowledge. */
@Component
@ConfigurationProperties("locode.specialty.access")
public class SpecialtyAccessPolicy {
    private static final List<String> MAINTENANCE_ROLES = List.of("editor", "publisher");
    private Map<String, List<String>> tokens = Map.of();

    public void setTokens(Map<String, List<String>> tokens) {
        this.tokens = Map.copyOf(tokens);
    }

    public SpecialtyActor resolve(HttpServletRequest request) {
        UserInfo user = SessionDataUtils.getSessionUser(request);
        if (user == null || StringUtils.isBlank(user.getUserCode())
                || ApiClientAuthenticationContext.getPrincipal(request) != null) {
            return new SpecialtyActor(null, List.of(), "anonymous");
        }
        String userCode = user.getUserCode();
        boolean canManage = SecurityMetadata.isResourceAdmin(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT, userCode);
        McpAccessTokenPrincipal pat = McpAccessTokenAuthenticationContext.getPrincipal(request);
        if (pat == null) {
            return new SpecialtyActor(userCode, canManage ? MAINTENANCE_ROLES : List.of(), "web");
        }
        if (!canManage) {
            return new SpecialtyActor(userCode, List.of(), "mcp");
        }
        if (McpAccessTokenManager.SPECIALTY_SCOPE.equals(pat.getScopes())) {
            return new SpecialtyActor(userCode, MAINTENANCE_ROLES, "mcp");
        }
        List<String> delegated = pat.getTokenId() == null
                ? List.of() : tokens.getOrDefault(pat.getTokenId(), List.of());
        return new SpecialtyActor(userCode, MAINTENANCE_ROLES.stream().filter(delegated::contains).toList(), "mcp");
    }
}
