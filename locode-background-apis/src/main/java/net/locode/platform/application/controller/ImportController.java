package net.locode.platform.application.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * @author codefan@sina.com
 * 导入管理：导入向导， 配置：导入资源、校验数据、附件、导入版本等等
 */
@Tag(name = "导入管理", description = "导入向导， 配置：导入资源、校验数据、附件、导入版本等等")
@Controller
@RequestMapping("/app/import")
public class ImportController  extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;
}
