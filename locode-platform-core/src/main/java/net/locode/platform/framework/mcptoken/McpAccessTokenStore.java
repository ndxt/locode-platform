package net.locode.platform.framework.mcptoken;

import java.util.Date;
import java.util.List;

/**
 * MCP PAT 的存储连接跟随会话配置，令牌数据和生命周期独立于浏览器 Session 和登录记录。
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
