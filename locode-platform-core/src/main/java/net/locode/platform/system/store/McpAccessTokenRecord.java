package net.locode.platform.system.store;

import lombok.Data;
import lombok.ToString;

import java.util.Date;

/**
 * Redis 中保存的 MCP PAT 元数据，不对应任何数据库表。
 */
@Data
public class McpAccessTokenRecord {

    private String tokenId;

    @ToString.Exclude
    private String tokenSecretHash;

    private String userCode;
    private String tokenName;
    private String clientName;
    private String scopes;
    private String status;
    private Date createTime;
    private Date expireTime;
    private Date revokeTime;
    private Date lastUsedTime;
    private String createIp;
    private String lastUsedIp;
}
