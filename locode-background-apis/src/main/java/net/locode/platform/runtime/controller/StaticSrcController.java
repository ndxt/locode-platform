package net.locode.platform.runtime.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;


/**
 * 运行时获取静态资源接口
 * @author codefan@sina.com
 */
@Tag(name = "运行时获取静态资源接口", description = "获取页面、附件文件、主要用于区分权限")
@Controller
@RequestMapping("/src")
public  class StaticSrcController extends BaseController {


}
