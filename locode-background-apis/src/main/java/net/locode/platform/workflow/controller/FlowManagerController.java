package net.locode.platform.workflow.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * 流程管理接口，包括：状态管理（暂停、恢复），计时管理，流程状态查看，流程任务调试
 */
@Tag(name = "流程管理接口", description = "用户待办查询、任务委托、任务转移")
@Controller
@RequestMapping("/flow/manager")
public class FlowManagerController extends BaseController {


}
