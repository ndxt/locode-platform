package net.locode.platform.resource.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "数据资源维护接口", description = "数据资源包括：数据库、文件服务器、消息队列、第三方服务等等")
@Controller
@RequestMapping("/res/data")
public class ResourceController  extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;



}
