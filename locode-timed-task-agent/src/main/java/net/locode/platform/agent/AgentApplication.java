package net.locode.platform.agent;


import net.locode.platform.agent.service.ContextUtils;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * @author zhf
 */
@EnableScheduling
@SpringBootApplication
@ComponentScan(basePackages = "net.locode.platform")
public class AgentApplication {
    //protected static Logger logger = LoggerFactory.getLogger(AgentApplication.class);
    /**
     * 运行一个后台进程，最好作为服务启动
     *
     * @param args 为 任务分组号
     */
    public static void main(String[] args) {
        ConfigurableApplicationContext context = SpringApplication.run(AgentApplication.class, args);
        ContextUtils.setApplicationContext(context);
    }

}
