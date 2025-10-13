package net.locode.platform.system.controller;


import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * 新建租户、租户资源配置、租户管理员、租户成员
 * @author codefan@sina.com
 */
@Tag(name = "租户管理接口", description = "新建租户、租户资源配置、租户管理员、租户成员")
@Controller
@RequestMapping("/tenant")
public class TenantController extends BaseController {

}
