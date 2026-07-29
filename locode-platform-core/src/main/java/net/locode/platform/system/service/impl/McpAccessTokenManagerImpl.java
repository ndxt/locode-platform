package net.locode.platform.system.service.impl;

import com.centit.support.algorithm.DatetimeOpt;
import com.centit.support.algorithm.UuidOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.config.AuthProperties;
import net.locode.platform.config.OnMcpTokenEnabledCondition;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.system.dao.McpAccessTokenDao;
import net.locode.platform.system.dao.UserInfoDao;
import net.locode.platform.system.dto.McpAccessTokenCreateRequest;
import net.locode.platform.system.dto.McpAccessTokenCreateResponse;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.dto.McpAccessTokenView;
import net.locode.platform.system.po.McpAccessToken;
import net.locode.platform.system.po.UserInfo;
import net.locode.platform.system.service.McpAccessTokenManager;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Conditional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Comparator;
import java.util.Date;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

@Service("mcpAccessTokenManager")
@Transactional
@Conditional(OnMcpTokenEnabledCondition.class)
public class McpAccessTokenManagerImpl implements McpAccessTokenManager {

    public static final String TOKEN_PREFIX = "loc_pat_";
    public static final String MCP_SCOPE = "locode:mcp";

    private static final int SECRET_BYTES = 32;
    private static final long LAST_USED_WRITE_INTERVAL_MILLIS = TimeUnit.MINUTES.toMillis(5);
    private static final int MAX_NAME_LENGTH = 64;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    @Autowired
    private McpAccessTokenDao mcpAccessTokenDao;

    @Autowired
    private UserInfoDao userInfoDao;

    @Autowired
    private AuthProperties authProperties;

