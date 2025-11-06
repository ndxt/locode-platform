package net.locode.platform.application.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * 应用信息控制器
 * 用于处理应用信息和资源维护相关的HTTP请求
 */
@Tag(name = "应用信息、资源维护", description = "应用信息、资源分配")
@Controller
@RequestMapping("/app/info")
public class ApplicationController  extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;

}
