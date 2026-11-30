package net.locode.platform.framework.filter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import net.locode.platform.framework.certification.McpAccessTokenAuthenticationContext;
import net.locode.platform.framework.common.WebOptUtils;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.service.McpAccessTokenManager;
import net.locode.platform.system.service.impl.McpAccessTokenManagerImpl;
import org.apache.commons.lang3.StringUtils;
import org.jetbrains.annotations.NotNull;
import org.springframework.dao.DataAccessException;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Locode MCP PAT 旁路认证。非 loc_pat_ 凭证完全透传到原有认证链路。
 */
public class McpAccessTokenAuthenticationFilter extends OncePerRequestFilter {

    private static final String BEARER_PREFIX = "Bearer ";
    private static final String SESSION_HEADER = "x-auth-token";
    private static final Set<String> COMMON_METHODS =
            Set.of("GET", "POST", "PUT", "PATCH", "DELETE");
    // The domain service applies current tenant roles and the PAT's scope or explicit delegation.
    private static final Set<String> SPECIALTY_PAT_PATHS = Set.of(
            "/specialty/search", "/specialty/read", "/specialty/facets",
            "/specialty/candidate_list", "/specialty/candidate_read", "/specialty/source_register",
            "/specialty/candidate_create", "/specialty/candidate_update", "/specialty/candidate_delete",
            "/specialty/merge_preview", "/specialty/operation_read", "/specialty/release_publish",
            "/specialty/release_publish_batch", "/specialty/entry_source_region_publish");
    private static final Pattern ONTOLOGY_READ_PATH = Pattern.compile(
            "/app/ontology/(?:candidates/[^/]+/[^/]+(?:/[^/]+)?"
                    + "|draft/generation-context/[^/]+/[^/]+|context/summary/[^/]+"
                    + "|context/(?:scope|full|neighborhood)/[^/]+/[^/]+)");
    private static final Pattern TABLE_DESIGN_VALIDATION_PATH = Pattern.compile(
            "/app/document/validate-table-design/[A-Za-z0-9_-]+");
    private static final Pattern WORKSPACE_OPERATION_PATH = Pattern.compile(
            "/app/workspace/[A-Za-z0-9_-]+/operations/[A-Za-z0-9_-]+");
    private static final Pattern WORKSPACE_RESOLUTION_PATH = Pattern.compile(
            "/app/workspace/[A-Za-z0-9_-]+/operations/[A-Za-z0-9_-]+/resolve-uncertain");
    private static final Pattern APPLICATION_ROLE_CATALOG_PATH = Pattern.compile(
            "/sys/power/application/[A-Za-z0-9_-]+/roles");
    private static final Pattern APPLICATION_PERMISSION_PATH = Pattern.compile(
            "/sys/power/rolePower/[A-Za-z0-9_-]+/application/[A-Za-z0-9_-]+");
    private static final Pattern APPLICATION_SCOPE_PATH = Pattern.compile(
            "/dde/optScope/application/[A-Za-z0-9_-]+");
    private static final Pattern APPLICATION_MENU_PATH = Pattern.compile(
            "/app/module/menu/[A-Za-z0-9_-]+");
    private static final Pattern PUBLISHED_API_CONTRACT_PATH = Pattern.compile(
            "/dde/info/published/[A-Za-z0-9_-]+");
    private static final Pattern FLOW_MODULE_READ = Pattern.compile(
            "/flow/module/(?:context|assignment-context)/[A-Za-z0-9_-]{1,32}");
    private static final Pattern FLOW_MODULE_WRITE = Pattern.compile(
            "/flow/module/(?:context|organization-dictionary)/[A-Za-z0-9_-]{1,32}");
    private static final String VERSION_APPLICATION = "[A-Za-z0-9_-]{1,32}/";
    private static final Pattern PROJECT_GIT_READ = Pattern.compile("/app/git/" + VERSION_APPLICATION
            + "(?:status|config|object-history|object-current|commits(?:/[0-9a-f]{40}(?:/files)?)?)");
    private static final Pattern PROJECT_GIT_WRITE = Pattern.compile("/app/git/" + VERSION_APPLICATION
            + "(?:snapshot-plans|snapshots|object-commits)");
    private static final Pattern PROJECT_VERSION_READ = Pattern.compile("/app/version/" + VERSION_APPLICATION
            + "(?:releases(?:/[A-Za-z0-9_-]{1,32})?|operations(?:/[A-Za-z0-9_-]{22})?)");
    private static final Pattern PROJECT_VERSION_WRITE = Pattern.compile("/app/version/" + VERSION_APPLICATION
            + "(?:release-plans|releases)");

