package net.locode.platform.runtime.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * 运行时接口，执行DDE数据处理引擎
 * @author codefan@sina.com
 */
@Tag(name = "运行时接口", description = "执行DDE数据处理引擎")
@Controller
@RequestMapping("/run")
public class DoApiController extends BaseController {


}
