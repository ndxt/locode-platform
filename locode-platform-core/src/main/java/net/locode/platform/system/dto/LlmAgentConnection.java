package net.locode.platform.system.dto;

import lombok.Getter;

/** Connections are returned only to the authenticated Agent service. */
@Getter
public class LlmAgentConnection {
    private final LlmServiceConfigView config;
    private final String apiKey;

    public LlmAgentConnection(LlmServiceConfigView config, String apiKey) {
        this.config = config;
        this.apiKey = apiKey;
    }
}