    @Override
    public McpAccessTokenCreateResponse createToken(
            String userCode, McpAccessTokenCreateRequest request, String createIp) {
        if (StringUtils.isBlank(userCode) || request == null) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "MCP访问令牌参数不完整");
        }
        UserInfo userInfo = requireActiveUser(userCode);
        AuthProperties.McpToken config = authProperties.getMcpToken();
        validateConfiguration(config);

        Date now = DatetimeOpt.currentUtilDate();
        long activeCount = listUserTokens(userInfo.getUserCode()).stream()
                .filter(token -> isActive(token, now))
                .count();
        if (activeCount >= config.getMaxActiveTokens()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "有效MCP访问令牌数量已达到上限，请先撤销不再使用的令牌");
        }

        String clientName = normalizeName(request.getClientName(), "MCP Client");
        String tokenName = normalizeName(request.getTokenName(), clientName);
        int expiresInDays = request.getExpiresInDays() == null
                ? config.getDefaultExpireDays()
                : request.getExpiresInDays();
        if (expiresInDays < 1 || expiresInDays > config.getMaxExpireDays()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "MCP访问令牌有效期必须在1到" + config.getMaxExpireDays() + "天之间");
        }

        String tokenId = UuidOpt.getUuidAsString22();
        String secret = generateSecret();
        McpAccessToken token = new McpAccessToken();
        token.setTokenId(tokenId);
        token.setTokenSecretHash(hashSecret(secret));
        token.setUserCode(userInfo.getUserCode());
        token.setTokenName(tokenName);
        token.setClientName(clientName);
        token.setScopes(MCP_SCOPE);
        token.setStatus(ConstValueRepo.DATA_VALID_STATUS_TRUE);
        token.setCreateTime(now);
        token.setExpireTime(new Date(now.getTime() + TimeUnit.DAYS.toMillis(expiresInDays)));
        token.setCreateIp(StringUtils.trimToNull(createIp));
        mcpAccessTokenDao.saveNewObject(token);

        McpAccessTokenCreateResponse response = new McpAccessTokenCreateResponse();
        copyView(token, response, now);
        response.setToken(TOKEN_PREFIX + tokenId + "." + secret);
        return response;
    }

    @Override
    @Transactional(readOnly = true)
    public List<McpAccessTokenView> listTokens(String userCode) {
        Date now = DatetimeOpt.currentUtilDate();
        return listUserTokens(userCode).stream()
                .sorted(Comparator.comparing(
                        McpAccessToken::getCreateTime,
                        Comparator.nullsLast(Comparator.reverseOrder())))
                .map(token -> toView(token, now))
                .toList();
    }

    @Override
    public void revokeToken(String userCode, String tokenId) {
        if (StringUtils.isAnyBlank(userCode, tokenId)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR, "MCP访问令牌参数不完整");
        }
        McpAccessToken token = mcpAccessTokenDao.getObjectById(tokenId);
        if (token == null || !userCode.equals(token.getUserCode())) {
            throw new ObjectException(ResponseData.ERROR_NOT_FOUND, "MCP访问令牌不存在");
        }
        if (!ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(token.getStatus())) {
            return;
        }
        token.setStatus(ConstValueRepo.DATA_VALID_STATUS_FALSE);
        token.setRevokeTime(DatetimeOpt.currentUtilDate());
        mcpAccessTokenDao.updateObject(new String[]{"status", "revokeTime"}, token);
    }

    @Override
    public McpAccessTokenPrincipal authenticate(String rawToken, String lastUsedIp) {
        ParsedToken parsed = parseToken(rawToken);
        if (parsed == null) {
            return null;
        }
        McpAccessToken token = mcpAccessTokenDao.getObjectById(parsed.tokenId());
        Date now = DatetimeOpt.currentUtilDate();
        if (!isActive(token, now) || !matchesSecret(token.getTokenSecretHash(), parsed.secret())) {
            return null;
        }
        UserInfo userInfo = userInfoDao.getObjectById(token.getUserCode());
        if (userInfo == null
                || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(userInfo.getUserStatus())) {
            return null;
        }

        updateLastUsedIfNeeded(token, now, lastUsedIp);
        McpAccessTokenPrincipal principal = new McpAccessTokenPrincipal();
        principal.setTokenId(token.getTokenId());
        principal.setClientName(token.getClientName());
        principal.setScopes(token.getScopes());
        principal.setUserInfo(userInfo);
        return principal;
    }

    private List<McpAccessToken> listUserTokens(String userCode) {
        if (StringUtils.isBlank(userCode)) {
            return List.of();
        }
        return mcpAccessTokenDao.listObjectsByProperties(Map.of("userCode", userCode));
    }

    private UserInfo requireActiveUser(String userCode) {
        UserInfo userInfo = userInfoDao.getObjectById(userCode);
        if (userInfo == null
                || !ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(userInfo.getUserStatus())) {
            throw new ObjectException(ResponseData.ERROR_FORBIDDEN,
                    "用户不存在或已禁用");
        }
        return userInfo;
    }

    private void validateConfiguration(AuthProperties.McpToken config) {
        if (config == null
                || config.getDefaultExpireDays() < 1
                || config.getMaxExpireDays() < config.getDefaultExpireDays()
                || config.getMaxActiveTokens() < 1) {
            throw new IllegalStateException("auth.mcp-token 配置无效");
        }
    }

    private String normalizeName(String value, String fallback) {
        String normalized = StringUtils.defaultIfBlank(StringUtils.trimToNull(value), fallback);
        if (normalized.length() > MAX_NAME_LENGTH) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    "MCP访问令牌名称不能超过" + MAX_NAME_LENGTH + "个字符");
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

    private boolean isActive(McpAccessToken token, Date now) {
        return token != null
                && ConstValueRepo.DATA_VALID_STATUS_TRUE.equals(token.getStatus())
                && token.getExpireTime() != null
                && token.getExpireTime().after(now);
    }

    private void updateLastUsedIfNeeded(McpAccessToken token, Date now, String lastUsedIp) {
        Date lastUsedTime = token.getLastUsedTime();
        if (lastUsedTime != null
                && now.getTime() - lastUsedTime.getTime() < LAST_USED_WRITE_INTERVAL_MILLIS) {
            return;
        }
        token.setLastUsedTime(now);
        token.setLastUsedIp(StringUtils.trimToNull(lastUsedIp));
        mcpAccessTokenDao.updateObject(new String[]{"lastUsedTime", "lastUsedIp"}, token);
    }

    private McpAccessTokenView toView(McpAccessToken token, Date now) {
        McpAccessTokenView view = new McpAccessTokenView();
        copyView(token, view, now);
        return view;
    }

    private void copyView(McpAccessToken token, McpAccessTokenView view, Date now) {
        view.setTokenId(token.getTokenId());
        view.setTokenName(token.getTokenName());
        view.setClientName(token.getClientName());
        view.setScopes(List.of(MCP_SCOPE));
        view.setStatus(resolveViewStatus(token, now));
        view.setCreatedAt(token.getCreateTime());
        view.setExpiresAt(token.getExpireTime());
        view.setRevokedAt(token.getRevokeTime());
        view.setLastUsedAt(token.getLastUsedTime());
    }

    private String resolveViewStatus(McpAccessToken token, Date now) {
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
