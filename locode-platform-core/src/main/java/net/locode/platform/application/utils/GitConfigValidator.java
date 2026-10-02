package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.application.dto.GitConfigUpdateRequest;
import net.locode.platform.framework.common.I18nSupport;
import org.apache.commons.lang3.StringUtils;
import org.eclipse.jgit.lib.Repository;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.Set;

/** Git配置唯一字段和校验规则，不读取旧Git/运行配置。 */
public final class GitConfigValidator {
    public static final int CONFIG_VERSION = 2;
    public static final Set<String> STORED_FIELDS = Set.of("configVersion", "enabled", "repositoryUrl", "authType",
            "developmentBranch", "releaseBranch", "tagPrefix", "authorName", "authorEmail",
            "encryptionVersion", "tokenCiphertext");
    private GitConfigValidator() { }

    public static JSONObject defaults(String projectIdentity) {
        if (projectIdentity == null || !projectIdentity.matches("[A-Za-z0-9_-]{22}")) throw error("identity_required");
        String prefix = "locode/" + projectIdentity;
        return JSONObject.of("configVersion", CONFIG_VERSION, "enabled", false, "repositoryUrl", "", "authType", "TOKEN",
                "developmentBranch", prefix + "/development", "releaseBranch", prefix + "/release", "tagPrefix", prefix + "/v",
                "authorName", "Locode", "authorEmail", "locode@localhost");
    }

    public static JSONObject readStored(JSONObject stored, String projectIdentity) {
        JSONObject result = defaults(projectIdentity);
        if (stored == null || stored.isEmpty()) return result;
        if (!stored.keySet().stream().allMatch(STORED_FIELDS::contains) || !(stored.get("configVersion") instanceof Number)
                || stored.getIntValue("configVersion") != CONFIG_VERSION || !"TOKEN".equals(stored.getString("authType")))
            throw error("migration_required");
        result.putAll(stored);
        validatePublic(result);
        return result;
    }

    public static JSONObject normalize(GitConfigUpdateRequest request, String projectIdentity) {
        if (request == null || request.getEnabled() == null) throw error("invalid_request");
        JSONObject defaults = defaults(projectIdentity);
        JSONObject result = JSONObject.of("configVersion", CONFIG_VERSION, "enabled", request.getEnabled(),
                "repositoryUrl", trim(request.getRepositoryUrl()), "authType", "TOKEN",
                "developmentBranch", value(request.getDevelopmentBranch(), defaults.getString("developmentBranch")),
                "releaseBranch", value(request.getReleaseBranch(), defaults.getString("releaseBranch")),
                "tagPrefix", value(request.getTagPrefix(), defaults.getString("tagPrefix")),
                "authorName", value(request.getAuthorName(), defaults.getString("authorName")),
                "authorEmail", value(request.getAuthorEmail(), defaults.getString("authorEmail")));
        validatePublic(result);
        return result;
    }

    public static long parseRevision(String value) {
        if (value == null || !value.matches("0|[1-9][0-9]*")) throw error("invalid_revision");
        try { return Long.parseLong(value); }
        catch (NumberFormatException exception) { throw error("invalid_revision"); }
    }

    public static void validateRepositoryUrl(String value) {
        try {
            URI uri = new URI(value);
            if (value.length() > 2048 || containsControl(value) || value.indexOf('\\') >= 0
                    || !("http".equalsIgnoreCase(uri.getScheme()) || "https".equalsIgnoreCase(uri.getScheme()))
                    || StringUtils.isBlank(uri.getHost()) || uri.getUserInfo() != null || uri.getRawQuery() != null
                    || uri.getRawFragment() != null || uri.getPort() < -1 || uri.getPort() == 0 || uri.getPort() > 65535
                    || StringUtils.isBlank(uri.getRawPath()) || "/".equals(uri.getRawPath())) throw error("invalid_url");
        } catch (URISyntaxException exception) { throw error("invalid_url"); }
    }

    public static void validatePublic(JSONObject config) {
        if (!(config.get("enabled") instanceof Boolean)) throw error("invalid_request");
        String url = config.getString("repositoryUrl");
        if (StringUtils.isNotBlank(url)) validateRepositoryUrl(url);
        else if (config.getBooleanValue("enabled")) throw error("url_required");
        branch(config.getString("developmentBranch")); branch(config.getString("releaseBranch"));
        String prefix = config.getString("tagPrefix");
        if (StringUtils.isBlank(prefix) || prefix.length() > 200 || !Repository.isValidRefName("refs/tags/" + prefix + "version"))
            throw error("invalid_ref");
        String name = config.getString("authorName"), email = config.getString("authorEmail");
        if (StringUtils.isBlank(name) || name.length() > 200 || containsControl(name) || name.contains("<") || name.contains(">")
                || StringUtils.isBlank(email) || email.length() > 254 || containsControl(email) || !email.matches("[^\\s<>@]+@[^\\s<>@]+"))
            throw error("invalid_author");
    }

    private static void branch(String value) {
        if (StringUtils.isBlank(value) || value.length() > 240 || value.startsWith("refs/")
                || !Repository.isValidRefName("refs/heads/" + value)) throw error("invalid_ref");
    }

    public static boolean containsControl(String value) { return value != null && value.chars().anyMatch(c -> c < 32 || c == 127); }
    public static ObjectException error(String suffix) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR, I18nSupport.getMessage("error.git_config." + suffix));
    }
    private static String trim(String value) { return value == null ? "" : value.trim(); }
    private static String value(String value, String defaultValue) { return StringUtils.isBlank(value) ? defaultValue : value.trim(); }
}
