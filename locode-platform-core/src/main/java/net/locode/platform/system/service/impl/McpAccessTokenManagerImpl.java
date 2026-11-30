package net.locode.platform.system.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.config.AuthProperties;
import net.locode.platform.config.OnMcpTokenEnabledCondition;
import net.locode.platform.framework.certification.SecurityMetadata;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.mcptoken.McpAccessTokenRecord;
import net.locode.platform.framework.mcptoken.McpAccessTokenStore;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.McpAccessTokenCreateRequest;
import net.locode.platform.system.dto.McpAccessTokenCreateResponse;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.dto.McpAccessTokenView;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.McpAccessTokenManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Conditional;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.TimeUnit;

@Service("mcpAccessTokenManager")
@Conditional(OnMcpTokenEnabledCondition.class)
public class McpAccessTokenManagerImpl implements McpAccessTokenManager {

    public static final String TOKEN_PREFIX = "loc_pat_";

    private static final int SECRET_BYTES = 32;
    private static final long LAST_USED_WRITE_INTERVAL_MILLIS = TimeUnit.MINUTES.toMillis(5);
    private static final int MAX_NAME_LENGTH = 64;
    private static final int TOKEN_ID_CREATE_ATTEMPTS = 3;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    @Autowired
    private McpAccessTokenStore mcpAccessTokenStore;

    @Autowired
    private UserInfoDao userInfoDao;

    @Autowired
    private AuthProperties authProperties;

