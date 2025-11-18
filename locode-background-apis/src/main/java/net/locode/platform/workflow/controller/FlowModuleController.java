package net.locode.platform.workflow.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * 流程模块管理，模块阶段、模块变量、模块机构、模块角色
 */
@Tag(name = "流程模块管理", description = "模块阶段、模块变量、模块机构、模块角色")
@Controller
@RequestMapping("/flow/module")
public class FlowModuleController extends BaseController {


}
