package net.locode.platform.agent.controller;

import com.alibaba.fastjson2.JSON;
import net.locode.platform.agent.config.AgentConfig;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * @author zhf
 * @author codefan@sina.com
 */
@RestController
public class AboutController {

    @Autowired
    private AgentConfig agentConfig;

    @RequestMapping(value = "/heartbeat")
    public String testHeartBeat() {
        return "ok";
    }

    @RequestMapping(value = "/about")
    public String about() {
        return JSON.toJSONString(agentConfig);
    }
}