    private final McpAccessTokenManager mcpAccessTokenManager;

    public McpAccessTokenAuthenticationFilter(McpAccessTokenManager mcpAccessTokenManager) {
        this.mcpAccessTokenManager = mcpAccessTokenManager;
    }

    @Override
    protected void doFilterInternal(@NotNull HttpServletRequest request,
                                    @NotNull HttpServletResponse response,
                                    @NotNull FilterChain filterChain)
            throws ServletException, IOException {
        String authorization = StringUtils.trimToNull(request.getHeader("Authorization"));
        String sessionHeader = StringUtils.trimToNull(request.getHeader(SESSION_HEADER));
        String cookieHeader = StringUtils.trimToNull(request.getHeader("Cookie"));
        String bearerToken = extractBearer(authorization);
        boolean bearerPat = isPat(bearerToken);
        boolean headerPat = isPat(sessionHeader);

        if (!bearerPat && !headerPat) {
            filterChain.doFilter(request, response);
            return;
        }
        if ((bearerPat && sessionHeader != null)
                || (headerPat && authorization != null)
                || cookieHeader != null) {
            writeError(response, HttpServletResponse.SC_BAD_REQUEST,
                    "invalid_request", "MCP访问令牌不能与其他认证凭证同时使用");
            return;
        }

        String path = requestPath(request);
        if (!isAllowed(path, request.getMethod())) {
            writeError(response, HttpServletResponse.SC_FORBIDDEN,
                    "insufficient_scope", "MCP访问令牌不允许访问该接口");
            return;
        }

        String rawToken = bearerPat ? bearerToken : sessionHeader;
        McpAccessTokenPrincipal principal;
        try {
            principal = mcpAccessTokenManager.authenticate(
                    rawToken, WebOptUtils.getRequestAddr(request));
        } catch (DataAccessException e) {
            writeError(response, HttpServletResponse.SC_SERVICE_UNAVAILABLE,
                    "temporarily_unavailable", "MCP访问令牌服务暂时不可用");
            return;
        }
        if (principal == null) {
            writeError(response, HttpServletResponse.SC_UNAUTHORIZED,
                    "invalid_token", "MCP访问令牌无效、已过期或已撤销");
            return;
        }
        if (McpAccessTokenManager.SPECIALTY_SCOPE.equals(principal.getScopes())
                && !isSpecialtyAllowed(path, request.getMethod())) {
            writeError(response, HttpServletResponse.SC_FORBIDDEN,
                    "insufficient_scope", "MCP访问令牌不允许访问该接口");
            return;
        }

        McpAccessTokenAuthenticationContext.setPrincipal(request, principal);
        filterChain.doFilter(request, response);
    }

    private String extractBearer(String authorization) {
        if (authorization == null
                || !authorization.regionMatches(true, 0, BEARER_PREFIX, 0, BEARER_PREFIX.length())) {
            return null;
        }
        return StringUtils.trimToNull(authorization.substring(BEARER_PREFIX.length()));
    }

    private boolean isPat(String token) {
        return token != null && token.startsWith(McpAccessTokenManagerImpl.TOKEN_PREFIX);
    }

    private String requestPath(HttpServletRequest request) {
        String path = request.getRequestURI();
        String contextPath = request.getContextPath();
        if (StringUtils.isNotEmpty(contextPath) && path.startsWith(contextPath)) {
            return path.substring(contextPath.length());
        }
        return path;
    }

