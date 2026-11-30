package net.locode.platform.system.service;

import net.locode.platform.system.dto.McpAccessTokenCreateRequest;
import net.locode.platform.system.dto.McpAccessTokenCreateResponse;
import net.locode.platform.system.dto.McpAccessTokenPrincipal;
import net.locode.platform.system.dto.McpAccessTokenView;

import java.util.List;

public interface McpAccessTokenManager {

    String MCP_SCOPE = "locode:mcp";
    String SPECIALTY_SCOPE = "locode:specialty";

    McpAccessTokenCreateResponse createToken(
            String userCode, McpAccessTokenCreateRequest request, String createIp);

    List<McpAccessTokenView> listTokens(String userCode);

    void revokeToken(String userCode, String tokenId);

    McpAccessTokenPrincipal authenticate(String rawToken, String lastUsedIp);
}
