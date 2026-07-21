package net.locode.platform.dde.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.dde.service.TaskLogManager;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "API运行日志管理接口", description = "接口运行日志的查看和删除接口")
@Controller
@RequestMapping("/dde/log")
public class OptLogController extends BaseController {

    @Autowired
    private TaskLogManager taskLogManager;

}