    private boolean isAllowed(String path, String method) {
        if ("GET".equals(method)
                && ("/sys/auth/currentUser".equals(path) || "/sys/auth/userTenants".equals(path))) {
            return true;
        }
        if (startsWithPath(path, "/specialty")) {
            return isSpecialtyAllowed(path, method);
        }
        if (startsWithPath(path, "/app/info")) {
            return "GET".equals(method)
                    || ("POST".equals(method) && "/app/info/resources".equals(path));
        }
        // The version services still authorize the project, original operation and managed archive paths.
        if (path.startsWith("/app/git/")) {
            return ("GET".equals(method) && PROJECT_GIT_READ.matcher(path).matches())
                    || ("POST".equals(method) && PROJECT_GIT_WRITE.matcher(path).matches());
        }
        if (path.startsWith("/app/version/")) {
            return ("GET".equals(method) && PROJECT_VERSION_READ.matcher(path).matches())
                    || ("POST".equals(method) && PROJECT_VERSION_WRITE.matcher(path).matches());
        }
        if (path.startsWith("/flow/module/")) {
            return ("GET".equals(method) && FLOW_MODULE_READ.matcher(path).matches())
                    || ("POST".equals(method) && FLOW_MODULE_WRITE.matcher(path).matches());
        }
        // Development permission tools use only application-bound catalogs and atomic grants.
        // Tenant, role administration and personnel endpoints remain outside PAT scope.
        if (APPLICATION_ROLE_CATALOG_PATH.matcher(path).matches()
                || APPLICATION_SCOPE_PATH.matcher(path).matches()) {
            return "GET".equals(method);
        }
        if (APPLICATION_PERMISSION_PATH.matcher(path).matches()) {
            return "GET".equals(method) || "PUT".equals(method);
        }
        // The menu subtree exposes only the complete snapshot and atomic application batch.
        // A single /app/module/menu still names an ordinary module whose ID is "menu".
        if (path.startsWith("/app/module/menu/")) {
            return APPLICATION_MENU_PATH.matcher(path).matches()
                    && ("GET".equals(method) || "PUT".equals(method));
        }
        // Published development contracts expose one native API read, never a broad metadata subtree.
        if (path.startsWith("/dde/info/published")) {
            return "GET".equals(method) && PUBLISHED_API_CONTRACT_PATH.matcher(path).matches();
        }
        // Document checks run in shared TypeScript. Only published/reviewed context is read here.
        if (startsWithPath(path, "/app/ontology")) {
            return "GET".equals(method) && ONTOLOGY_READ_PATH.matcher(path).matches();
        }
        // This exact development diagnostic remains subject to application and source authorization.
        if (TABLE_DESIGN_VALIDATION_PATH.matcher(path).matches()) return "POST".equals(method);
        // context_get reads document summaries; the controller still checks application access.
        String documentListPrefix = "/app/document/list/";
        if (path.startsWith(documentListPrefix)) {
            String applicationId = path.substring(documentListPrefix.length());
            return "GET".equals(method) && !applicationId.isEmpty()
                    && applicationId.indexOf('/') < 0;
        }
        if (isAllowedWorkspacePath(path, method)) {
            return true;
        }
        if (!COMMON_METHODS.contains(method)) {
            return false;
        }
        return startsWithPath(path, "/app/module")
                || startsWithPath(path, "/page/info")
                || startsWithPath(path, "/dde/info")
                || startsWithPath(path, "/dde/run")
                // Draft execution still requires the controller's development permission checks.
                || startsWithPath(path, "/dde/runDraft")
                || startsWithPath(path, "/flow/define")
                || startsWithPath(path, "/flow/manager")
                || startsWithPath(path, "/flow/view")
                || startsWithPath(path, "/res");
    }

    private boolean isSpecialtyAllowed(String path, String method) {
        return "GET".equals(method) && "/specialty/capabilities".equals(path)
                || "POST".equals(method) && SPECIALTY_PAT_PATHS.contains(path);
    }

    private boolean isAllowedWorkspacePath(String path, String method) {
        // These routes still require application developer access in the controller,
        // and resolution additionally takes the original generation's write gate.
        if (WORKSPACE_OPERATION_PATH.matcher(path).matches()) {
            return "GET".equals(method);
        }
        if (WORKSPACE_RESOLUTION_PATH.matcher(path).matches()) {
            return "POST".equals(method);
        }
        String prefix = "/app/workspace/";
        if (!path.startsWith(prefix)) {
            return false;
        }
        String remainder = path.substring(prefix.length());
        int separator = remainder.indexOf('/');
        if (separator <= 0 || separator == remainder.length() - 1
                || remainder.indexOf('/', separator + 1) >= 0) {
            return false;
        }
        String endpoint = remainder.substring(separator + 1);
        if ("GET".equals(method)) {
            return "snapshot".equals(endpoint) || "changes".equals(endpoint);
        }
        if ("POST".equals(method)) {
            return "contents:batch".equals(endpoint) || "commit".equals(endpoint);
        }
        return false;
    }

    private boolean startsWithPath(String path, String prefix) {
        return path.equals(prefix) || path.startsWith(prefix + "/");
    }

    private void writeError(HttpServletResponse response, int status,
                            String error, String description) throws IOException {
        response.setStatus(status);
        response.setHeader("WWW-Authenticate", "Bearer error=\"" + error + "\"");
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"error\":\"" + error + "\",\"error_description\":\""
                + description + "\"}");
    }
}
