package net.locode.platform.resource.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "国际化信息接口", description = "国际化信息维护")
@Controller
@RequestMapping("/res/i8n")
public class I18nController extends BaseController {

}
