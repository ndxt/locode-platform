package net.locode.platform.system.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.EqualsAndHashCode;

@Data
@EqualsAndHashCode(callSuper = true)
@Schema(title = "MCP访问令牌创建结果")
public class McpAccessTokenCreateResponse extends McpAccessTokenView {

    @Schema(title = "令牌明文", description = "只在创建时返回一次")
    private String token;
}
