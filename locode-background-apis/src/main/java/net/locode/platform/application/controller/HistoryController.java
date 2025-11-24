package net.locode.platform.application.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "历史版本", description = "页面、接口、流程的历史版本，类似于git")
@Controller
@RequestMapping("/history")
public class HistoryController  extends BaseController {

}
