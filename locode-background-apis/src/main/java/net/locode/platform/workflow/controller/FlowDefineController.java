package net.locode.platform.workflow.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * 流程定义接口，包括：流程业务定义，流程绘制定义，流程变量定义，流程角色定义，流程权限定义
 */
@Tag(name = "流程定义接口", description = "流程定义接口，包括：流程业务定义，流程绘制定义，流程变量定义，流程角色定义，流程权限定义")
@Controller
@RequestMapping("/flow/define")
public class FlowDefineController extends BaseController {

}
