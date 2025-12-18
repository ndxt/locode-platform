package net.locode.platform.foundation.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "企业日历", description = "企业日历维护接口")
@Controller
@RequestMapping("/sys/calender")
public class CalendarController extends BaseController {
}
