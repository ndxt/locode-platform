package net.locode.platform.framework.mcptoken.impl;

import net.locode.platform.config.AuthProperties;
import net.locode.platform.config.OnMcpTokenEnabledCondition;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.mcptoken.McpAccessTokenRecord;
import net.locode.platform.framework.mcptoken.McpAccessTokenStore;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Conditional;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Repository;

import java.util.*;
import java.util.concurrent.TimeUnit;

/**
 * MCP PAT 存储跟随 Spring Session 的 Redis 连接，使用独立的令牌键和生命周期。
 */
@Repository("mcpAccessTokenStore")
@Conditional(OnMcpTokenEnabledCondition.class)
@ConditionalOnProperty(prefix = "framework.session-redis", name = "enabled",
        havingValue = "true", matchIfMissing = true)
public class RedisMcpAccessTokenStore implements McpAccessTokenStore {

    private static final String FIELD_TOKEN_ID = "tokenId";
    private static final String FIELD_SECRET_HASH = "secretHash";
    private static final String FIELD_USER_CODE = "userCode";
    private static final String FIELD_TOKEN_NAME = "tokenName";
    private static final String FIELD_CLIENT_NAME = "clientName";
    private static final String FIELD_SCOPES = "scopes";
    private static final String FIELD_STATUS = "status";
    private static final String FIELD_CREATE_TIME = "createTime";
    private static final String FIELD_EXPIRE_TIME = "expireTime";
    private static final String FIELD_REVOKE_TIME = "revokeTime";
    private static final String FIELD_LAST_USED_TIME = "lastUsedTime";
    private static final String FIELD_CREATE_IP = "createIp";
    private static final String FIELD_LAST_USED_IP = "lastUsedIp";

    private static final DefaultRedisScript<Long> CREATE_SCRIPT = new DefaultRedisScript<>("""
            local now = tonumber(ARGV[1])
            local maxActive = tonumber(ARGV[2])
            local tokenId = ARGV[3]
            local maxRetained = tonumber(ARGV[16])
            redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', now)
            if tonumber(redis.call('ZCARD', KEYS[2])) >= maxActive then
                return -1
            end
            if tonumber(redis.call('EXISTS', KEYS[1])) == 1 then
                return -2
            end
            redis.call('HSET', KEYS[1],
                'tokenId', tokenId,
                'secretHash', ARGV[4],
                'userCode', ARGV[5],
                'tokenName', ARGV[6],
                'clientName', ARGV[7],
                'scopes', ARGV[8],
                'status', ARGV[9],
                'createTime', ARGV[10],
                'expireTime', ARGV[11],
                'createIp', ARGV[12])
            redis.call('PEXPIREAT', KEYS[1], tonumber(ARGV[13]))
            redis.call('ZADD', KEYS[2], tonumber(ARGV[11]), tokenId)
            redis.call('PEXPIREAT', KEYS[2], tonumber(ARGV[14]))
            redis.call('ZADD', KEYS[3], tonumber(ARGV[10]), tokenId)
            redis.call('PEXPIREAT', KEYS[3], tonumber(ARGV[15]))

            local historyCount = tonumber(redis.call('ZCARD', KEYS[3]))
            local removeCount = historyCount - maxRetained
            if removeCount > 0 then
                local candidates = redis.call('ZRANGE', KEYS[3], 0, -1)
                for _, oldTokenId in ipairs(candidates) do
                    if removeCount <= 0 then
                        break
                    end
                    if not redis.call('ZSCORE', KEYS[2], oldTokenId) then
                        redis.call('ZREM', KEYS[3], oldTokenId)
                        redis.call('DEL', ARGV[17] .. oldTokenId)
                        removeCount = removeCount - 1
                    end
                end
            end
            return 1
            """, Long.class);

    private static final DefaultRedisScript<Long> REVOKE_SCRIPT = new DefaultRedisScript<>("""
            if tonumber(redis.call('EXISTS', KEYS[1])) == 0 then
                return 0
            end
            if redis.call('HGET', KEYS[1], 'userCode') ~= ARGV[2] then
                return -1
            end
            if redis.call('HGET', KEYS[1], 'status') ~= 'F' then
                redis.call('HSET', KEYS[1], 'status', 'F', 'revokeTime', ARGV[3])
            end
            redis.call('ZREM', KEYS[2], ARGV[1])
            return 1
            """, Long.class);

