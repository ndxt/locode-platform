package net.locode.platform.agent.controller;

import net.locode.platform.agent.config.AgentConfig;
import net.locode.platform.agent.dto.AgentAboutInfo;
import net.locode.platform.agent.service.TaskSchedulers;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * @author zhf
 * @author codefan@sina.com
 */
@RestController
public class AboutController {

    private final AgentConfig agentConfig;
    private final TaskSchedulers taskSchedulers;

    public AboutController(AgentConfig agentConfig, TaskSchedulers taskSchedulers) {
        this.agentConfig = agentConfig;
        this.taskSchedulers = taskSchedulers;
    }

    @RequestMapping(value = "/heartbeat")
    public String testHeartBeat() {
        return "ok";
    }

    @RequestMapping(value = "/about")
    public AgentAboutInfo about() {
        return new AgentAboutInfo(agentConfig, taskSchedulers.getStatus());
    }
}
