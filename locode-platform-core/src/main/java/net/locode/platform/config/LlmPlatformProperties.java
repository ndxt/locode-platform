package net.locode.platform.config;

import lombok.Data;
import lombok.ToString;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * 平台级大模型服务。对应 application.yaml 的 {@code platform.llm}，也可由环境变量覆盖。
 * 不入库。响应不得回传 {@link #apiKey}。
 */
@Data
@Component
@ConfigurationProperties(prefix = "platform.llm")
public class LlmPlatformProperties {
    private String provider;
    private String baseUrl;
    /** openai 或 anthropic。空白时按 openai。 */
    private String apiFormat;
    @ToString.Exclude
    private String apiKey;
    @ToString.Exclude
    private String agentBridgeToken;
    private String defaultModel;
    /** 逗号分隔的模型名。 */
    private String models;
}
