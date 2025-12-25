package net.locode.platform.agent.config;

import lombok.Data;
import org.springframework.context.annotation.Configuration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @author codefan@sina.com
 */
@Data
@Configuration
@ConfigurationProperties("agent")
public class AgentConfig {

    private String name;
    private String logPath;
    private String[] includeOs;
    private String[] excludeOs;
    private String[] includeOpt;
    private String[] excludeOpt;
}
