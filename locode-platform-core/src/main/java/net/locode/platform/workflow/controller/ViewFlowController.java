package net.locode.platform.workflow.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "流程预览接口", description = "统计、查询流程实例信息")
@Controller
@RequestMapping("/flow/view")
public class ViewFlowController extends BaseController {

}
