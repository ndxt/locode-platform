package net.locode.platform.workflow.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * 用户待办查询、任务委托、任务转移
 */
@Tag(name = "流程任务接口", description = "用户待办查询、任务委托、任务转移")
@Controller
@RequestMapping("/flow/task")
public class FlowTaskController extends BaseController {


}