    private static final DefaultRedisScript<Long> UPDATE_LAST_USED_SCRIPT = new DefaultRedisScript<>("""
            if tonumber(redis.call('EXISTS', KEYS[1])) == 0 then
                return 0
            end
            if redis.call('HGET', KEYS[1], 'status') ~= 'T' then
                return 0
            end
            local now = tonumber(ARGV[1])
            local expireTime = tonumber(redis.call('HGET', KEYS[1], 'expireTime') or '0')
            if expireTime <= now then
                return 0
            end
            local lastUsedTime = tonumber(redis.call('HGET', KEYS[1], 'lastUsedTime') or '0')
            if lastUsedTime > 0 and now - lastUsedTime < tonumber(ARGV[2]) then
                return 0
            end
            redis.call('HSET', KEYS[1], 'lastUsedTime', ARGV[1], 'lastUsedIp', ARGV[3])
            return 1
            """, Long.class);

    @Autowired
    @Qualifier("sessionRedisTemplate")
    private StringRedisTemplate redisTemplate;

    @Autowired
    private AuthProperties authProperties;

    @Override
    public CreateResult create(
            McpAccessTokenRecord token,
            int maxActiveTokens,
            int maxRetainedTokens,
            int maxExpireDays,
            int historyRetentionDays) {
        long now = System.currentTimeMillis();
        long retentionMillis = TimeUnit.DAYS.toMillis(historyRetentionDays);
        long tokenCleanupAt = token.getExpireTime().getTime() + retentionMillis;
        long activeIndexCleanupAt = now + TimeUnit.DAYS.toMillis(maxExpireDays);
        long historyIndexCleanupAt = activeIndexCleanupAt + retentionMillis;
        String tokenKeyPrefix = tokenKeyPrefix();

        Long result = redisTemplate.execute(
                CREATE_SCRIPT,
                List.of(
                        tokenKey(token.getTokenId()),
                        activeKey(token.getUserCode()),
                        historyKey(token.getUserCode())),
                String.valueOf(now),
                String.valueOf(maxActiveTokens),
                token.getTokenId(),
                token.getTokenSecretHash(),
                token.getUserCode(),
                token.getTokenName(),
                token.getClientName(),
                token.getScopes(),
                token.getStatus(),
                String.valueOf(token.getCreateTime().getTime()),
                String.valueOf(token.getExpireTime().getTime()),
                StringUtils.defaultString(token.getCreateIp()),
                String.valueOf(tokenCleanupAt),
                String.valueOf(activeIndexCleanupAt),
                String.valueOf(historyIndexCleanupAt),
                String.valueOf(maxRetainedTokens),
                tokenKeyPrefix);
        if (result == null) {
            throw new DataAccessResourceFailureException("Redis未返回MCP访问令牌创建结果");
        }
        if (result == -1L) {
            return CreateResult.ACTIVE_LIMIT_REACHED;
        }
        if (result == -2L) {
            return CreateResult.TOKEN_ID_CONFLICT;
        }
        return CreateResult.CREATED;
    }

    @Override
    public McpAccessTokenRecord getById(String tokenId) {
        if (StringUtils.isBlank(tokenId)) {
            return null;
        }
        return fromHash(redisTemplate.opsForHash().entries(tokenKey(tokenId)));
    }

