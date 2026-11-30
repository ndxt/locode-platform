package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

@Data
@Schema(title = "创建MCP访问令牌请求")
public class McpAccessTokenCreateRequest {

    @Schema(title = "令牌名称")
    private String tokenName;

    @Schema(title = "客户端名称")
    private String clientName;

    @Schema(title = "有效期天数")
    private Integer expiresInDays;

    @Schema(title = "令牌用途", allowableValues = {"locode:mcp", "locode:specialty"},
            defaultValue = "locode:mcp")
    private String scope;
}
