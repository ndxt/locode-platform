package net.locode.platform.application.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.config.ApplicationProperties;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "应用版本管理", description = "维护应用的版本，和git关联")
@Controller
@RequestMapping("/app/version")
public class VersionController  extends BaseController {

    @Autowired
    private ApplicationProperties applicationProperties;
}
