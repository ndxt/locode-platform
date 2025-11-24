package net.locode.platform.foundation.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.foundation.service.OperationLogManager;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "系统日志", description = "系统日志维护接口")
@Controller
@RequestMapping("/log")
public class OptLogController extends BaseController {

    @Autowired
    private OperationLogManager optLogManager;


}
