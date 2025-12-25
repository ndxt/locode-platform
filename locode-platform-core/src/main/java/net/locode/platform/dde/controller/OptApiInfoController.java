package net.locode.platform.dde.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.ResourceBaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "接口管理", description = "接口的新建、维护、发布、模版创建")
@Controller
@RequestMapping("/dde/info")
public class OptApiInfoController extends ResourceBaseController {

}
