package net.locode.platform.resource.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "表结构设计接口", description = "数据库表结构设计接口")
@Controller
@RequestMapping("/res/table")
public class TableDesignController extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;

}
