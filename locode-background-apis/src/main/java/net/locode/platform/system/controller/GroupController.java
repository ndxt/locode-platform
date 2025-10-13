package net.locode.platform.system.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "用户组管理接口", description = "新建用户组，给用户组添加成员")
@Controller
@RequestMapping("/group")
public class GroupController extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;
}
