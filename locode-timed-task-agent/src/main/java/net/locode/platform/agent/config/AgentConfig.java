package net.locode.platform.agent.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * @author codefan@sina.com
 */
@Data
@Component
@ConfigurationProperties("agent")
public class AgentConfig {

    private String name;
    private String logPath;
    private String[] includeApps;
    private String[] excludeApps;
    private String[] includeModules;
    private String[] excludeModules;
}