    @Override
    public List<McpAccessTokenRecord> listByUser(String userCode, Date now) {
        if (StringUtils.isBlank(userCode)) {
            return List.of();
        }
        String activeKey = activeKey(userCode);
        String historyKey = historyKey(userCode);
        redisTemplate.opsForZSet().removeRangeByScore(
                activeKey, Double.NEGATIVE_INFINITY, now.getTime());
        Set<String> tokenIds = redisTemplate.opsForZSet().range(historyKey, 0, -1);
        if (tokenIds == null || tokenIds.isEmpty()) {
            return List.of();
        }

        List<McpAccessTokenRecord> tokens = new ArrayList<>(tokenIds.size());
        List<String> missingTokenIds = new ArrayList<>();
        for (String tokenId : tokenIds) {
            McpAccessTokenRecord token = getById(tokenId);
            if (token == null || !userCode.equals(token.getUserCode())) {
                missingTokenIds.add(tokenId);
            } else {
                tokens.add(token);
            }
        }
        if (!missingTokenIds.isEmpty()) {
            redisTemplate.opsForZSet().remove(historyKey, missingTokenIds.toArray());
            redisTemplate.opsForZSet().remove(activeKey, missingTokenIds.toArray());
        }
        return tokens;
    }

    @Override
    public RevokeResult revoke(String userCode, String tokenId, Date now) {
        Long result = redisTemplate.execute(
                REVOKE_SCRIPT,
                List.of(tokenKey(tokenId), activeKey(userCode)),
                tokenId,
                userCode,
                String.valueOf(now.getTime()));
        if (result == null) {
            throw new DataAccessResourceFailureException("Redis未返回MCP访问令牌撤销结果");
        }
        if (result == -1L) {
            return RevokeResult.OWNER_MISMATCH;
        }
        if (result == 0L) {
            return RevokeResult.NOT_FOUND;
        }
        return RevokeResult.REVOKED;
    }

    @Override
    public void updateLastUsedIfDue(
            String tokenId, Date now, String lastUsedIp, long writeIntervalMillis) {
        redisTemplate.execute(
                UPDATE_LAST_USED_SCRIPT,
                List.of(tokenKey(tokenId)),
                String.valueOf(now.getTime()),
                String.valueOf(writeIntervalMillis),
                StringUtils.defaultString(lastUsedIp));
    }

    private McpAccessTokenRecord fromHash(Map<Object, Object> values) {
        if (values == null || values.isEmpty()) {
            return null;
        }
        McpAccessTokenRecord token = new McpAccessTokenRecord();
        token.setTokenId(value(values, FIELD_TOKEN_ID));
        token.setTokenSecretHash(value(values, FIELD_SECRET_HASH));
        token.setUserCode(value(values, FIELD_USER_CODE));
        token.setTokenName(value(values, FIELD_TOKEN_NAME));
        token.setClientName(value(values, FIELD_CLIENT_NAME));
        token.setScopes(value(values, FIELD_SCOPES));
        token.setStatus(value(values, FIELD_STATUS));
        token.setCreateTime(dateValue(values, FIELD_CREATE_TIME));
        token.setExpireTime(dateValue(values, FIELD_EXPIRE_TIME));
        token.setRevokeTime(dateValue(values, FIELD_REVOKE_TIME));
        token.setLastUsedTime(dateValue(values, FIELD_LAST_USED_TIME));
        token.setCreateIp(StringUtils.trimToNull(value(values, FIELD_CREATE_IP)));
        token.setLastUsedIp(StringUtils.trimToNull(value(values, FIELD_LAST_USED_IP)));
        return token;
    }

    private String value(Map<Object, Object> values, String field) {
        Object value = values.get(field);
        return value == null ? null : String.valueOf(value);
    }

    private Date dateValue(Map<Object, Object> values, String field) {
        String value = value(values, field);
        if (StringUtils.isBlank(value)) {
            return null;
        }
        try {
            return new Date(Long.parseLong(value));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private String tokenKey(String tokenId) {
        return tokenKeyPrefix() + tokenId;
    }

    private String tokenKeyPrefix() {
        return keyPrefix() + ":token:";
    }

    private String activeKey(String userCode) {
        return keyPrefix() + ":active:" + userCode;
    }

    private String historyKey(String userCode) {
        return keyPrefix() + ":history:" + userCode;
    }

    private String keyPrefix() {
        String prefix = StringUtils.trimToEmpty(authProperties.getMcpToken().getRedisKeyPrefix());
        if (StringUtils.isBlank(prefix)) {
            throw new DataAccessResourceFailureException(
                    I18nSupport.getMessage("error.mcp_token.redis_prefix_required"));
        }
        return StringUtils.removeEnd(prefix, ":");
    }
}
