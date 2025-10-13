package net.locode.platform.system.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "权限管理接口", description = "新建角色、修改角色、删除角色、给用户添加橘色")
@Controller
@RequestMapping("/power")
public class PowerController extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;
}
