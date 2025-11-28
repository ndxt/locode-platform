package net.locode.platform.resource.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "校验规则接口", description = "数据校验规则维护接口")
@Controller
@RequestMapping("/res/check")
public class CheckRuleController extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;

}
