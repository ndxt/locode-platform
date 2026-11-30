package net.locode.platform.agent;

import net.locode.platform.agent.controller.AboutController;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.FilterType;
import org.springframework.context.annotation.Import;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RestController;

/**
 * @author zhf
 */
@SpringBootConfiguration
@EnableAutoConfiguration
@EnableScheduling
@Import(AboutController.class)
@ComponentScan(
        basePackages = "net.locode.platform",
        excludeFilters = {
                @ComponentScan.Filter(type = FilterType.ANNOTATION, classes = {Controller.class, RestController.class}),
                @ComponentScan.Filter(type = FilterType.REGEX, pattern = "net\\.locode\\.platform\\.specialty\\..*")
        })
public class AgentApplication {
    /**
     * 运行一个后台进程，最好作为服务启动
     *
     * @param args Spring Boot 启动参数
     */
    public static void main(String[] args) {
        SpringApplication.run(AgentApplication.class, args);
    }

}
