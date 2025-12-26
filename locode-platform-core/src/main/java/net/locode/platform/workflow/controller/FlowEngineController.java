package net.locode.platform.workflow.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * 流程引擎接口，包括：创建流程、提交流程、修改流程变量、流程角色、流程组织
 */
@Tag(name = "流程引擎接口", description = "创建流程、提交流程、修改流程变量、流程角色、流程组织")
@Controller
@RequestMapping("/flow/engine")
public class FlowEngineController extends BaseController {


}
