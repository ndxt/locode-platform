package net.locode.platform.framework.mcptoken.impl;

import jakarta.annotation.PostConstruct;
import net.locode.platform.config.OnMcpTokenEnabledCondition;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.mcptoken.McpAccessTokenRecord;
import net.locode.platform.framework.mcptoken.McpAccessTokenStore;
import org.apache.commons.lang3.StringUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Conditional;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.session.jdbc.config.annotation.SpringSessionDataSource;
import org.springframework.session.jdbc.config.annotation.SpringSessionTransactionManager;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Date;
import java.util.List;
import java.util.concurrent.TimeUnit;

/** MCP PAT metadata in the existing local session database, independently of HTTP sessions. */
@Repository("mcpAccessTokenStore")
@Conditional(OnMcpTokenEnabledCondition.class)
@ConditionalOnProperty(prefix = "framework.session-redis", name = "enabled", havingValue = "false")
public class JdbcMcpAccessTokenStore implements McpAccessTokenStore {

    @Autowired
    @SpringSessionDataSource
    private DataSource sessionDataSource;

    @Autowired
    @SpringSessionTransactionManager
    private PlatformTransactionManager sessionTransactionManager;

    private JdbcTemplate jdbcTemplate;
    private TransactionTemplate sessionTransaction;

    @PostConstruct
    public void initialize() {
        jdbcTemplate = new JdbcTemplate(sessionDataSource);
        sessionTransaction = new TransactionTemplate(sessionTransactionManager);
        sessionTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @Override
    public CreateResult create(McpAccessTokenRecord token, int maxActiveTokens,
                               int maxRetainedTokens, int maxExpireDays, int historyRetentionDays) {
        ensureOwnerRow(token.getUserCode());
        try {
            return sessionTransaction.execute(transaction -> {
                // A persisted row lock serializes the cap across threads, contexts and JVMs.
                jdbcTemplate.queryForObject(
                        "SELECT USER_CODE FROM LOCODE_MCP_PAT_OWNER WHERE USER_CODE = ? FOR UPDATE",
                        String.class, token.getUserCode());
                long now = System.currentTimeMillis();
                deleteExpiredHistory(token.getUserCode(), now);
                Integer activeCount = jdbcTemplate.queryForObject("""
                        SELECT COUNT(*) FROM LOCODE_MCP_PAT_TOKEN
                        WHERE USER_CODE = ? AND STATUS = ? AND EXPIRE_TIME > ?
                        """, Integer.class, token.getUserCode(), ConstValueRepo.DATA_VALID_STATUS_TRUE, now);
                if (activeCount >= maxActiveTokens) {
                    return CreateResult.ACTIVE_LIMIT_REACHED;
                }
                jdbcTemplate.update("DELETE FROM LOCODE_MCP_PAT_TOKEN WHERE TOKEN_ID = ? AND CLEANUP_AT <= ?",
                        token.getTokenId(), now);
                long cleanupAt = token.getExpireTime().getTime() + TimeUnit.DAYS.toMillis(historyRetentionDays);
                jdbcTemplate.update("""
                        INSERT INTO LOCODE_MCP_PAT_TOKEN
                        (TOKEN_ID, SECRET_HASH, USER_CODE, TOKEN_NAME, CLIENT_NAME, SCOPES, STATUS,
                         CREATE_TIME, EXPIRE_TIME, CREATE_IP, CLEANUP_AT)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """, token.getTokenId(), token.getTokenSecretHash(), token.getUserCode(),
                        token.getTokenName(), token.getClientName(), token.getScopes(), token.getStatus(),
                        token.getCreateTime().getTime(), token.getExpireTime().getTime(),
                        StringUtils.trimToNull(token.getCreateIp()), cleanupAt);
                trimHistory(token.getUserCode(), maxRetainedTokens, now);
                return CreateResult.CREATED;
            });
        } catch (DuplicateKeyException exception) {
            return CreateResult.TOKEN_ID_CONFLICT;
        }
    }

    private void ensureOwnerRow(String userCode) {
        if (jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM LOCODE_MCP_PAT_OWNER WHERE USER_CODE = ?", Integer.class, userCode) > 0) {
            return;
        }
        try {
            // Commit lock-row creation independently so a second context can acquire the same row.
            sessionTransaction.executeWithoutResult(transaction -> jdbcTemplate.update(
                    "INSERT INTO LOCODE_MCP_PAT_OWNER (USER_CODE) VALUES (?)", userCode));
        } catch (DuplicateKeyException exception) {
            // A concurrent creator established the same stable owner lock.
        }
    }

    private void trimHistory(String userCode, int maxRetainedTokens, long now) {
        Integer retainedCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM LOCODE_MCP_PAT_TOKEN WHERE USER_CODE = ?", Integer.class, userCode);
        int removeCount = retainedCount - maxRetainedTokens;
        if (removeCount <= 0) {
            return;
        }
        List<String> candidates = jdbcTemplate.queryForList("""
                SELECT TOKEN_ID FROM LOCODE_MCP_PAT_TOKEN
                WHERE USER_CODE = ? AND (STATUS <> ? OR EXPIRE_TIME <= ?)
                ORDER BY CREATE_TIME, TOKEN_ID
                """, String.class, userCode, ConstValueRepo.DATA_VALID_STATUS_TRUE, now);
        for (String candidate : candidates) {
            if (removeCount-- <= 0) {
                break;
            }
            jdbcTemplate.update("""
                    DELETE FROM LOCODE_MCP_PAT_TOKEN
                    WHERE TOKEN_ID = ? AND USER_CODE = ? AND (STATUS <> ? OR EXPIRE_TIME <= ?)
                    """, candidate, userCode, ConstValueRepo.DATA_VALID_STATUS_TRUE, now);
        }
    }

    @Override
    public McpAccessTokenRecord getById(String tokenId) {
        if (StringUtils.isBlank(tokenId)) {
            return null;
        }
        jdbcTemplate.update("DELETE FROM LOCODE_MCP_PAT_TOKEN WHERE TOKEN_ID = ? AND CLEANUP_AT <= ?",
                tokenId, System.currentTimeMillis());
        List<McpAccessTokenRecord> tokens = jdbcTemplate.query(
                "SELECT * FROM LOCODE_MCP_PAT_TOKEN WHERE TOKEN_ID = ?", this::mapToken, tokenId);
        return tokens.isEmpty() ? null : tokens.get(0);
    }

    @Override
    public List<McpAccessTokenRecord> listByUser(String userCode, Date now) {
        if (StringUtils.isBlank(userCode)) {
            return List.of();
        }
        deleteExpiredHistory(userCode, now.getTime());
        return jdbcTemplate.query("""
                SELECT * FROM LOCODE_MCP_PAT_TOKEN WHERE USER_CODE = ?
                ORDER BY CREATE_TIME, TOKEN_ID
                """, this::mapToken, userCode);
    }

    private void deleteExpiredHistory(String userCode, long now) {
        jdbcTemplate.update("DELETE FROM LOCODE_MCP_PAT_TOKEN WHERE USER_CODE = ? AND CLEANUP_AT <= ?",
                userCode, now);
    }

    @Override
    public RevokeResult revoke(String userCode, String tokenId, Date now) {
        return sessionTransaction.execute(transaction -> {
            List<McpAccessTokenRecord> tokens = jdbcTemplate.query(
                    "SELECT * FROM LOCODE_MCP_PAT_TOKEN WHERE TOKEN_ID = ? FOR UPDATE", this::mapToken, tokenId);
            if (tokens.isEmpty()) {
                return RevokeResult.NOT_FOUND;
            }
            McpAccessTokenRecord token = tokens.get(0);
            Long cleanupAt = jdbcTemplate.queryForObject(
                    "SELECT CLEANUP_AT FROM LOCODE_MCP_PAT_TOKEN WHERE TOKEN_ID = ?", Long.class, tokenId);
            if (cleanupAt <= now.getTime()) {
                jdbcTemplate.update("DELETE FROM LOCODE_MCP_PAT_TOKEN WHERE TOKEN_ID = ?", tokenId);
                return RevokeResult.NOT_FOUND;
            }
            if (!StringUtils.equals(userCode, token.getUserCode())) {
                return RevokeResult.OWNER_MISMATCH;
            }
            jdbcTemplate.update("""
                    UPDATE LOCODE_MCP_PAT_TOKEN SET STATUS = ?, REVOKE_TIME = ?
                    WHERE TOKEN_ID = ? AND STATUS <> ?
                    """, ConstValueRepo.DATA_VALID_STATUS_FALSE, now.getTime(), tokenId,
                    ConstValueRepo.DATA_VALID_STATUS_FALSE);
            return RevokeResult.REVOKED;
        });
    }

    @Override
    public void updateLastUsedIfDue(String tokenId, Date now, String lastUsedIp, long writeIntervalMillis) {
        sessionTransaction.executeWithoutResult(transaction -> jdbcTemplate.update("""
                UPDATE LOCODE_MCP_PAT_TOKEN SET LAST_USED_TIME = ?, LAST_USED_IP = ?
                WHERE TOKEN_ID = ? AND STATUS = ? AND EXPIRE_TIME > ? AND CLEANUP_AT > ?
                  AND (LAST_USED_TIME IS NULL OR LAST_USED_TIME <= 0 OR LAST_USED_TIME <= ?)
                """, now.getTime(), StringUtils.trimToNull(lastUsedIp), tokenId,
                ConstValueRepo.DATA_VALID_STATUS_TRUE, now.getTime(), now.getTime(),
                now.getTime() - writeIntervalMillis));
    }

    private McpAccessTokenRecord mapToken(ResultSet row, int rowNumber) throws SQLException {
        McpAccessTokenRecord token = new McpAccessTokenRecord();
        token.setTokenId(row.getString("TOKEN_ID"));
        token.setTokenSecretHash(row.getString("SECRET_HASH"));
        token.setUserCode(row.getString("USER_CODE"));
        token.setTokenName(row.getString("TOKEN_NAME"));
        token.setClientName(row.getString("CLIENT_NAME"));
        token.setScopes(row.getString("SCOPES"));
        token.setStatus(row.getString("STATUS"));
        token.setCreateTime(dateValue(row, "CREATE_TIME"));
        token.setExpireTime(dateValue(row, "EXPIRE_TIME"));
        token.setRevokeTime(dateValue(row, "REVOKE_TIME"));
        token.setLastUsedTime(dateValue(row, "LAST_USED_TIME"));
        token.setCreateIp(StringUtils.trimToNull(row.getString("CREATE_IP")));
        token.setLastUsedIp(StringUtils.trimToNull(row.getString("LAST_USED_IP")));
        return token;
    }

    private Date dateValue(ResultSet row, String column) throws SQLException {
        long value = row.getLong(column);
        return row.wasNull() ? null : new Date(value);
    }
}
