package net.locode.platform.application.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * @author codefan@sina.com
 * 模块定义接口。
 */
@Tag(name = "应用模块管理", description = "应用模块信息维护、设计文档、表结构设计")
@Controller
@RequestMapping("/app/module")
public class ModuleController extends BaseController {
}
