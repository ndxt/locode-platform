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

    /** 作业执行线程池：核心线程数 */
    private int jobCorePoolSize = 4;
    /** 作业执行线程池：最大线程数 */
    private int jobMaxPoolSize = 16;
    /** 作业执行线程池：队列容量 */
    private int jobQueueCapacity = 100;
}
