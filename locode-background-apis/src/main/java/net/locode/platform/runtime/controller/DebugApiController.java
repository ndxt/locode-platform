package net.locode.platform.runtime.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * 调试时接口，调试DDE数据处理引擎
 * @author codefan@sina.com
 */
@Tag(name = "调试时接口", description = "调试DDE数据处理引擎")
@Controller
@RequestMapping("/debug")
public class DebugApiController extends BaseController {


}
