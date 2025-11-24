package net.locode.platform.application.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * @author codefan@sina.com
 * 导出管理； 整体导出，分模块导出，
 */
@Tag(name = "导出管理", description = "导出管理； 整体导出，分模块导出")
@Controller
@RequestMapping("/export")
public class ExportController  extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;
}
