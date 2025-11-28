package net.locode.platform.resource.controller;

import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

@Tag(name = "权限表达式接口", description = "权限表达式维护接口")
@Controller
@RequestMapping("/res/roleFormula")
public class RoleFormulaController  extends BaseController {

}
