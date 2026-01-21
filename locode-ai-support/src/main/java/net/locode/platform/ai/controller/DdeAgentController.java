package net.locode.platform.ai.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * DDE接口API生成agent
 */
@Controller
@RequestMapping("/ai/apiAgent")
@Tag(name = "DDE接口API生成agent", description = "DDE接口API生成agent，根据要求生成api接口逻辑编排")
public class DdeAgentController extends BaseController {

}
