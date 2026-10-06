package net.locode.platform.framework.mcptoken;

import lombok.Data;
import lombok.ToString;

import java.util.Date;

/**
 * MCP PAT 的存储记录；Redis 和 H2 保存密钥摘要与元数据，不保存令牌明文。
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
