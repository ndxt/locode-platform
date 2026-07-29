package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.util.Date;
import java.util.List;

@Data
@Schema(title = "MCP访问令牌信息")
public class McpAccessTokenView {

    private String tokenId;
    private String tokenName;
    private String clientName;
    private List<String> scopes;
    private String status;
    private Date createdAt;
    private Date expiresAt;
    private Date revokedAt;
    private Date lastUsedAt;
}
