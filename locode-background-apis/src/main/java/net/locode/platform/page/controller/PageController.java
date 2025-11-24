package net.locode.platform.page.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.ResourceBaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "页面管理", description = "页面的新建、维护、发布、模版创建")
@Controller
@RequestMapping("/pageInfo")
public class PageController extends ResourceBaseController {

    //页面信息维护 与 页面的内容维护 分别用不同的接口实现
}