    @Override
    public McpAccessTokenCreateResponse createToken(
            String userCode, McpAccessTokenCreateRequest request, String createIp) {
        if (StringUtils.isBlank(userCode) || request == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.mcp_token_params_incomplete"));
        }
        UserInfo userInfo = requireActiveUser(userCode);
        String scope = request.getScope() == null ? MCP_SCOPE : request.getScope();
        if (SPECIALTY_SCOPE.equals(scope)) {
            SecurityMetadata.assertResourceAdmin(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT, userCode);
        } else if (!MCP_SCOPE.equals(scope)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.mcp_token_scope_invalid"));
        }
        AuthProperties.McpToken config = authProperties.getMcpToken();
        validateConfiguration(config);

        Date now = DatetimeOpt.currentUtilDate();
        String clientName = normalizeName(request.getClientName(), "MCP Client");
        String tokenName = normalizeName(request.getTokenName(), clientName);
        int expiresInDays = request.getExpiresInDays() == null
                ? config.getDefaultExpireDays()
                : request.getExpiresInDays();
        if (expiresInDays < 1 || expiresInDays > config.getMaxExpireDays()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.mcp_token_expire_days_range",
                            config.getMaxExpireDays()));
        }

        for (int attempt = 0; attempt < TOKEN_ID_CREATE_ATTEMPTS; attempt++) {
            String tokenId = UuidOpt.getUuidAsString22();
            String secret = generateSecret();
            McpAccessTokenRecord token = new McpAccessTokenRecord();
            token.setTokenId(tokenId);
            token.setTokenSecretHash(hashSecret(secret));
            token.setUserCode(userInfo.getUserCode());
            token.setTokenName(tokenName);
            token.setClientName(clientName);
            token.setScopes(scope);
            token.setStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
            token.setCreateTime(now);
            token.setExpireTime(new Date(now.getTime() + TimeUnit.DAYS.toMillis(expiresInDays)));
            token.setCreateIp(StringUtils.trimToNull(createIp));

            McpAccessTokenStore.CreateResult result = mcpAccessTokenStore.create(
                    token,
                    config.getMaxActiveTokens(),
                    config.getMaxRetainedTokens(),
                    config.getMaxExpireDays(),
                    config.getHistoryRetentionDays());
            if (result == McpAccessTokenStore.CreateResult.ACTIVE_LIMIT_REACHED) {
                throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                        I18nSupport.getMessage("error.611.mcp_token_active_limit_reached"));
            }
            if (result == McpAccessTokenStore.CreateResult.CREATED) {
                McpAccessTokenCreateResponse response = new McpAccessTokenCreateResponse();
                copyView(token, response, now);
                response.setToken(TOKEN_PREFIX + tokenId + "." + secret);
                return response;
            }
        }
        throw new IllegalStateException("MCP访问令牌ID生成冲突，请重试");
    }

    @Override
    public List<McpAccessTokenView> listTokens(String userCode) {
        Date now = DatetimeOpt.currentUtilDate();
        return listUserTokens(userCode).stream()
                .sorted(Comparator.comparing(
                        McpAccessTokenRecord::getCreateTime,
                        Comparator.nullsLast(Comparator.reverseOrder())))
                .map(token -> toView(token, now))
                .toList();
    }

    @Override
    public void revokeToken(String userCode, String tokenId) {
        if (StringUtils.isAnyBlank(userCode, tokenId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.611.mcp_token_params_incomplete"));
        }
        McpAccessTokenStore.RevokeResult result = mcpAccessTokenStore.revoke(
                userCode, tokenId, DatetimeOpt.currentUtilDate());
        if (result == McpAccessTokenStore.RevokeResult.OWNER_MISMATCH) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND,
                I18nSupport.getMessage("error.604.mcp_token_not_found"));
        }
        // 不存在或已因 TTL 清理的令牌也视为撤销成功，保证重复撤销幂等。
    }

    @Override
    public McpAccessTokenPrincipal authenticate(String rawToken, String lastUsedIp) {
        ParsedToken parsed = parseToken(rawToken);
        if (parsed == null) {
            return null;
        }
        McpAccessTokenRecord token = mcpAccessTokenStore.getById(parsed.tokenId());
        Date now = DatetimeOpt.currentUtilDate();
        if (!isActive(token, now) || !matchesSecret(token.getTokenSecretHash(), parsed.secret())) {
            return null;
        }
        UserInfo userInfo = userInfoDao.getObjectById(token.getUserCode());
        if (userInfo == null
                || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(userInfo.getUserStatus())) {
            return null;
        }
        String scope = token.getScopes();
        if (!MCP_SCOPE.equals(scope)
                && !(SPECIALTY_SCOPE.equals(scope)
                    && SecurityMetadata.isResourceAdmin(ConstValueRepo.SYSTEM_TENANT_TOP_UNIT, userInfo.getUserCode()))) {
            return null;
        }

        mcpAccessTokenStore.updateLastUsedIfDue(
                token.getTokenId(),
                now,
                StringUtils.trimToNull(lastUsedIp),
                LAST_USED_WRITE_INTERVAL_MILLIS);
        McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal();
        principal.setTokenId(token.getTokenId());
        principal.setClientName(token.getClientName());
        principal.setScopes(scope);
        principal.setUserInfo(userInfo);
        return principal;
    }

    private List<McpAccessTokenRecord> listUserTokens(String userCode) {
        if (StringUtils.isBlank(userCode)) {
            return List.of();
        }
        return mcpAccessTokenStore.listByUser(userCode, DatetimeOpt.currentUtilDate());
    }

    private UserInfo requireActiveUser(String userCode) {
        UserInfo userInfo = userInfoDao.getObjectById(userCode);
        if (userInfo == null
                || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(userInfo.getUserStatus())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    I18nSupport.getMessage("error.403.user_not_found_or_disabled"));
        }
        return userInfo;
    }

    private void validateConfiguration(AuthProperties.McpToken config) {
        if (config == null
                || config.getDefaultExpireDays() < 1
                || config.getMaxExpireDays() < config.getDefaultExpireDays()
                || config.getMaxActiveTokens() < 1
                || config.getMaxRetainedTokens() < config.getMaxActiveTokens()
                || config.getHistoryRetentionDays() < 0) {
            throw new IllegalStateException("auth.mcp-token 配置无效");
        }
    }

    private String normalizeName(String value, String fallback) {
        String normalized = StringUtils.defaultIfBlank(StringUtils.trimToNull(value), fallback);
        if (normalized.length() > MAX_NAME_LENGTH) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.mcp_token_name_too_long", MAX_NAME_LENGTH));
        }
        return normalized;
    }

    private String generateSecret() {
        byte[] bytes = new byte[SECRET_BYTES];
        SECURE_RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private String hashSecret(String secret) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(secret.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("当前JVM不支持SHA-256", e);
        }
    }

    private boolean matchesSecret(String storedHash, String secret) {
        if (StringUtils.isAnyBlank(storedHash, secret)) {
            return false;
        }
        byte[] expected;
        try {
            expected = HexFormat.of().parseHex(storedHash);
        } catch (IllegalArgumentException e) {
            return false;
        }
        byte[] actual = HexFormat.of().parseHex(hashSecret(secret));
        return MessageDigest.isEqual(expected, actual);
    }

    private ParsedToken parseToken(String rawToken) {
        String normalized = StringUtils.trimToNull(rawToken);
        if (normalized == null || !normalized.startsWith(TOKEN_PREFIX)) {
            return null;
        }
        String value = normalized.substring(TOKEN_PREFIX.length());
        int separator = value.indexOf('.');
        if (separator < 1 || separator != value.lastIndexOf('.') || separator == value.length() - 1) {
            return null;
        }
        String tokenId = value.substring(0, separator);
        String secret = value.substring(separator + 1);
        if (!tokenId.matches("[A-Za-z0-9_-]{16,64}")
                || !secret.matches("[A-Za-z0-9_-]{32,128}")) {
            return null;
        }
        return new ParsedToken(tokenId, secret);
    }

    private boolean isActive(McpAccessTokenRecord token, Date now) {
        return token != null
                && ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(token.getStatus())
                && token.getExpireTime() != null
                && token.getExpireTime().after(now);
    }

    private McpAccessTokenView toView(McpAccessTokenRecord token, Date now) {
        McpAccessTokenView view = new McpAccessTokenView();
        copyView(token, view, now);
        return view;
    }

    private void copyView(McpAccessTokenRecord token, McpAccessTokenView view, Date now) {
        view.setTokenId(token.getTokenId());
        view.setTokenName(token.getTokenName());
        view.setClientName(token.getClientName());
        view.setScopes(token.getScopes() == null ? List.of() : List.of(token.getScopes()));
        view.setStatus(resolveViewStatus(token, now));
        view.setCreatedAt(token.getCreateTime());
        view.setExpiresAt(token.getExpireTime());
        view.setRevokedAt(token.getRevokeTime());
        view.setLastUsedAt(token.getLastUsedTime());
    }

    private String resolveViewStatus(McpAccessTokenRecord token, Date now) {
        if (!ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(token.getStatus())) {
            return "REVOKED";
        }
        if (token.getExpireTime() == null || !token.getExpireTime().after(now)) {
            return "EXPIRED";
        }
        return "ACTIVE";
    }

    private record ParsedToken(String tokenId, String secret) {
    }
}
