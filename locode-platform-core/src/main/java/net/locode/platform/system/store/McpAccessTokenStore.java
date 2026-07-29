package net.locode.platform.system.store;

import java.util.Date;
import java.util.List;

/**
 * MCP PAT 的独立存储协议，不依赖浏览器 Session 或登录记录。
 */
public interface McpAccessTokenStore {

    enum CreateResult {
        CREATED,
        ACTIVE_LIMIT_REACHED,
        TOKEN_ID_CONFLICT
    }

    enum RevokeResult {
        REVOKED,
        NOT_FOUND,
        OWNER_MISMATCH
    }

    CreateResult create(
            McpAccessTokenRecord token,
            int maxActiveTokens,
            int maxRetainedTokens,
            int maxExpireDays,
            int historyRetentionDays);

    McpAccessTokenRecord getById(String tokenId);

    List<McpAccessTokenRecord> listByUser(String userCode, Date now);

    RevokeResult revoke(String userCode, String tokenId, Date now);

    void updateLastUsedIfDue(
            String tokenId, Date now, String lastUsedIp, long writeIntervalMillis);
}
