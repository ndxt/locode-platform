package net.locode.platform.foundation.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "系统通知", description = "系统通知维护接口")
@Controller
@RequestMapping("/sys/notify")
public class NotifyController extends BaseController {

}
